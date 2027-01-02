// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The browser half of Platform.Web. Every export is one call of the WebHost
// protocol (packages/platform-web/src/WebHost.sb), which the program makes
// across the WebAssembly boundary; tests/js/platform-web.test.mjs runs it
// under Node against a DOM stub.
//
// ── One drain per frame, not one call per event ──────────────────────────────────────────────
//
// Every listener here writes a fixed-width record into a Float64Array ring, and the program copies
// the whole ring out once per pump, in one call, into a view of its own memory. The alternative,
// a call into the program per DOM event, costs a boundary crossing for every mousemove, and a
// trackpad produces those at the display's refresh rate whether or not anything is listening.
//
// The record is twelve doubles because the slots are shared between kinds exactly as
// PlatformEvent's are, and because a double holds every field losslessly: coordinates are
// fractional, timestamps are milliseconds with sub-millisecond resolution, and key codes and
// device ids are small integers. One layout, no tagging, no per-event allocation. Its other copy
// is WebEventRecord.sb.
//
// Strings cannot travel in a Float64Array, so a text-carrying event stores a *handle* in the value
// slot and the program pulls the string with takeString(). Text events are rare — a keystroke, a
// drop — so the extra call per event is paid where it does not matter.
//
// A `view` parameter is a typed array over the program's memory (a Float64Array or a Uint8Array
// on the WebAssembly memory's buffer, at the slice it passed), written with set() and never kept.
//
// ── The canvas is addressed by a number, not by a pointer ────────────────────────────────────
//
// SurfaceHandle is two integers and a kind, and a graphics backend gets nothing else: it does not
// depend on platform-web. So the canvas handle *is* the address, and the selector it maps to is
// derivable from the number alone (WebCanvas.sb):
//
//     [data-platform-canvas="7"]
//
// which is what canvas.getContext("webgpu") and a WebGL context's lookup both start from. The
// attribute is stamped on the element by createCanvas, never collides with the page's own ids,
// and means a backend can find the canvas knowing only the integer in the SurfaceHandle.

const RECORD = 12;

// Mirrors Platform.PlatformEventKind. Values above 200 are this module's own (WebEventKind) and
// are turned by WebPlatform.pumpEvents into lifecycle calls rather than reaching an application.
const Kind = {
    windowShown: 1,
    windowHidden: 2,
    windowResized: 4,
    windowFocusGained: 5,
    windowFocusLost: 6,
    windowDpiChanged: 11,
    windowMouseEntered: 12,
    windowMouseLeft: 13,
    windowModeChanged: 14,
    windowSafeAreaChanged: 17,
    keyDown: 20,
    keyUp: 21,
    textInput: 22,
    textEditing: 23,
    mouseMoved: 30,
    mouseButtonDown: 31,
    mouseButtonUp: 32,
    mouseWheel: 33,
    trackpadPinched: 34,
    touchDown: 40,
    touchMoved: 41,
    touchUp: 42,
    displaysChanged: 60,
    clipboardChanged: 63,
    dropFile: 80,
    dropText: 81,
    dropBegin: 82,
    dropComplete: 83,
    dropMoved: 85,
    dropCanceled: 86,
    notificationPressed: 91,

    // Internal.
    pageHidden: 200,
    pageVisible: 201,
    pageUnloading: 202,
    memoryPressure: 203,
    notificationsAnswered: 204
};

// Mirrors Platform.KeyModifiers.
const Mod = {
    leftShift: 1 << 0,
    rightShift: 1 << 1,
    leftControl: 1 << 2,
    rightControl: 1 << 3,
    leftAlt: 1 << 4,
    rightAlt: 1 << 5,
    leftMeta: 1 << 6,
    rightMeta: 1 << 7,
    capsLock: 1 << 8,
    numLock: 1 << 9
};

const state = {
    queue: new Float64Array(RECORD * 256),
    count: 0,
    // How many records the program has taken: with an index in the queue, a record's number for the
    // whole session, which is how one queued a moment ago is found again (countClicks).
    taken: 0,
    dropped: 0,
    // The screen as it was last looked at (lookAtScreen), or null while the page is not listened to.
    screen: null,
    // An element as wide and as high as what the phone covers at each edge of the page, and what it said last.
    edges: null,
    covered: [0, 0, 0, 0],
    strings: new Map(),
    nextString: 1,
    canvases: new Map(),
    nextCanvas: 1,
    // Modifier state is latched from the last event that carried it. A key event knows about
    // shiftKey/ctrlKey; a gamepad event knows nothing, and reporting "no modifiers held" there
    // would make a Ctrl-held gamepad binding impossible to write.
    modifiers: 0,
    frameHandle: 0,
    frameCallback: null,
    frameIntervals: [],
    lastFrameTime: 0,
    lastPress: null,
    // The page's own title, while the program's stands in its place, and that one as the page has it.
    pageTitle: null,
    title: "",
    pointerLockCanvas: 0,
    // The element a lock was asked for on and is not yet answered.
    pointerLockAsked: null,

    // The chords the program handles: a key's usage, and in the low byte what is held with it.
    ownedChords: new Set(),

    // Whether the program wants the display awake, the browser's lock on it, and whether one is asked for.
    staysAwake: false,
    wakeLock: null,
    wakeLockAsked: false,
    fullscreenCanvas: 0,
    textInput: null,
    textInputCanvas: 0,
    composing: false,
    // While deactivateTextInput moves the focus, and the browser ends what was being composed.
    closingTextInput: false,
    // The keys whose press an input method took, whose release is its too.
    composedKeys: new Set(),
    // Whether the field's last keydown said its key, and so beforeinput need not.
    fieldKeyHeard: false,
    clipboardText: "",
    clipboardImage: null,
    // Counted up whenever the image is forgotten, so that a decode still going puts none back.
    clipboardImageTurn: 0,
    clipboardData: new Map(),
    battery: null,
    // Those shown, by tag: held, since a browser may collect one nothing refers to, and its onclick
    // with it.
    notifications: new Map(),

    // The page's service worker, by its registration; what this page's notifications say they are of; and
    // the last thing asked of it.
    notificationWorker: null,
    page: null,
    notificationWork: Promise.resolve(),
    waking: false,
    // Whether the last key event said that Control is down.
    controlHeld: false,
    droppedFiles: [],
    // The files being read, by number: the bytes once there, or that there will be none.
    fileReads: new Map(),
    nextFileRead: 1,
    // The pad seen in each slot at the last poll: its id, and the number it was given.
    pads: new Map(),
    nextPad: 1,
    // What attachDocumentListeners listens to, for shutDown to take off.
    pageListeners: [],
    // Counted up by shutDown, so that an answer to what was asked before it is not queued after.
    session: 0
};

// ── The ring ─────────────────────────────────────────────────────────────────────────────────

/**
 * How many events the ring may hold before moves are folded into the last of them. What is not a move
 * is taken up to twice as many, and the page's own events always: a release refused is a key stuck
 * down, and a page told that it is hidden and never that it is seen again stays suspended.
 */
const MaxQueuedEvents = 8192;

const isMove = kind => kind === Kind.mouseMoved || kind === Kind.touchMoved;

/** Whether a record of a kind is taken. A move that is not may still be folded (foldMove). */
function hasRoom(kind) {
    if (state.count < MaxQueuedEvents || kind >= Kind.pageHidden) {
        return true;
    }

    const last = state.queue[(state.count - 1) * RECORD];
    return state.count < MaxQueuedEvents * 2 && !(isMove(kind) && isMove(last));
}

/** Makes the last record, a move of the same pointer, end where this one does. False where it is not one. */
function foldMove(kind, windowId, timeStamp, modifiers, firstX, firstY, secondX, secondY, value, device, pen) {
    const at = (state.count - 1) * RECORD;
    const q = state.queue;

    if (!isMove(kind) || q[at] !== kind || q[at + 1] !== windowId || q[at + 10] !== device || (q[at + 11] & 3) !== (pen & 3)) {
        return false;
    }

    q[at + 2] = timeStamp;
    q[at + 3] = modifiers;
    q[at + 4] = firstX;
    q[at + 5] = firstY;
    q[at + 6] += secondX;
    q[at + 7] += secondY;
    q[at + 8] = value;
    q[at + 11] = pen;
    return true;
}

/** Queues a record. False where the ring was full and refused it. */
function push(kind, windowId, timeStamp, modifiers, firstX, firstY, secondX, secondY, value, code, device, pen = 0) {
    if (!hasRoom(kind)) {
        if (foldMove(kind, windowId, timeStamp, modifiers, firstX, firstY, secondX, secondY, value, device, pen)) {
            return true;
        }

        // The program reports the count.
        state.dropped++;
        return false;
    }

    if ((state.count + 1) * RECORD > state.queue.length) {
        const grown = new Float64Array(state.queue.length * 2);
        grown.set(state.queue);
        state.queue = grown;
    }

    let at = state.count * RECORD;
    const q = state.queue;

    q[at++] = kind;
    q[at++] = windowId;
    q[at++] = timeStamp;
    q[at++] = modifiers;
    q[at++] = firstX;
    q[at++] = firstY;
    q[at++] = secondX;
    q[at++] = secondY;
    q[at++] = value;
    q[at++] = code;
    q[at++] = device;
    q[at] = pen;

    state.count++;
    return true;
}

/** Queues a record that carries a string: held only where the record is taken, or nobody would let it go. */
function pushText(kind, windowId, timeStamp, modifiers, x, y, text, code) {
    const handle = hasRoom(kind) ? holdString(text) : 0;
    return push(kind, windowId, timeStamp, modifiers, x, y, 0, 0, handle, code, 0);
}

/**
 * Copies whole records into the program's buffer and keeps whatever did not fit for the next call.
 * Returns the number of records written; a caller that gets back its capacity calls again.
 */
export function drainEvents(view) {
    lookAtScreen();
    const capacity = Math.floor(view.length / RECORD);
    const taken = Math.min(capacity, state.count);

    if (taken === 0) {
        return 0;
    }

    view.set(state.queue.subarray(0, taken * RECORD), 0);

    const remaining = state.count - taken;

    if (remaining > 0) {
        state.queue.copyWithin(0, taken * RECORD, state.count * RECORD);
    }

    state.count = remaining;
    state.taken += taken;
    return taken;
}

/** How many events have been dropped because the ring was full, for the whole session. */
export function droppedEvents() {
    return state.dropped;
}

/**
 * The clock every event.timeStamp is measured against. The program pairs one reading of this
 * with one Instant when its platform is made, and converts from then on — which is what makes a
 * PlatformEvent's timestamp comparable with the program's other Instants while keeping the
 * browser's own sub-millisecond ordering.
 */
export function now() {
    return performance.now();
}

const queries = new Map();

/**
 * Whether a media query holds now. The program asks in every frame, so each query is made once: its
 * `matches` follows the browser's own answer.
 */
function holds(query) {
    let list = queries.get(query);

    if (!list) {
        list = globalThis.matchMedia(query);
        queries.set(query, list);
    }

    return list.matches;
}

/**
 * What the browser says the user's color-scheme preference is: 2 for dark, 1 for light, 0 for no
 * preference.
 *
 * ⚠ Both queries are asked, and "neither matched" is a third answer rather than light. A browser
 * that does not implement the feature answers false to both, and reporting light there would make a
 * stylesheet's `(prefers-color-scheme: light)` block apply on a system that never said so.
 */
export function colorScheme() {
    if (!globalThis.matchMedia) {
        return 0;
    }

    if (holds("(prefers-color-scheme: dark)")) {
        return 2;
    }

    return holds("(prefers-color-scheme: light)") ? 1 : 0;
}

/**
 * What the browser says of the user's accessibility settings, in bits: 1 it answers for reduced
 * motion, 2 it is wanted, 4 it answers for contrast, 8 more is wanted, 16 it answers for
 * transparency, 32 less is wanted, 64 it answers for inverted colors, 128 they are inverted.
 *
 * A browser that does not know a feature matches none of its values, so one that matches some value
 * is one that answers. High contrast is `prefers-contrast: more`, or `forced-colors: active`, which
 * is what Windows' contrast themes are in a browser.
 */
export function accessibility() {
    if (!globalThis.matchMedia) {
        return 0;
    }

    const reduces = holds("(prefers-reduced-motion: reduce)");
    const contrasts = holds("(prefers-contrast: more)") || holds("(forced-colors: active)");
    let said = 0;

    if (reduces) {
        said |= 3;
    } else if (holds("(prefers-reduced-motion: no-preference)")) {
        said |= 1;
    }

    if (contrasts) {
        said |= 12;
    } else if (holds("(prefers-contrast)") || holds("(prefers-contrast: no-preference)") || holds("(forced-colors: none)")) {
        said |= 4;
    }

    if (holds("(prefers-reduced-transparency: reduce)")) {
        said |= 48;
    } else if (holds("(prefers-reduced-transparency: no-preference)")) {
        said |= 16;
    }

    if (holds("(inverted-colors: inverted)")) {
        said |= 192;
    } else if (holds("(inverted-colors: none)")) {
        said |= 64;
    }

    return said;
}

/**
 * Which pointing devices there are, in bits: 1 the main one is coarse, 2 it is fine, 4 one of them is
 * coarse, 8 one is fine.
 */
export function pointers() {
    if (!globalThis.matchMedia) {
        return 10;
    }

    return (holds("(pointer: coarse)") ? 1 : 0) | (holds("(pointer: fine)") ? 2 : 0) |
        (holds("(any-pointer: coarse)") ? 4 : 0) | (holds("(any-pointer: fine)") ? 8 : 0);
}

function holdString(text) {
    const handle = state.nextString++;
    state.strings.set(handle, text);
    return handle;
}

/** Takes a string an event referred to, and releases it. */
export function takeString(handle) {
    const text = state.strings.get(handle);
    state.strings.delete(handle);
    return text === undefined ? "" : text;
}

// ── Modifiers ────────────────────────────────────────────────────────────────────────────────

function modifiersOf(event) {
    let mask = 0;

    // Of a key alone it is sure that Control is down, and not of a wheel (a trackpad's pinch).
    if (typeof event.code === "string") {
        state.controlHeld = event.ctrlKey;
    }

    // The DOM says "shift is held" and not which one, except through getModifierState with a
    // location-qualified name, which no browser implements. Left is reported, because a binding
    // has to be told *something* and every platform's shortcut vocabulary means "either".
    if (event.shiftKey) mask |= Mod.leftShift;
    if (event.ctrlKey) mask |= Mod.leftControl;
    if (event.altKey) mask |= Mod.leftAlt;
    if (event.metaKey) mask |= Mod.leftMeta;

    if (typeof event.getModifierState === "function") {
        if (event.getModifierState("CapsLock")) mask |= Mod.capsLock;
        if (event.getModifierState("NumLock")) mask |= Mod.numLock;

        // AltGr is right alt, and a shortcut bound to Ctrl+Alt must not fire while a German keyboard
        // types an @. Windows says it is Control and Alt together, so both guesses above are taken
        // back. Not on a Mac, which has no AltGr and where Firefox says so of either Option.
        if (event.getModifierState("AltGraph") && !isApple()) {
            mask = (mask & ~(Mod.leftControl | Mod.leftAlt)) | Mod.rightAlt;
        }
    }

    // A KeyboardEvent knows which side it was, so a right-hand press corrects the guess above for
    // itself.
    if (event.code === "ShiftRight" && event.shiftKey) mask = (mask & ~Mod.leftShift) | Mod.rightShift;
    if (event.code === "ControlRight" && event.ctrlKey) mask = (mask & ~Mod.leftControl) | Mod.rightControl;
    if (event.code === "AltRight" && event.altKey) mask = (mask & ~Mod.leftAlt) | Mod.rightAlt;
    if (event.code === "MetaRight" && event.metaKey) mask = (mask & ~Mod.leftMeta) | Mod.rightMeta;

    state.modifiers = mask;
    return mask;
}

/** Whether this is a Mac, an iPhone or an iPad, whose Option key types and whose Command key hides keyups. */
export function isApple() {
    return /mac|iphone|ipad/i.test(globalThis.navigator?.platform ?? "");
}

/**
 * The modifiers held, as KeyModifiers' bits: what the last key or pointer event anywhere in the
 * page said. A page has no way to ask the keyboard, and a focus event says nothing of it, so the
 * window's listeners (attachDocumentListeners) keep this while no canvas has the focus.
 */
export function modifiers() {
    return state.modifiers;
}

// ── Canvases ─────────────────────────────────────────────────────────────────────────────────

/**
 * Adopts a canvas. `selector` may be null, in which case one is created and appended to the body.
 * Returns the handle, or 0 if the selector matched nothing, matched something that is not a canvas
 * or is no selector, and if there is no body to append one to.
 */
export function createCanvas(selector) {
    let element;
    const created = selector === null || selector === undefined;

    if (!created) {
        try {
            element = document.querySelector(selector);
        } catch {
            // What is no selector names no canvas, the empty string among it.
            return 0;
        }

        if (!element || element.tagName !== "CANVAS") {
            return 0;
        }
    } else {
        if (!document.body) {
            return 0;
        }

        element = document.createElement("canvas");
        // Over the whole viewport, whatever the page's own CSS: a height that is a share of a body
        // with none of its own counts for nothing.
        element.style.position = "fixed";
        element.style.inset = "0";
        element.style.width = "100%";
        element.style.height = "100%";
        element.style.display = "block";
        document.body.appendChild(element);
    }

    watchEdges();
    const handle = state.nextCanvas++;
    element.setAttribute("data-platform-canvas", String(handle));

    // What an adopted canvas had before it was adopted, for destroyCanvas to put back: the page
    // keeps its element, and should get it back as it was.
    const restore = {
        tabIndex: !element.hasAttribute("tabindex"),
        touchAction: element.style.touchAction ?? "",
        opacity: element.style.opacity ?? "",
        cursor: element.style.cursor ?? "",
        visibility: element.style.visibility ?? "",
        // The CSS size, once the window has written one.
        width: null,
        height: null,
        storeWidth: element.width,
        storeHeight: element.height
    };

    // A window is shown until it is hidden, whatever its canvas was.
    if (restore.visibility !== "") {
        element.style.visibility = "";
    }

    // Focusable, or it never sees a key event. -1 keeps it out of the tab order, which is what a
    // full-page canvas wants and what a canvas embedded in a document does not — an application
    // that wants it tabbable sets tabIndex itself afterwards.
    if (restore.tabIndex) {
        element.tabIndex = -1;
    }

    // The browser's own touch gestures — scroll, pinch-zoom, double-tap-zoom — fire before ours
    // and swallow the sequence halfway through, which shows up as a drag that stops moving.
    element.style.touchAction = "none";

    const canvas = {
        handle,
        element,
        created,
        restore,
        listeners: [],
        observer: null,
        frameObserver: null,
        counted: null,
        scaleWatch: null,
        // The buttons each pointer holds, by its id: a map from MouseButton to the press's clicks.
        held: new Map(),
        // Where each pen came down, until a touch is seen to be the same one, and those touches.
        pens: new Map(),
        penTouches: new Set(),
        lastPointer: null,
        // Whether what sizes the element is still to be found out, which takes a box.
        unpinned: !created,
        // Where its content begins in its padding box, as measure() last found it.
        inset: [0, 0],
        clientSize: [0, 0],
        pixelSize: [0, 0],
        dpiScale: 0,
        cursor: "default",
        opacity: 1,
        acceptsDrops: false,

        // Where what is dragged over it was last, while something is.
        dragged: null,
        fillsScreen: false,
        // Null until the window says which it is made as, which is an event for a shown one alone.
        hidden: null
    };

    state.canvases.set(handle, canvas);
    attach(canvas);
    measure(canvas, true);

    return handle;
}

/**
 * Forgets a canvas and undoes what createCanvas did to the page: a canvas it made is removed from
 * the body, or the next one made would be pushed off screen by a 100%-high corpse; an adopted one
 * gets back its tabindex, its style and its size, and the page its title. The text input, the pointer lock and the full screen
 * it held are let go.
 */
export function destroyCanvas(handle) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return;
    }

    if (state.textInputCanvas === handle) {
        // Forgotten before the blur, so the field's own blur listener does not report a focus
        // change for a window that is gone.
        state.textInputCanvas = 0;
        state.composing = false;

        if (state.textInput) {
            state.textInput.blur();
            offerTextInput(state.textInput, false);
            state.textInput.value = "";
        }
    }

    if (state.pointerLockCanvas === handle) {
        exitPointerLock();
    }

    if (state.fullscreenCanvas === handle || isFullscreen(handle)) {
        exitFullscreen();
    }

    for (const [target, type, listener] of canvas.listeners) {
        target.removeEventListener(type, listener);
    }

    canvas.observer?.disconnect();
    canvas.frameObserver?.disconnect();

    if (canvas.scaleWatch) {
        canvas.scaleWatch.query.removeEventListener("change", canvas.scaleWatch.listener);
        canvas.scaleWatch = null;
    }

    const element = canvas.element;
    element.removeAttribute("data-platform-canvas");
    state.canvases.delete(handle);

    if (state.canvases.size === 0) {
        restoreTitle();
    }

    if (canvas.created) {
        element.remove?.();
        return;
    }

    if (canvas.restore.tabIndex) {
        element.removeAttribute("tabindex");
    }

    element.style.touchAction = canvas.restore.touchAction;
    element.style.opacity = canvas.restore.opacity;
    element.style.cursor = canvas.restore.cursor;
    element.style.visibility = canvas.restore.visibility;

    if (canvas.restore.width !== null) {
        element.style.width = canvas.restore.width;
    }

    if (canvas.restore.height !== null) {
        element.style.height = canvas.restore.height;
    }

    // The backing store, which measure() wrote: it is the layout size too where no CSS sets one.
    element.width = canvas.restore.storeWidth;
    element.height = canvas.restore.storeHeight;
}

/**
 * Pins an adopted canvas's layout size where nothing but its own width and height attributes set
 * it. measure() writes the attributes (the backing store, at devicePixelRatio), and a canvas with
 * no CSS size is laid out at its attributes in CSS pixels, so without the pin each measure would
 * see the box it just grew and, at a ratio of 2, double it every round without end.
 *
 * Which axes follow the attributes is asked of the layout rather than guessed from style sheets:
 * the attributes are doubled for one read. Both are doubled, which keeps their aspect, so an axis
 * that follows the other through the aspect ratio (width: 100%, height: auto) is not pinned. The
 * read clears the canvas, which the measure after adoption does anyway.
 */
function pinIntrinsicSize(element, restore) {
    const before = boxOf(element);
    const width = element.width;
    const height = element.height;
    element.width = Math.max(1, width) * 2;
    element.height = Math.max(1, height) * 2;
    const after = boxOf(element);
    element.width = width;
    element.height = height;

    if (after.width !== before.width) {
        restore.width = element.style.width ?? "";
        element.style.width = `${before.width + before.around[0]}px`;
    }

    if (after.height !== before.height) {
        restore.height = element.style.height ?? "";
        element.style.height = `${before.height + before.around[1]}px`;
    }
}

function on(canvas, target, type, listener, options) {
    target.addEventListener(type, listener, options);
    canvas.listeners.push([target, type, listener]);
}

/**
 * A canvas's content box, which its picture fills and everything said of it counts from: where it
 * begins in the viewport (`left`, `top`), its size as it is laid out, and how many of the
 * viewport's pixels go to one of its own across and down (`scale`), which a CSS transform or zoom
 * of it or of what it is in makes other than 1. So a canvas under `transform: scale(0.5)` is the
 * size it was, drawn at half, and a pointer at its far corner is at that size. A canvas that is
 * turned or skewed is counted as the upright box around it.
 *
 * `inset` is where it begins in the padding box, which offsetX counts from, and `around` what is to
 * be added to a size for a CSS width or height to give it.
 */
function boxOf(element) {
    const rect = element.getBoundingClientRect();
    const style = globalThis.getComputedStyle?.(element) ?? {};
    const px = side => parseFloat(style[side]) || 0;
    const padding = [px("paddingLeft"), px("paddingTop")];
    const before = [px("borderLeftWidth") + padding[0], px("borderTopWidth") + padding[1]];
    const across = before[0] + px("paddingRight") + px("borderRightWidth");
    const down = before[1] + px("paddingBottom") + px("borderBottomWidth");
    const isBorderBox = style.boxSizing === "border-box";
    const around = isBorderBox ? [across, down] : [0, 0];

    // What it is laid out at, fractions too, which offsetWidth rounds; the rectangle on the screen
    // where the style does not say.
    const laid = (text, both, shown, extra) => {
        const size = parseFloat(text);
        return Math.max(0, Number.isNaN(size) ? shown - both : size - extra);
    };
    const width = laid(style.width, across, rect.width, around[0]);
    const height = laid(style.height, down, rect.height, around[1]);

    // Rounding is no transform.
    const ratio = (shown, size) => (size > 0 && shown > 0 && Math.abs(shown - size) > 0.1 ? shown / size : 1);
    const scale = [ratio(rect.width, width + across), ratio(rect.height, height + down)];

    return {
        left: rect.left + before[0] * scale[0], top: rect.top + before[1] * scale[1],
        width, height, scale, inset: padding, around, isShown: rect.width !== 0 || rect.height !== 0
    };
}

function measure(canvas, force) {
    const { element } = canvas;
    const ratio = globalThis.devicePixelRatio || 1;
    let box = boxOf(element);

    // No box: the page shows it nowhere (display: none). Its size is what it was, and at first
    // what its attributes say, for a store of 1 by 1 would be the size it is shown at.
    if (!box.isShown) {
        if (canvas.dpiScale !== 0) {
            return;
        }

        box = { ...box, width: element.width / ratio, height: element.height / ratio };
    } else if (canvas.unpinned) {
        canvas.unpinned = false;
        pinIntrinsicSize(element, canvas.restore);
    }

    canvas.inset = box.inset;

    // Logical points from the content's box, physical pixels as the browser counts them where it
    // says. It rounds the box's two edges, so that where the box is counts too, and the size times
    // the ratio may be one pixel out. That product is for a browser that does not say (Safari), and
    // for a count that is of an earlier layout, whose observer is still to be called.
    const pixels = (length, count) =>
        Math.max(1, count > 0 && Math.abs(count - length * ratio) <= 1 ? count : Math.round(length * ratio));
    const clientWidth = Math.max(1, Math.round(box.width));
    const clientHeight = Math.max(1, Math.round(box.height));
    const pixelWidth = pixels(box.width, canvas.counted?.inlineSize);
    const pixelHeight = pixels(box.height, canvas.counted?.blockSize);

    const sizeChanged =
        clientWidth !== canvas.clientSize[0] ||
        clientHeight !== canvas.clientSize[1] ||
        pixelWidth !== canvas.pixelSize[0] ||
        pixelHeight !== canvas.pixelSize[1];

    const scaleChanged = ratio !== canvas.dpiScale;

    canvas.clientSize = [clientWidth, clientHeight];
    canvas.pixelSize = [pixelWidth, pixelHeight];
    canvas.dpiScale = ratio;

    if (sizeChanged || force) {
        // The backing store, which is what a WebGL or WebGPU context draws into. Setting it is
        // destructive — the browser clears the canvas — so it is only written when it changed.
        if (canvas.element.width !== pixelWidth) canvas.element.width = pixelWidth;
        if (canvas.element.height !== pixelHeight) canvas.element.height = pixelHeight;

        push(Kind.windowResized, canvas.handle, performance.now(), state.modifiers,
            clientWidth, clientHeight, pixelWidth, pixelHeight, 0, 0, 0);
    }

    if (scaleChanged && !force) {
        push(Kind.windowDpiChanged, canvas.handle, performance.now(), state.modifiers,
            0, 0, 0, 0, ratio, 0, 0);
    }
}

// ── Geometry, reported rather than remembered ────────────────────────────────────────────────

function sized(handle, index, which) {
    const canvas = state.canvases.get(handle);
    return canvas ? canvas[which][index] : 0;
}

export function clientWidth(handle) { return sized(handle, 0, "clientSize"); }
export function clientHeight(handle) { return sized(handle, 1, "clientSize"); }
export function pixelWidth(handle) { return sized(handle, 0, "pixelSize"); }
export function pixelHeight(handle) { return sized(handle, 1, "pixelSize"); }

/**
 * How much of a canvas a phone's housing, corners and bars cover at its left (0), top (1), right (2) or
 * bottom (3), in CSS pixels. The browser says it of the page, so a canvas away from that edge has less of
 * it or none. All of it is 0 unless the page's viewport is `viewport-fit=cover`: any other is laid out clear.
 */
export function safeInset(handle, side) {
    const element = state.canvases.get(handle)?.element;
    const covered = state.covered[side];

    if (!element || !covered) {
        return 0;
    }

    const box = boxOf(element);
    const { scale } = box;
    const right = box.left + box.width * scale[0];
    const bottom = box.top + box.height * scale[1];

    const between = side === 0 ? box.left : side === 1 ? box.top
        : side === 2 ? globalThis.innerWidth - right : globalThis.innerHeight - bottom;
    return Math.max(0, Math.min((covered - between) / scale[side % 2], side % 2 === 0 ? box.width : box.height));
}

// Reads what is covered, and says so to each canvas where it is another. As the window is resized or
// turned: the styles are laid out for it, which is too much for every pump.
function lookAtEdges() {
    if (!state.edges) {
        return;
    }

    const style = globalThis.getComputedStyle(state.edges);
    const now = [style.paddingLeft, style.paddingTop, style.paddingRight, style.paddingBottom].map(side => parseFloat(side) || 0);

    if (now.every((side, index) => side === state.covered[index])) {
        return;
    }

    state.covered = now;

    for (const handle of state.canvases.keys()) {
        push(Kind.windowSafeAreaChanged, handle, performance.now(), state.modifiers, 0, 0, 0, 0, 0, 0, 0);
    }
}

/** Begins it, once there is a body for the element: a page's script may start the program before. */
function watchEdges() {
    if (!started || state.edges || !document.body || !globalThis.getComputedStyle) {
        return;
    }

    const edges = document.createElement("div");
    edges.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;"
        + "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    document.body.appendChild(edges);
    state.edges = edges;
    lookAtEdges();
    onPage(globalThis, "resize", lookAtEdges);

    if (globalThis.screen?.orientation?.addEventListener) {
        onPage(globalThis.screen.orientation, "change", lookAtEdges);
    }
}

export function dpiScale(handle) {
    const canvas = state.canvases.get(handle);
    return canvas ? canvas.dpiScale : (globalThis.devicePixelRatio || 1);
}

/**
 * A request, and a weak one. A canvas sized by CSS — the normal case, and what createCanvas makes
 * — is laid out by the page and this does nothing lasting; the ResizeObserver then reports what
 * the page decided, which is the number Window.size reads back.
 */
export function setClientSize(handle, width, height) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return;
    }

    canvas.restore.width ??= canvas.element.style.width ?? "";
    canvas.restore.height ??= canvas.element.style.height ?? "";
    const { around } = boxOf(canvas.element);
    canvas.element.style.width = `${width + around[0]}px`;
    canvas.element.style.height = `${height + around[1]}px`;
}

/** Shows or hides a canvas; only a change is an event, and the first call for a window made shown. */
export function setVisible(handle, visible) {
    const canvas = state.canvases.get(handle);

    if (!canvas || canvas.hidden === !visible) {
        return;
    }

    // What is not seen has no keyboard: the browser would take it as it draws the next frame.
    if (!visible && document.activeElement === canvas.element) {
        canvas.element.blur();
    }

    canvas.element.style.visibility = visible ? "" : "hidden";
    const isMadeHidden = canvas.hidden === null && !visible;
    canvas.hidden = !visible;

    if (isMadeHidden) {
        return;
    }

    push(visible ? Kind.windowShown : Kind.windowHidden, handle, performance.now(), state.modifiers, 0, 0, 0, 0, 0, 0, 0);
}

export function isVisible(handle) {
    const canvas = state.canvases.get(handle);
    return !!canvas && !canvas.hidden && document.visibilityState !== "hidden";
}

/** Ends what is dragged over a canvas, if anything is, with no drop. */
function cancelDrag(canvas, timeStamp) {
    if (canvas.dragged !== null) {
        const [x, y] = canvas.dragged;

        canvas.dragged = null;
        push(Kind.dropCanceled, canvas.handle, timeStamp, state.modifiers, x, y, 0, 0, 0, 0, 0);
    }
}

/** Whether files and text dropped on the canvas are queued: not until this says so, and no more from when it does not. */
export function setAcceptsDrops(handle, accepts) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return;
    }

    canvas.acceptsDrops = accepts;

    if (!accepts) {
        cancelDrag(canvas, performance.now());
    }
}

/**
 * The canvas's CSS opacity, over whatever the page has behind it: the nearest thing a page has to a
 * translucent window, and one the browser always honors, so what was set is what it is.
 */
export function setOpacity(handle, opacity) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return;
    }

    canvas.opacity = opacity;
    canvas.element.style.opacity = opacity === 1 ? canvas.restore.opacity : String(opacity);
}

export function opacity(handle) {
    return state.canvases.get(handle)?.opacity ?? 1;
}

export function focus(handle) {
    state.canvases.get(handle)?.element.focus({ preventScroll: true });
}

/**
 * The canvas has the focus, or its text input, the platform's own hidden field, does; and the page has it,
 * since activeElement stays what it was while the user is in another tab or program.
 */
export function isFocused(handle) {
    const canvas = state.canvases.get(handle);
    return !!canvas
        && document.hasFocus()
        && (document.activeElement === canvas.element
            || (state.textInputCanvas === handle && !!state.textInput && document.activeElement === state.textInput));
}

/** Names the page, until the last canvas is gone. */
export function setTitle(title) {
    state.pageTitle ??= document.title;
    document.title = title;
    state.title = document.title;
}

/** The page's own title again, unless the page has given itself another since. */
function restoreTitle() {
    if (state.pageTitle !== null && document.title === state.title) {
        document.title = state.pageTitle;
    }

    state.pageTitle = null;
}

// ── Fullscreen ───────────────────────────────────────────────────────────────────────────────

/**
 * A request that only succeeds inside a user gesture. Everywhere else the promise rejects and the
 * page stays as it is, which is why nothing here reports success: the answer arrives later, as a
 * fullscreenchange, and isFullscreen is what tells the truth about it. An answer that comes after
 * exitFullscreen, or after the canvas went, is undone.
 */
export function requestFullscreen(handle) {
    const canvas = state.canvases.get(handle);
    const element = canvas?.element;

    if (!element) {
        return;
    }

    state.fullscreenCanvas = handle;
    // An iPhone's Safari has none for a canvas.
    element.requestFullscreen?.().then(() => {
        if (state.fullscreenCanvas !== handle) {
            leaveFullscreen(element);
        }
    }).catch(() => { });
}

/** Leaves full screen where a canvas of the program's fills it; a video of the page's own stays. */
export function exitFullscreen() {
    state.fullscreenCanvas = 0;

    for (const canvas of state.canvases.values()) {
        leaveFullscreen(canvas.element);
    }
}

function leaveFullscreen(element) {
    if (document.fullscreenElement === element) {
        document.exitFullscreen().catch(() => { });
    }
}

export function isFullscreen(handle) {
    const canvas = state.canvases.get(handle);
    return !!canvas && document.fullscreenElement === canvas.element;
}

// ── Cursor ───────────────────────────────────────────────────────────────────────────────────

export function setCursor(handle, css) {
    const canvas = state.canvases.get(handle);

    if (canvas) {
        canvas.cursor = css;
        canvas.element.style.cursor = css;
    }
}

/** Relative mouse mode. Like fullscreen, only granted inside a user gesture. */
export function requestPointerLock(handle) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return;
    }

    state.pointerLockCanvas = handle;
    state.pointerLockAsked = canvas.element;

    // Without the system's acceleration, as the program is promised; and with it where the browser or
    // the system knows no other, unless the lock was given up meanwhile.
    const ask = options => canvas.element.requestPointerLock?.(...options);
    ask([{ unadjustedMovement: true }])?.catch?.(error => {
        if (error?.name === "NotSupportedError" && state.pointerLockCanvas === handle) {
            state.pointerLockAsked = canvas.element;
            ask([])?.catch?.(() => { });
        }
    });
}

/**
 * Lets the pointer go where a canvas of the program's holds it, and not where another element of the page
 * does. A lock that was asked for and is granted later is let go of too (pointerlockchange).
 */
export function exitPointerLock() {
    state.pointerLockCanvas = 0;
    const holder = document.pointerLockElement;

    if (holder && [...state.canvases.values()].some(canvas => canvas.element === holder)) {
        document.exitPointerLock();
    }
}

export function isPointerLocked(handle) {
    const canvas = state.canvases.get(handle);
    return !!canvas && document.pointerLockElement === canvas.element;
}

// ── Listeners ────────────────────────────────────────────────────────────────────────────────

// offsetX/offsetY, not clientX minus a bounding rect. They are already the position inside the
// target's padding box, in its own pixels whatever transform it is under, and reading them costs nothing — whereas getBoundingClientRect() forces the
// browser to flush layout, in a listener that fires at the display's refresh rate. TouchEvent has no
// offsetX, which is why the touch listeners do take the rect, once per event rather than per finger.
// What padding there is, measure() found.
function pointInCanvas(canvas, event) {
    return [event.offsetX - canvas.inset[0], event.offsetY - canvas.inset[1]];
}

// PointerEvent.button, which is left/middle/right/back/forward by *position*, onto the platform's
// MouseButton, which is Primary/Secondary/Middle by *role*. The browser has already applied the
// user's left-handed swap by the time the event arrives, so 0 is the button under the index
// finger whichever hand that is.
//
// The last is a pen's eraser, which is the primary button too, as desktops have it for a program
// that knows no pen: it presses and draws, and penOf tells it from the tip.
const Buttons = [1, 3, 2, 4, 5, 1];

/** The buttons a pointer holds down, as MouseButtons, each with its press's clicks. */
function heldBy(canvas, event) {
    let held = canvas.held.get(event.pointerId);

    if (!held) {
        held = new Map();
        canvas.held.set(event.pointerId, held);
    }

    return held;
}

/** Whether PointerEvent.buttons has a MouseButton in it: its bits are in MouseButton's order, and then the eraser's. */
function isHeldNow(event, button) {
    const bits = (1 << (button - 1)) | (button === 1 ? 32 : 0);
    return ((event.buttons ?? 0) & bits) !== 0;
}

/**
 * What a pointer event was made with, as a record's last slot has it: 0 for a mouse, and else
 * PointerTool's 2 for a pen's tip or 3 for its eraser, with its tilt in degrees above that.
 */
function penOf(event) {
    if (event.pointerType !== "pen") {
        return 0;
    }

    const degrees = tilt => Math.max(-90, Math.min(90, Math.round(tilt || 0))) + 90;
    const tool = event.button === 5 || ((event.buttons ?? 0) & 32) !== 0 ? 3 : 2;
    return tool + 4 * (degrees(event.tiltX) + 181 * degrees(event.tiltY));
}

/** How hard it presses: a mouse in full, whatever its buttons, as PlatformEvent.pressure has it. */
const pressureOf = event => event.pointerType === "pen" ? event.pressure ?? 0 : 1;

function press(canvas, event, x, y) {
    const button = Buttons[event.button] ?? 0;

    if (button === 0) {
        return;
    }

    heldBy(canvas, event).set(button, 1);
    const queued = state.count;
    push(Kind.mouseButtonDown, canvas.handle, event.timeStamp, modifiersOf(event), x, y, 0, 0, pressureOf(event), button, 1, penOf(event));

    // Until its mousedown, a single click: countClicks puts the count in.
    state.lastPress = state.count > queued
        ? { canvas, pointer: event.pointerId, button, record: state.taken + queued }
        : null;
}

/** Reports a button let go; not one whose press was elsewhere in the page, dragged onto the canvas. */
function release(canvas, event, button, x, y, modifiers) {
    const held = heldBy(canvas, event);
    const clicks = held.get(button);

    if (clicks === undefined) {
        return;
    }

    held.delete(button);
    push(Kind.mouseButtonUp, canvas.handle, event.timeStamp, modifiers, x, y, 0, 0, pressureOf(event), button, clicks, penOf(event));
}

/**
 * A press's click count, from its mousedown. A pointer event's `detail` is 0 by its specification;
 * the count, by the system's own double-click time, is on the mousedown that the browser sends
 * right after it, in the same task, so the press's record is still in the ring. The release says its
 * press's count.
 */
function countClicks(event) {
    const pressed = state.lastPress;

    if (!pressed || pressed.button !== Buttons[event.button]) {
        return;
    }

    state.lastPress = null;
    const clicks = Math.max(1, event.detail || 1);
    const at = pressed.record - state.taken;

    if (at >= 0) {
        state.queue[at * RECORD + 10] = clicks;
    }

    const held = pressed.canvas.held.get(pressed.pointer);

    if (held?.has(pressed.button)) {
        held.set(pressed.button, clicks);
    }
}

/**
 * Whether a touch is a pen's, which its pointer events have reported: a browser on Android sends both
 * for a stylus, and says nothing on the touch. The pointerdown comes first and is at the same place, so
 * a touch that begins where a pen has just come down is its; and so it is until it ends.
 */
function isPenTouch(canvas, kind, point) {
    if (kind === Kind.touchDown) {
        for (const [pointer, [x, y]] of canvas.pens) {
            if (Math.abs(point.clientX - x) < 1 && Math.abs(point.clientY - y) < 1) {
                canvas.pens.delete(pointer);
                canvas.penTouches.add(point.identifier);
                return true;
            }
        }

        // The browser uses an identifier again once its touch is over.
        canvas.penTouches.delete(point.identifier);
        return false;
    }

    return kind === Kind.touchUp ? canvas.penTouches.delete(point.identifier) : canvas.penTouches.has(point.identifier);
}

function attach(canvas) {
    const element = canvas.element;

    // ── Pointer: mouse, pen and touch through one interface ──────────────────────────────────
    //
    // Touches are *also* delivered as pointer events, so a single set of listeners would report a
    // finger twice — once as a pointer and once as a touch. Touch pointers are ignored here and
    // handled by the touch listeners below, which is the pair that carries pressure and a stable
    // identifier. A pen is a mouse: a desktop browser sends no touch events for one, so a pen left
    // to the touch listeners would arrive as nothing. Where a browser sends both, the touches are
    // left out (isPenTouch).

    on(canvas, element, "pointerdown", event => {
        if (event.pointerType === "touch") {
            return;
        }

        // Capture, so a drag that leaves the canvas still delivers its release. Without it a
        // button pressed inside and released outside stays down forever. It throws where an element
        // holds the pointer lock, as the Pointer Events specification has it, and is not needed there:
        // a locked pointer leaves nothing.
        try {
            element.setPointerCapture?.(event.pointerId);
        } catch {
            // The press is reported all the same.
        }

        if (!holdsTextInput(canvas)) {
            element.focus?.({ preventScroll: true });
        }

        const [x, y] = pointInCanvas(canvas, event);
        canvas.lastPointer = [x, y];

        if (event.pointerType === "pen") {
            canvas.pens.set(event.pointerId, [event.clientX, event.clientY]);
        }

        press(canvas, event, x, y);
    });

    on(canvas, element, "pointerup", event => {
        if (event.pointerType === "touch") {
            return;
        }

        try {
            element.releasePointerCapture?.(event.pointerId);
        } catch {
            // The pointer is gone already, and its capture with it.
        }

        const [x, y] = pointInCanvas(canvas, event);
        canvas.lastPointer = [x, y];
        const last = Buttons[event.button] ?? 0;

        // The last button is up, so any other still held is one whose release was not heard.
        for (const button of [...heldBy(canvas, event).keys()].filter(button => button !== last)) {
            release(canvas, event, button, x, y, modifiersOf(event));
        }

        if (last !== 0) {
            release(canvas, event, last, x, y, modifiersOf(event));
        }

        canvas.held.delete(event.pointerId);
        canvas.pens.delete(event.pointerId);
    });

    // The browser takes the pointer over (a pen's scroll, a palm) and sends no pointerup, so what it
    // held is let go here, as a canceled finger is below. The event's own position and modifiers
    // may be zeros, so the last known are said.
    on(canvas, element, "pointercancel", event => {
        if (event.pointerType === "touch") {
            return;
        }

        const [x, y] = canvas.lastPointer ?? pointInCanvas(canvas, event);

        for (const button of [...heldBy(canvas, event).keys()]) {
            release(canvas, event, button, x, y, state.modifiers);
        }

        canvas.held.delete(event.pointerId);
        canvas.pens.delete(event.pointerId);
    });

    on(canvas, element, "pointermove", event => {
        if (event.pointerType === "touch") {
            return;
        }

        const [x, y] = pointInCanvas(canvas, event);

        // Under pointer lock the position is frozen and movementX/Y is the device's motion (without
        // the system's acceleration where the browser can, requestPointerLock), which is the entire
        // point of the mode. Differencing positions there reads the lock, not
        // the mouse.
        const locked = document.pointerLockElement === element;
        const previous = canvas.lastPointer;

        // With none before it, a move is from where it is.
        let [fromX, fromY] = previous ?? [];

        // A browser folds the moves since the last frame into one event, and gives them here, the
        // event itself the last: a pen's stroke has its curve in them. Their place is found from
        // the event's, since the offset of a folded one is not reliably on the canvas.
        // The offset is in the canvas's own pixels and the other in the viewport's, which a transform
        // tells apart.
        const folded = event.getCoalescedEvents?.() ?? [];
        const [across, down] = folded.length > 1 && !locked ? boxOf(element).scale : [1, 1];

        for (const move of folded.length > 1 ? folded.slice(0, -1) : []) {
            const atX = locked ? x : x + (move.clientX - event.clientX) / across;
            const atY = locked ? y : y + (move.clientY - event.clientY) / down;
            push(Kind.mouseMoved, canvas.handle, move.timeStamp, modifiersOf(event), atX, atY,
                locked ? (move.movementX || 0) : atX - (fromX ?? atX), locked ? (move.movementY || 0) : atY - (fromY ?? atY), pressureOf(move), 0, 0, penOf(move));
            fromX = atX;
            fromY = atY;
        }

        // The event's own movement is the sum of theirs.
        const last = folded.length > 1 ? folded[folded.length - 1] : event;
        const dx = locked ? (last.movementX || 0) : x - (fromX ?? x);
        const dy = locked ? (last.movementY || 0) : y - (fromY ?? y);

        canvas.lastPointer = [x, y];

        push(Kind.mouseMoved, canvas.handle, event.timeStamp, modifiersOf(event), x, y, dx, dy, pressureOf(event), 0, 0, penOf(event));

        // pointerdown and pointerup are the first press and the last release alone. What changes
        // between them, a button pressed or let go while another is held, comes as a move whose
        // `button` is not -1 ("Chorded button interactions" in the Pointer Events specification).
        const changed = Buttons[event.button] ?? 0;

        if (changed === 0) {
            return;
        }

        if (isHeldNow(event, changed)) {
            press(canvas, event, x, y);
        } else {
            release(canvas, event, changed, x, y, modifiersOf(event));
        }
    });

    on(canvas, element, "pointerenter", event => {
        if (event.pointerType !== "touch") {
            push(Kind.windowMouseEntered, canvas.handle, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        }
    });

    on(canvas, element, "pointerleave", event => {
        if (event.pointerType !== "touch") {
            canvas.lastPointer = null;
            push(Kind.windowMouseLeft, canvas.handle, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        }
    });

    // The context menu is the browser's, and over a game canvas it is in the way. Suppressed so
    // that a right-click is a right-click. The program has no way to let the menu through.
    on(canvas, element, "contextmenu", event => event.preventDefault());

    // A press on a focusable element moves the focus to it as mousedown's default action, which
    // pointerdown's preventDefault does not cancel. While the canvas's text input is open that
    // would take the focus from the field, break the composition, and have the field reopened
    // the next frame: so the press is kept from moving it.
    //
    // The other buttons are the program's: Back would leave the page, on its press in some browsers
    // and its release in others, and the middle one starts to scroll. They still focus the canvas.
    on(canvas, element, "mousedown", event => {
        countClicks(event);

        if (holdsTextInput(canvas)) {
            event.preventDefault();
        } else if (event.button === 1 || event.button > 2) {
            event.preventDefault();
            element.focus({ preventScroll: true });
        }
    });

    for (const type of ["mouseup", "auxclick"]) {
        on(canvas, element, type, event => {
            if (event.button === 1 || event.button > 2) {
                event.preventDefault();
            }
        });
    }

    // ── Wheel ────────────────────────────────────────────────────────────────────────────────

    on(canvas, element, "wheel", event => {
        // deltaMode is the browser's unit and differs between browsers for the same gesture:
        // pixels on a trackpad and in Chrome, lines in Firefox, pages when a page-scroll key is
        // involved. The platform's contract (PlatformEvent.delta) is notches, y positive up and x
        // positive right, so all three are converted here rather than by every caller. The DOM's
        // deltaY is positive scrolling down and its deltaX positive scrolling right, so y alone is
        // negated. The OS's natural-scrolling setting is already in both, as the contract asks.
        const scale = event.deltaMode === 1 ? 1 / 3 : event.deltaMode === 2 ? 1 : 1 / 100;
        const [x, y] = pointInCanvas(canvas, event);

        // Chromium and Firefox send a trackpad's pinch as a wheel with Control held, which nobody
        // holds; so do they on a page zoomed by it, which this one is not to be. A distance of 100 is
        // a factor of e, as they have it, and it is in pixels.
        if (event.ctrlKey && event.deltaMode === 0 && !state.controlHeld) {
            modifiersOf(event);
            state.modifiers &= ~Mod.leftControl;
            push(Kind.trackpadPinched, canvas.handle, event.timeStamp, state.modifiers,
                x, y, 0, 0, Math.exp(-Math.max(-300, Math.min(300, event.deltaY)) / 100), 0, 0);
            event.preventDefault();
            return;
        }

        // The same field says which kind of device produced it, and it says so in one direction
        // only. Lines and pages are units no continuous surface reports, so a non-pixel deltaMode
        // is a notched wheel; pixels are what a trackpad reports *and* what Chrome reports for a
        // wheel, so the pixel case is an absence of evidence rather than evidence of a trackpad.
        // PlatformEvent.IsNotched is documented on exactly those terms.
        const notched = event.deltaMode !== 0 ? 1 : 0;

        push(Kind.mouseWheel, canvas.handle, event.timeStamp, modifiersOf(event),
            x, y, event.deltaX * scale, -event.deltaY * scale, 0, notched, 0);

        // Otherwise the page scrolls under the game. Only when the canvas, or its text input, has the
        // focus, so a canvas embedded in a document does not trap the reader's scroll wheel.
        if (document.activeElement === element || holdsTextInput(canvas)) {
            event.preventDefault();
        }
    }, { passive: false });

    // ── Touch ────────────────────────────────────────────────────────────────────────────────
    //
    // TouchEvent rather than PointerEvent, for `force` and for `Touch.identifier`, which is stable
    // for the life of a finger. The program's TouchTracker turns that into the small dense id the event
    // stream promises.

    const touch = (kind, event, canceled = 0) => {
        const box = boxOf(element);

        for (const point of event.changedTouches) {
            // An Apple Pencil comes as a touch too on iPadOS, and as the pen pointer above.
            if (point.touchType === "stylus" || isPenTouch(canvas, kind, point)) {
                continue;
            }

            // A force of 0 is a screen that measures none, which presses in full; but a finger
            // lifted presses nothing.
            const pressure = point.force || (kind === Kind.touchUp ? 0 : 1);
            push(kind, canvas.handle, event.timeStamp, state.modifiers,
                (point.clientX - box.left) / box.scale[0], (point.clientY - box.top) / box.scale[1],
                0, 0, pressure, canceled, point.identifier);
        }

        event.preventDefault();
    };

    on(canvas, element, "touchstart", event => {
        if (!holdsTextInput(canvas)) {
            element.focus?.({ preventScroll: true });
        }

        touch(Kind.touchDown, event);
    }, { passive: false });

    on(canvas, element, "touchmove", event => touch(Kind.touchMoved, event), { passive: false });
    on(canvas, element, "touchend", event => touch(Kind.touchUp, event), { passive: false });

    // A cancel is the browser taking the gesture — a system edge swipe, a call. Reported as an up
    // so that whatever was being dragged is let go of; an application never told a finger left
    // keeps drawing the line it was drawing. The code says that it was a cancel, so that nothing
    // under the finger is pressed.
    on(canvas, element, "touchcancel", event => touch(Kind.touchUp, event, 1), { passive: false });

    // ── Keyboard ─────────────────────────────────────────────────────────────────────────────

    on(canvas, element, "keydown", event => {
        if (tellsOfCapsLock(canvas.handle, event)) {
            return;
        }

        push(Kind.keyDown, canvas.handle, event.timeStamp, modifiersOf(event),
            letterOf(event), 0, 0, 0, characterOf(event), keyOf(event), event.repeat ? 1 : 0);

        // Tab moves focus out of the canvas, F-keys open browser UI and others scroll the page.
        // Suppressed while the canvas has focus, except for the ones a user needs to keep: reload,
        // devtools, and the whole set once Ctrl, Alt or Meta is held, because Ctrl+W closing the tab
        // and Alt+Left going back are not ours to take. What the program says it handles is.
        if (isOwned(event) || opensBrowserUi(event) || scrollsPage(event) || opensQuickFind(event)) {
            event.preventDefault();
        }
    });

    on(canvas, element, "keyup", event => {
        if (tellsOfCapsLock(canvas.handle, event)) {
            return;
        }

        push(Kind.keyUp, canvas.handle, event.timeStamp, modifiersOf(event),
            letterOf(event), 0, 0, 0, 0, keyOf(event), 0);
    });

    // ── Focus ────────────────────────────────────────────────────────────────────────────────

    //
    // The focus moving between the canvas and the platform's own hidden text field is not the
    // window's: the field is the canvas's IME, and a chat box opening is not the game losing the
    // focus. relatedTarget says where the focus came from or went to; the field's own listeners
    // (ensureTextInput) report the focus leaving or reaching the page while the field holds it.

    on(canvas, element, "focus", event => {
        if (isTextInputField(event.relatedTarget)) {
            return;
        }

        push(Kind.windowFocusGained, canvas.handle, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
    });

    on(canvas, element, "blur", event => {
        if (isTextInputField(event.relatedTarget)) {
            return;
        }

        focusLost(canvas.handle, event.timeStamp);
    });

    // ── Drag and drop ────────────────────────────────────────────────────────────────────────
    //
    // A dropped file is not a path: the browser gives a File object and no location on disk, and
    // there is nothing honest to put in PlatformEvent.Text's "native path". So the *name* is what
    // the event reports, and the File itself is parked in droppedFiles in the same order the
    // events were queued, for the program to read the bytes out of (readDroppedFile) — which is the only form
    // in which a browser will ever hand them over.

    //
    // A canvas that takes no drops says so while something is dragged over it, and the browser then
    // shows that and fires no drop. Left to its default it would open the file in place of the page.

    on(canvas, element, "dragover", event => {
        event.preventDefault();

        if (!canvas.acceptsDrops && event.dataTransfer) {
            event.dataTransfer.dropEffect = "none";
        }

        if (!canvas.acceptsDrops) {
            return;
        }

        // Fired every few hundred milliseconds of a drag held still, too.
        const [x, y] = pointInCanvas(canvas, event);
        const last = canvas.dragged;

        if (last === null || last[0] !== x || last[1] !== y) {
            canvas.dragged = [x, y];
            push(last === null ? Kind.dropBegin : Kind.dropMoved, canvas.handle, event.timeStamp, state.modifiers, x, y, 0, 0, 0, 0, 0);
        }
    });

    on(canvas, element, "dragleave", event => cancelDrag(canvas, event.timeStamp));

    on(canvas, element, "drop", event => {
        event.preventDefault();

        if (!canvas.acceptsDrops) {
            return;
        }

        const [x, y] = pointInCanvas(canvas, event);

        if (canvas.dragged === null) {
            push(Kind.dropBegin, canvas.handle, event.timeStamp, state.modifiers, x, y, 0, 0, 0, 0, 0);
        }

        canvas.dragged = null;

        for (const file of event.dataTransfer?.files ?? []) {
            // Held only where its event was taken: a file no event names is one nobody asks for.
            if (pushText(Kind.dropFile, canvas.handle, event.timeStamp, state.modifiers, x, y, file.name, 0)) {
                state.droppedFiles.push(file);
            }
        }

        const text = event.dataTransfer?.getData("text/plain");

        if (text) {
            pushText(Kind.dropText, canvas.handle, event.timeStamp, state.modifiers, x, y, text, 0);
        }

        const isEmpty = !text && !(event.dataTransfer?.files?.length > 0);
        push(isEmpty ? Kind.dropCanceled : Kind.dropComplete, canvas.handle, event.timeStamp, state.modifiers, x, y, 0, 0, 0, 0, 0);
    });

    // ── Resize and scale ─────────────────────────────────────────────────────────────────────

    if (globalThis.ResizeObserver) {
        canvas.observer = new ResizeObserver(entries => {
            canvas.counted = entries.at(-1)?.devicePixelContentBoxSize?.[0] ?? null;
            measure(canvas, false);
        });

        // This box is called back too where the canvas only moved between two pixels.
        try {
            canvas.observer.observe(element, { box: "device-pixel-content-box" });
        } catch {
            canvas.observer.observe(element);
        }

        // Padding alone moves the content and leaves its size.
        canvas.frameObserver = new ResizeObserver(() => {
            canvas.inset = boxOf(element).inset;
        });
        canvas.frameObserver.observe(element, { box: "border-box" });
    } else {
        on(canvas, globalThis, "resize", () => measure(canvas, false));
    }

    // devicePixelRatio changes with browser zoom and with a move to another monitor, and there is
    // no event for it — only a media query that stops matching. Re-armed each time it fires,
    // because the query names the ratio it was created with.
    watchScale(canvas);

    // Said once, however it was entered or left (Escape is the browser's own), and for the canvas
    // it is about: the document's event says only that some element's changed.
    const fullscreenChanged = event => {
        measure(canvas, false);
        const fills = isFullscreen(canvas.handle);

        if (fills !== canvas.fillsScreen) {
            canvas.fillsScreen = fills;
            push(Kind.windowModeChanged, canvas.handle, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        }
    };

    on(canvas, document, "fullscreenchange", fullscreenChanged);
}

function watchScale(canvas) {
    if (!globalThis.matchMedia) {
        return;
    }

    const ratio = globalThis.devicePixelRatio || 1;
    const query = globalThis.matchMedia(`(resolution: ${ratio}dppx)`);

    const listener = () => {
        query.removeEventListener("change", listener);
        canvas.scaleWatch = null;

        if (state.canvases.has(canvas.handle)) {
            measure(canvas, false);
            watchScale(canvas);
        }
    };

    query.addEventListener("change", listener);

    // Kept, for destroyCanvas to take off: the query would outlive the canvas otherwise.
    canvas.scaleWatch = { query, listener };
}

/** Whether an element is the platform's own hidden text field. */
function isTextInputField(element) {
    return !!element && element === state.textInput;
}

/** Whether the user types into an element. */
function isEditable(element) {
    return !!element && (element.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName));
}

/** Whether a canvas's text input is open and holds the focus. */
function holdsTextInput(canvas) {
    return state.textInputCanvas === canvas.handle && isTextInputField(document.activeElement);
}

/**
 * On a Mac Caps Lock tells of its light alone, a keydown as it comes on and a keyup as it goes out: a
 * press and a release each time, as platform-macos has it, so that it is not held while it is lit.
 * False for every other key, and for a touch screen's Apple device, whose keyboard is another's.
 */
function tellsOfCapsLock(handle, event) {
    if (keyOf(event) !== Keys.CapsLock || !isApple() || (navigator.maxTouchPoints ?? 0) > 1) {
        return false;
    }

    for (const kind of [Kind.keyDown, Kind.keyUp]) {
        push(kind, handle, event.timeStamp, modifiersOf(event), 0, 0, 0, 0, 0, Keys.CapsLock, 0);
    }

    return true;
}

function focusLost(handle, timeStamp) {
    // The modifier latch is cleared here on purpose. A user who alt-tabs away releases alt
    // somewhere the page never hears about, and a latch that kept it set would leave every
    // subsequent click looking alt-held.
    state.modifiers = 0;
    push(Kind.windowFocusLost, handle, timeStamp, 0, 0, 0, 0, 0, 0, 0, 0);
}

// The two sides of each modifier as its left one, and no locks.
const eitherSide = modifiers => (modifiers | (modifiers >> 1)) & 0x55;

/** Keeps a chord from the browser: a HID usage, and the modifiers held with it, of either side. */
export function ownChord(key, modifiers) {
    state.ownedChords.add(key * 256 + eitherSide(modifiers));
}

/** Gives all of them back. */
export function disownChords() {
    state.ownedChords.clear();
}

/** Whether a press is a chord the program handles. One AltGr types with is text. */
function isOwned(event) {
    const held = (event.shiftKey ? Mod.leftShift : 0) | (event.ctrlKey ? Mod.leftControl : 0)
        | (event.altKey ? Mod.leftAlt : 0) | (event.metaKey ? Mod.leftMeta : 0);
    return state.ownedChords.has(keyOf(event) * 256 + held) && !event.getModifierState?.("AltGraph");
}

/** Whether a chord is the browser's or the system's. AltGr's are not among the keys asked about. */
function isBrowserChord(event) {
    return !!(event.ctrlKey || event.metaKey || event.altKey);
}

/**
 * Tab and the function keys, kept from the browser on the canvas and in its text field alike. F5, F11
 * and F12 stay the browser's: reload, fullscreen and devtools are how a user gets out of a page that
 * has gone wrong, and a game is not entitled to take them.
 */
function opensBrowserUi(event) {
    const name = nameOf(event);
    return !isBrowserChord(event)
        && (name === "Tab" || (/^F\d+$/.test(name) && !["F5", "F11", "F12"].includes(name)));
}

const ScrollKeys = new Set([
    "Space", "Backspace", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"
]);

/**
 * The keys that scroll a page, and Backspace, which goes back in some browsers. The number pad's do so
 * too while Num Lock is off, and say which they are in `key`. Not kept from the text field, which they
 * edit.
 */
function scrollsPage(event) {
    return !isBrowserChord(event) && (ScrollKeys.has(nameOf(event)) || ScrollKeys.has(event.key));
}

/**
 * The characters Firefox opens its quick find for. By what is typed and not by the place, as Firefox
 * goes, and not in the text field, where they are text.
 */
function opensQuickFind(event) {
    return !isBrowserChord(event) && (event.key === "/" || event.key === "'");
}

// ── Keyboard.code → USB HID usage ────────────────────────────────────────────────────────────
//
// Both vocabularies name the *physical position*, which is why this is a table and not a guess:
// KeyboardEvent.code is defined by UI Events in terms of the same US-QWERTY legends the HID
// keyboard page uses, so "KeyQ" is HID 20 on an AZERTY keyboard even though it is labeled A.

const Keys = {
    KeyA: 4, KeyB: 5, KeyC: 6, KeyD: 7, KeyE: 8, KeyF: 9, KeyG: 10, KeyH: 11, KeyI: 12,
    KeyJ: 13, KeyK: 14, KeyL: 15, KeyM: 16, KeyN: 17, KeyO: 18, KeyP: 19, KeyQ: 20, KeyR: 21,
    KeyS: 22, KeyT: 23, KeyU: 24, KeyV: 25, KeyW: 26, KeyX: 27, KeyY: 28, KeyZ: 29,

    Digit1: 30, Digit2: 31, Digit3: 32, Digit4: 33, Digit5: 34,
    Digit6: 35, Digit7: 36, Digit8: 37, Digit9: 38, Digit0: 39,

    Enter: 40, Escape: 41, Backspace: 42, Tab: 43, Space: 44,
    Minus: 45, Equal: 46, BracketLeft: 47, BracketRight: 48, Backslash: 49,
    Semicolon: 51, Quote: 52, Backquote: 53, Comma: 54, Period: 55, Slash: 56, CapsLock: 57,

    F1: 58, F2: 59, F3: 60, F4: 61, F5: 62, F6: 63,
    F7: 64, F8: 65, F9: 66, F10: 67, F11: 68, F12: 69,

    PrintScreen: 70, ScrollLock: 71, Pause: 72, Insert: 73, Home: 74, PageUp: 75,
    Delete: 76, End: 77, PageDown: 78,
    ArrowRight: 79, ArrowLeft: 80, ArrowDown: 81, ArrowUp: 82,

    NumLock: 83, NumpadDivide: 84, NumpadMultiply: 85, NumpadSubtract: 86, NumpadAdd: 87,
    NumpadEnter: 88,
    Numpad1: 89, Numpad2: 90, Numpad3: 91, Numpad4: 92, Numpad5: 93,
    Numpad6: 94, Numpad7: 95, Numpad8: 96, Numpad9: 97, Numpad0: 98, NumpadDecimal: 99,

    IntlBackslash: 100, ContextMenu: 101, Power: 102, NumpadEqual: 103,

    F13: 104, F14: 105, F15: 106, F16: 107, F17: 108, F18: 109,
    F19: 110, F20: 111, F21: 112, F22: 113, F23: 114, F24: 115,

    Help: 117, Undo: 122, Cut: 123, Copy: 124, Paste: 125, Find: 126,
    AudioVolumeMute: 127, AudioVolumeUp: 128, AudioVolumeDown: 129,

    // Brazilian, Japanese and Korean keyboards' own.
    NumpadComma: 133,
    IntlRo: 135, KanaMode: 136, IntlYen: 137, Convert: 138, NonConvert: 139, Lang1: 144, Lang2: 145,

    ControlLeft: 224, ShiftLeft: 225, AltLeft: 226, MetaLeft: 227,
    ControlRight: 228, ShiftRight: 229, AltRight: 230, MetaRight: 231,

    // Key.Back, where a keyboard has such a key. Going back by a gesture or the browser's button is a
    // navigation and no key. Outside the HID page, hence the value above every real usage code.
    BrowserBack: 512
};

/**
 * A key's `code`, or its `key` where it has none: an on-screen keyboard has no positions, and names only
 * what the key does (Enter, Backspace, the arrows), in the words `code` has for the same. A letter's `key`
 * is no `code`, so it stays unknown, and is text.
 */
function nameOf(event) {
    return event.code && event.code !== "Unidentified" ? event.code : event.key ?? "";
}

function keyOf(event) {
    return Keys[nameOf(event)] ?? 0;
}

/**
 * The code point of what is on a key, in a chord too, or 0. A browser says it with the modifiers held:
 * Shift's capital is its letter all the same, and what else Shift, AltGr or a Mac's Option makes of a key
 * is not what is on it.
 */
function letterOf(event) {
    const key = (event.key ?? "").toLowerCase();
    const point = key.codePointAt(0) ?? 0;

    if (point < 0x20 || point === 0x7f || key.length !== String.fromCodePoint(point).length || event.isComposing) {
        return 0;
    }

    const isThird = (event.getModifierState?.("AltGraph") ?? false) || (event.altKey && isApple());
    return isThird || (event.shiftKey && key.toUpperCase() === key) ? 0 : point;
}

/**
 * The code point a key press types on the layout, or 0: for a key with a name (Escape, Dead), for
 * a chord, and for a press an input method is taking. Option types on a Mac; elsewhere Alt makes a
 * chord, and AltGr types, though Windows says it is Control and Alt together.
 */
function characterOf(event) {
    const key = event.key ?? "";
    const point = key.codePointAt(0) ?? 0;

    if (point < 0x20 || point === 0x7f || key.length !== String.fromCodePoint(point).length || event.isComposing) {
        return 0;
    }

    const types = event.getModifierState?.("AltGraph") ?? false;
    const chord = event.metaKey || (!types && (event.ctrlKey || (event.altKey && !isApple())));
    return chord ? 0 : point;
}

// ── The frame loop ───────────────────────────────────────────────────────────────────────────

/**
 * requestAnimationFrame, which is the only correct clock in a browser: it runs at the display's
 * rate whatever that is, it is throttled to nothing in a hidden tab, and it is the point at which
 * the compositor will actually take a frame. A setInterval loop renders frames nobody sees.
 */
export function startFrameLoop(callback) {
    if (state.frameHandle) {
        return;
    }

    state.frameCallback = callback;
    state.lastFrameTime = 0;

    const tick = time => {
        if (state.lastFrameTime > 0) {
            // Kept for the refresh-rate estimate, which is the only way to find out whether this
            // is a 60 Hz or a 120 Hz display: the browser does not say, on purpose.
            state.frameIntervals.push(time - state.lastFrameTime);

            if (state.frameIntervals.length > 120) {
                state.frameIntervals.shift();
            }
        }

        state.lastFrameTime = time;
        state.frameHandle = requestAnimationFrame(tick);
        runFrame(time);
    };

    state.frameHandle = requestAnimationFrame(tick);
}

function runFrame(time) {
    try {
        state.frameCallback?.(time);
    } catch (error) {
        // A program that stopped cannot be asked again: say so once, not at every frame.
        stopFrameLoop();
        throw error;
    }
}

/**
 * One frame now, inside the event that says the page is being hidden, frozen or left: a hidden tab has
 * no more of them, and it may never be shown again. What the program does not save here is lost.
 */
function runLastFrame() {
    // The time away is no frame's, for the refresh rate.
    state.lastFrameTime = 0;
    runFrame(performance.now());
}

export function stopFrameLoop() {
    if (state.frameHandle) {
        cancelAnimationFrame(state.frameHandle);
        state.frameHandle = 0;
        state.frameCallback = null;
    }
}

/**
 * Calls back once the program has returned to the page, and once however often it was asked to before
 * then. A microtask and not a frame or a timer: a hidden tab has none of the one and few of the other.
 */
export function wakeSoon(callback) {
    if (state.waking) {
        return;
    }

    state.waking = true;
    queueMicrotask(() => {
        state.waking = false;
        callback();
    });
}

/** The display's refresh rate, measured. Zero until enough frames have gone by to be sure. */
export function refreshRate() {
    if (state.frameIntervals.length < 10) {
        return 0;
    }

    // The median, not the mean: a single 300 ms hitch — a garbage collection, a shader compile —
    // would drag a mean far enough to report 40 Hz on a 60 Hz display.
    const sorted = [...state.frameIntervals].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    return median > 0 ? 1000 / median : 0;
}

// ── Lifecycle ────────────────────────────────────────────────────────────────────────────────

/**
 * Whether the page was served with the headers (COOP and COEP) that isolate it, without which a
 * browser gives it no SharedArrayBuffer, and so no threads.
 */
export function isCrossOriginIsolated() {
    return globalThis.crossOriginIsolated === true;
}

/**
 * Whether the tab is hidden, as one opened in the background is from the start: the listener below says
 * only when that changes.
 */
export function isPageHidden() {
    return document.visibilityState === "hidden";
}

function askToLeave(event) {
    event.preventDefault();

    // What browsers before the standard's asked for.
    event.returnValue = true;
}

/**
 * Has the browser ask "Leave site?" before the tab is closed or goes elsewhere. Listened for only while
 * it is wanted: a page that listens is kept out of the back/forward cache by some browsers.
 */
export function setAsksBeforeLeaving(asks) {
    if (asks) {
        globalThis.addEventListener("beforeunload", askToLeave);
    } else {
        globalThis.removeEventListener("beforeunload", askToLeave);
    }
}

/**
 * Asks for the browser's wake lock, or lets go of it. The browser takes it back when the page is
 * hidden, so it is asked for again when the page is seen.
 */
export function setDisplayAwake(awake) {
    state.staysAwake = !!awake;

    if (awake) {
        askForWakeLock();
    } else {
        state.wakeLock?.release().catch(() => { });
        state.wakeLock = null;
    }
}

/** Whether the browser keeps the display awake now. */
export function isDisplayAwake() {
    return !!state.wakeLock && !state.wakeLock.released;
}

function askForWakeLock() {
    if (!navigator.wakeLock || state.wakeLockAsked || isDisplayAwake() || isPageHidden()) {
        return;
    }

    state.wakeLockAsked = true;
    navigator.wakeLock.request("screen").then(lock => {
        state.wakeLockAsked = false;

        if (state.staysAwake) {
            state.wakeLock = lock;
        } else {
            lock.release().catch(() => { });
        }
    }, () => {
        // Refused: the battery is low, or a policy of the page's says no.
        state.wakeLockAsked = false;
    });
}

/** Listens for the page, until shutDown. */
function onPage(target, type, listener, options) {
    target.addEventListener(type, listener, options);
    state.pageListeners.push([target, type, listener, options]);
}

function attachDocumentListeners() {
    onPage(document, "visibilitychange", () => {
        if (state.staysAwake) askForWakeLock();
    });

    onPage(document, "visibilitychange", event => {
        push(isPageHidden() ? Kind.pageHidden : Kind.pageVisible,
            0, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        if (isPageHidden()) runLastFrame();
    });

    // pagehide, not beforeunload, to say that the page is over (to ask first is setAsksBeforeLeaving's).
    // beforeunload is unreliable on mobile — a tab discarded under
    // memory pressure never fires it — and it is the event browsers are progressively restricting.
    // pagehide fires in the cases that actually happen, including the back/forward cache. There
    // `persisted` says the page may come back as it was, and it is hidden and not over; where it
    // does come back, pageshow says so with `persisted` too.
    onPage(globalThis, "pagehide", event => {
        push(event.persisted ? Kind.pageHidden : Kind.pageUnloading,
            0, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        runLastFrame();
    });

    onPage(globalThis, "pageshow", event => {
        if (event.persisted && document.visibilityState !== "hidden") {
            push(Kind.pageVisible, 0, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        }
    });

    // The modifiers, wherever in the page the focus is: Shift+Tab into a canvas, or a Ctrl-press of
    // a button that focuses it, is heard by no canvas, and the focus event that follows carries no
    // modifiers. Capturing, so that an element that stops its events hides nothing from this.
    for (const type of ["keydown", "keyup", "pointerdown"]) {
        onPage(globalThis, type, modifiersOf, { capture: true, passive: true });
    }

    // The page itself losing the focus: a key released in another window is never heard of here.
    onPage(globalThis, "blur", () => {
        state.modifiers = 0;
        state.controlHeld = false;
    });

    // The one memory signal a page gets, and only in Chromium. `performance.memory` is a
    // heuristic and this is not: the browser is telling us it is about to discard the tab.
    // At the document, where the Page Lifecycle specification fires it, and it does not bubble.
    onPage(document, "freeze", event => {
        push(Kind.memoryPressure, 0, event.timeStamp, state.modifiers, 0, 0, 0, 0, 2, 0, 0);
        runLastFrame();
    });

    // It was not discarded, and runs again.
    onPage(document, "resume", event => {
        push(Kind.memoryPressure, 0, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
    });

    if (globalThis.matchMedia) {
        onPage(globalThis.matchMedia("(dynamic-range: high)"), "change", () =>
            push(Kind.displaysChanged, 0, performance.now(), state.modifiers, 0, 0, 0, 0, 0, 0, 0));
    }

    // A pad pulled and another put in its slot between two polls: the next poll gives it a number of its own.
    onPage(globalThis, "gamepaddisconnected", event => {
        state.pads.delete(event.gamepad?.index);
    });

    state.screen = describeScreen();
    onPage(globalThis, "resize", lookAtScreen);
    watchEdges();

    // A lock is granted a while after it was asked for, and the program may have let the pointer go, or
    // its window, meanwhile.
    onPage(document, "pointerlockchange", () => {
        const asked = state.pointerLockAsked;
        state.pointerLockAsked = null;

        if (asked && document.pointerLockElement === asked && state.pointerLockCanvas === 0) {
            document.exitPointerLock?.();
        }
    });

    onPage(document, "pointerlockerror", () => {
        state.pointerLockAsked = null;
    });

    // ── Clipboard ────────────────────────────────────────────────────────────────────────────
    //
    // A page may only read the clipboard from inside a paste gesture, so what WebClipboard serves is
    // what the last paste delivered — which its documentation says is the only thing a browser
    // will ever let it have, and is why that interface is synchronous.

    onPage(document, "paste", event => {
        // The program has the key and the clipboard, and pastes by them: the browser putting the text
        // into the field as well would have it typed a second time. A field of the page's own is not ours.
        if (isTextInputField(event.target)) {
            event.preventDefault();
        } else if (isEditable(event.composedPath?.()[0] ?? event.target)) {
            // Nor is what it brought: that is for the field it went into.
            return;
        }

        const data = event.clipboardData;

        if (!data) {
            return;
        }

        state.clipboardText = data.getData("text/plain") ?? "";
        state.clipboardData.clear();
        forgetClipboardImage();

        for (const type of data.types ?? []) {
            if (type !== "Files") {
                state.clipboardData.set(type, data.getData(type) ?? "");
            }
        }

        clipboardChanged();

        for (const item of data.items ?? []) {
            if (item.type?.startsWith("image/")) {
                decodeClipboardImage(item.getAsFile());
                break;
            }
        }
    });
}

/** Says that a paste brought something: its text and data at once, and its image once that is decoded. */
function clipboardChanged() {
    push(Kind.clipboardChanged, 0, performance.now(), state.modifiers, 0, 0, 0, 0, 0, 0, 0);
}

function forgetClipboardImage() {
    state.clipboardImage = null;
    state.clipboardImageTurn++;
}

async function decodeClipboardImage(file) {
    if (!file || !globalThis.createImageBitmap) {
        return;
    }

    const turn = state.clipboardImageTurn;

    try {
        const bitmap = await createImageBitmap(file);

        // Pasted over, or cleared, meanwhile.
        if (turn !== state.clipboardImageTurn) {
            bitmap.close();
            return;
        }

        const surface = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = surface.getContext("2d");
        context.drawImage(bitmap, 0, 0);

        const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
        state.clipboardImage = { width: bitmap.width, height: bitmap.height, pixels: image.data };
        bitmap.close();
        clipboardChanged();
    } catch {
        // An image this browser cannot decode: none, as it is since the paste.
    }
}

export function hasClipboardText() { return state.clipboardText !== ""; }

export function clipboardText() { return state.clipboardText; }

export function setClipboardText(text) {
    if (!navigator.clipboard?.writeText) {
        return false;
    }

    // Asynchronous, and the permission answer arrives too late to report. What is returned is
    // "this browser has the API and we asked it", not "the clipboard now holds this" — which is
    // the strongest true statement available from a synchronous call.
    navigator.clipboard.writeText(text).catch(() => { });
    state.clipboardText = text;
    state.clipboardData.clear();

    // Empty text is a clipboard with nothing on it, not with a text of nothing.
    if (text) {
        state.clipboardData.set("text/plain", text);
    }

    forgetClipboardImage();
    return true;
}

// What a page may write beside text, where the browser does not say.
const writtenFormats = ["text/plain", "text/html", "image/png"];

// Asks the browser to put one format on the clipboard: `content` is a blob or
// the promise of one, which Safari wants within the gesture. False where it
// has no way to, or does not take the format.
function writeClipboard(format, content) {
    const Item = globalThis.ClipboardItem;

    if (!Item || !navigator.clipboard?.write || !(Item.supports?.(format) ?? writtenFormats.includes(format))) {
        return false;
    }

    try {
        navigator.clipboard.write([new Item({ [format]: content })]).catch(() => { });
    } catch {
        return false;
    }

    state.clipboardText = "";
    state.clipboardData.clear();
    forgetClipboardImage();
    return true;
}

export function setClipboardImage(view, width, height) {
    if (!globalThis.OffscreenCanvas) {
        return false;
    }

    // The program's memory is its own again once this returns.
    const pixels = new Uint8ClampedArray(view);
    const encode = async () => {
        const surface = new OffscreenCanvas(width, height);
        surface.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
        return await surface.convertToBlob({ type: "image/png" });
    };

    const encoded = encode();
    // One this browser cannot encode is refused by the write; or by nobody,
    // where none was asked for.
    encoded.catch(() => { });

    if (!writeClipboard("image/png", encoded)) {
        return false;
    }

    state.clipboardImage = { width, height, pixels };
    return true;
}

export function setClipboardData(view, format) {
    let text;

    // A paste brings a format as text, so one that is not text would not be read back.
    try {
        text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(new Uint8Array(view));
    } catch {
        return false;
    }

    if (!writeClipboard(format, new Blob([text], { type: format }))) {
        return false;
    }

    state.clipboardData.set(format, text);

    if (format === "text/plain") {
        state.clipboardText = text;
    }

    return true;
}

export function clipboardImageWidth() { return state.clipboardImage?.width ?? 0; }
export function clipboardImageHeight() { return state.clipboardImage?.height ?? 0; }

export function readClipboardImage(view) {
    const image = state.clipboardImage;

    if (!image || view.length < image.pixels.length) {
        return false;
    }

    // Re-wrapped as a Uint8Array: ImageData.data is a Uint8ClampedArray, which a view over the
    // program's memory is not. Same buffer, no copy.
    view.set(new Uint8Array(image.pixels.buffer, image.pixels.byteOffset, image.pixels.byteLength));
    return true;
}

/** The formats the last paste brought text of, a line each. */
export function clipboardFormats() { return [...state.clipboardData.keys()].join("\n"); }

/** What the last paste brought of a format, or null where it brought none. */
export function clipboardData(format) {
    return state.clipboardData.get(format) ?? null;
}

export function clearClipboard() {
    state.clipboardText = "";
    forgetClipboardImage();
    state.clipboardData.clear();
    navigator.clipboard?.writeText?.("").catch(() => { });
}

// ── Text input and the IME ───────────────────────────────────────────────────────────────────
//
// A canvas cannot host an IME. What can is a real editable element, so text input puts an
// invisible one over the caret, focuses it, and reads composition events off it. Invisible rather
// than absent: an element with display:none or zero size gets no IME at all in Safari, and one
// parked off-screen makes the candidate window appear in the corner — which is the bug this exists
// to avoid. It takes no pointer: a press where it lies is the canvas's.

// The field while text input is on, and out of everybody's way while it is off: nothing can focus it
// then, and what cannot be focused may be hidden from a screen reader.
function offerTextInput(input, on) {
    input.disabled = !on;

    if (on) {
        input.removeAttribute("aria-hidden");
    } else {
        input.setAttribute("aria-hidden", "true");
    }
}

function ensureTextInput() {
    if (state.textInput) {
        return state.textInput;
    }

    const input = document.createElement("input");
    input.type = "text";
    input.autocapitalize = "off";
    input.autocomplete = "off";
    input.spellcheck = false;
    // The program's to focus, never the user's with Tab.
    input.tabIndex = -1;
    offerTextInput(input, false);

    Object.assign(input.style, {
        position: "fixed",
        left: "0px",
        top: "0px",
        width: "1px",
        height: "1px",
        // Safari on an iPhone zooms in on a field of less, and stays there.
        fontSize: "16px",
        padding: "0",
        border: "none",
        outline: "none",
        opacity: "0",
        background: "transparent",
        color: "transparent",
        caretColor: "transparent",
        pointerEvents: "none",
        zIndex: "2147483647"
    });

    input.addEventListener("compositionstart", () => {
        state.composing = true;
    });

    input.addEventListener("compositionupdate", event => {
        if (state.textInputCanvas === 0 || state.closingTextInput) {
            return;
        }

        const text = event.data ?? "";
        // The caret sits at the end of the pre-edit string: no browser reports where inside a
        // composition it actually is, and the end is where every IME puts it in practice.
        // Counted in characters, as the program counts, and not in UTF-16 units.
        pushText(Kind.textEditing, state.textInputCanvas, event.timeStamp, state.modifiers,
            0, 0, text, [...text].length);
    });

    input.addEventListener("compositionend", event => {
        // Abandoned, by deactivateTextInput or with the canvas: the browser ends it as the focus moves,
        // with the word so far, which the user did not commit.
        if (!state.composing) {
            input.value = "";
            return;
        }

        endComposition(event.timeStamp);

        if (event.data) {
            pushText(Kind.textInput, state.textInputCanvas, event.timeStamp, state.modifiers, 0, 0, event.data, 0);
        }

        input.value = "";
    });

    input.addEventListener("input", event => {
        // While composing, `input` fires for every pre-edit change and its data is not committed
        // text; compositionend is what commits. Emitting here as well is how a Japanese user gets
        // every intermediate reading typed into the field.
        if (state.composing || event.isComposing) {
            return;
        }

        // Not a paste, which the paste listener has kept for the clipboard, and nothing of a field that
        // is closing: what is left in it then is a composition abandoned.
        if (input.value && event.inputType !== "insertFromPaste" && state.textInputCanvas !== 0 && !state.closingTextInput) {
            pushText(Kind.textInput, state.textInputCanvas, event.timeStamp, state.modifiers, 0, 0, input.value, 0);
        }

        input.value = "";
    });

    // Keys still have to reach the game while a text field is open — Escape closes the chat box,
    // Enter sends it — and the canvas is not focused, so they are forwarded from here.
    input.addEventListener("keydown", event => {
        if (state.textInputCanvas === 0 || tellsOfCapsLock(state.textInputCanvas, event)) {
            return;
        }

        const key = keyOf(event);
        const modifiers = modifiersOf(event);

        // The input method's: Enter commits its word, the arrows move among its candidates. 229 is what
        // a browser says of one it has not told us is composing yet, or any more.
        if (event.isComposing || event.keyCode === 229) {
            state.composedKeys.add(key);
            state.fieldKeyHeard = false;
            return;
        }

        state.composedKeys.delete(key);
        state.fieldKeyHeard = key !== 0;
        push(Kind.keyDown, state.textInputCanvas, event.timeStamp, modifiers,
            letterOf(event), 0, 0, 0, characterOf(event), key, event.repeat ? 1 : 0);

        if (isOwned(event) || opensBrowserUi(event)) {
            event.preventDefault();
        }
    });

    // Some on-screen keyboards name no key at all, and say only what is to be done to the text. What an
    // editor does by a key is that key, pressed and let go.
    input.addEventListener("beforeinput", event => {
        const key = event.inputType === "deleteContentBackward" ? Keys.Backspace
            : event.inputType === "insertLineBreak" || event.inputType === "insertParagraph" ? Keys.Enter
            : 0;

        if (key === 0 || state.textInputCanvas === 0 || state.fieldKeyHeard || state.composing || event.isComposing) {
            return;
        }

        for (const kind of [Kind.keyDown, Kind.keyUp]) {
            push(kind, state.textInputCanvas, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, key, 0);
        }
    });

    input.addEventListener("keyup", event => {
        if (state.textInputCanvas === 0 || tellsOfCapsLock(state.textInputCanvas, event)) {
            return;
        }

        // Its press was the input method's.
        if (state.composedKeys.delete(keyOf(event))) {
            modifiersOf(event);
            return;
        }

        push(Kind.keyUp, state.textInputCanvas, event.timeStamp, modifiersOf(event),
            letterOf(event), 0, 0, 0, 0, keyOf(event), 0);
    });

    // While the field holds the focus it is the window's: the focus leaving it for anywhere but its
    // canvas (another tab, the address bar, another element) is the window losing the focus, and
    // coming back from there is the window gaining it.
    const fromOrToItsCanvas = target => !!target && target === state.canvases.get(state.textInputCanvas)?.element;

    input.addEventListener("blur", event => {
        if (state.canvases.has(state.textInputCanvas) && !fromOrToItsCanvas(event.relatedTarget)) {
            focusLost(state.textInputCanvas, event.timeStamp);
        }
    });

    input.addEventListener("focus", event => {
        if (state.canvases.has(state.textInputCanvas) && !fromOrToItsCanvas(event.relatedTarget)) {
            push(Kind.windowFocusGained, state.textInputCanvas, event.timeStamp, state.modifiers, 0, 0, 0, 0, 0, 0, 0);
        }
    });

    document.body.appendChild(input);
    state.textInput = input;
    return input;
}

// A TextInputPurpose, as the field's type and inputmode. An address stays a field of text: one of
// type email or url takes characters away and gives no caret.
const purposes = [["text", "text"], ["password", "text"], ["text", "decimal"], ["text", "email"], ["text", "url"], ["text", "tel"]];

// A TextCapitalization, as `autocapitalize` has it.
const capitals = ["off", "sentences", "words", "characters"];

/** `traits` has the capitals in two bits, and above them whether words are corrected and lines many. */
export function activateTextInput(handle, purpose = 0, traits = 0) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return false;
    }

    state.textInputCanvas = handle;
    const input = ensureTextInput();
    [input.type, input.inputMode] = purposes[purpose] ?? purposes[0];
    input.autocapitalize = capitals[traits & 3];
    input.spellcheck = (traits & 4) !== 0;
    // Safari's own, and Chromium's since 2025: an attribute, since no property is everywhere.
    input.setAttribute("autocorrect", input.spellcheck ? "on" : "off");
    input.enterKeyHint = (traits & 8) !== 0 ? "enter" : "";
    input.value = "";
    offerTextInput(input, true);
    placeTextInput(canvas);
    input.focus({ preventScroll: true });
    return true;
}

/** Says that nothing is being composed any more. */
function endComposition(timeStamp) {
    state.composing = false;
    pushText(Kind.textEditing, state.textInputCanvas, timeStamp, state.modifiers, 0, 0, "", 0);
}

/**
 * Closes the text input and gives the focus back to its canvas, straight from the field, so that
 * the move is one the canvas's focus listener knows as its own and not a window focus change. A
 * composition in progress is abandoned.
 */
export function deactivateTextInput() {
    if (state.composing) {
        endComposition(performance.now());
    }

    const canvas = state.canvases.get(state.textInputCanvas);
    const input = state.textInput;

    state.closingTextInput = true;

    if (input && document.activeElement === input) {
        canvas?.element.focus({ preventScroll: true });

        // Gone, or hidden, which takes no focus.
        if (document.activeElement === input) {
            input.blur();
        }
    }

    state.closingTextInput = false;

    if (input) {
        offerTextInput(input, false);
        input.value = "";
    }

    state.textInputCanvas = 0;
}

/** Puts the invisible field where the caret is, so the candidate window opens under it. */
export function setCandidateArea(handle, x, y, width, height) {
    const canvas = state.canvases.get(handle);

    if (!canvas) {
        return;
    }

    // Kept for when the text input is opened, where it is not.
    canvas.candidateArea = [x, y, width, height];

    if (state.textInputCanvas === handle) {
        placeTextInput(canvas);
    }
}

function placeTextInput(canvas) {
    if (!canvas.candidateArea) {
        return;
    }

    const [x, y, width, height] = canvas.candidateArea;
    const input = state.textInput;
    const { left, top, scale } = boxOf(canvas.element);

    Object.assign(input.style, {
        left: `${left + x * scale[0]}px`,
        top: `${top + y * scale[1]}px`,
        width: `${Math.max(1, width * scale[0])}px`,
        height: `${Math.max(1, height * scale[1])}px`
    });
}

/**
 * Whether this browser puts a keyboard on screen: whether its main pointer is coarse, a finger. No API
 * answers the question directly, and a tablet with a mouse and no keyboard of its own is missed.
 */
export function hasOnScreenKeyboard() {
    return !!globalThis.matchMedia && holds("(pointer: coarse)");
}

/**
 * Where the on-screen keyboard is, as four numbers written into the caller's buffer: x, y, width,
 * height in CSS pixels from the canvas's top left, all zero when nothing is covered.
 *
 * VirtualKeyboard is Chromium-only and measures nothing until a page sets overlaysContent, which
 * also has the keyboard no longer shorten the visual viewport: so it is asked where the page set it,
 * which is the page's choice, and visualViewport everywhere else. Both are real measurements — no
 * guess is made from window heights, which is the trick that misreports split-screen and hardware
 * keyboards.
 */
export function onScreenKeyboardArea(view) {
    if (view.length < 4) {
        return false;
    }

    const nothing = () => {
        view.set(Float64Array.of(0, 0, 0, 0), 0);
        return false;
    };

    // Both measures are the viewport's: from its pixels to the canvas's, which is the text input's, or the
    // page's one. One set() of four doubles, so the view is written once and never indexed. Not measured
    // before something covers it: this is asked in every frame, and the browser lays the page out for it.
    const covers = (x, y, width, height) => {
        const canvas = state.canvases.get(state.textInputCanvas) ?? state.canvases.values().next().value;
        const { left, top, scale } = canvas ? boxOf(canvas.element) : { left: 0, top: 0, scale: [1, 1] };
        view.set(Float64Array.of((x - left) / scale[0], (y - top) / scale[1], width / scale[0], height / scale[1]), 0);
        return true;
    };

    const keyboard = navigator.virtualKeyboard;

    if (keyboard?.overlaysContent && keyboard.boundingRect) {
        const rect = keyboard.boundingRect;

        return rect.width > 0 && rect.height > 0 ? covers(rect.x, rect.y, rect.width, rect.height) : nothing();
    }

    const viewport = globalThis.visualViewport;

    if (!viewport || !state.textInput || document.activeElement !== state.textInput) {
        return nothing();
    }

    // Zoomed by a pinch the viewport is so many times smaller, and that is no keyboard: what is
    // left of the window at the zoom is. It begins where the viewport ends.
    const zoom = viewport.scale || 1;
    const hidden = (globalThis.innerHeight - viewport.height * zoom) / zoom;
    const from = viewport.offsetTop + viewport.height;
    const covered = Math.min(globalThis.innerHeight - from, hidden);

    return covered > 1 ? covers(0, from, globalThis.innerWidth, covered) : nothing();
}

export function isTextInputActive() {
    return !!state.textInput && document.activeElement === state.textInput;
}

// ── Gamepads ─────────────────────────────────────────────────────────────────────────────────
//
// The Gamepad API is polled, not evented: navigator.getGamepads() returns a snapshot and there is
// no way to be told a button changed. So the snapshot crosses to the program once per frame and the diff
// that turns it into events happens there, where it can be tested without a browser and without a
// physical pad.

/** Axes and buttons per gamepad record, matching the standard mapping's 4 and 17 with room. */
const GamepadAxes = 8;
const GamepadButtons = 24;
const GamepadRecord = 4 + GamepadAxes + GamepadButtons;

/** The pads by slot, or none in a page whose Permissions-Policy forbids them, where asking throws. */
function gamepadSlots() {
    try {
        return navigator.getGamepads?.() ?? [];
    } catch {
        return [];
    }
}

/**
 * The number of the pad in a slot: its own, never given again, so that one put in another's place is told
 * from it. By its id, and by the gamepaddisconnected heard between two polls (attachDocumentListeners),
 * which tells two pads of one model apart.
 */
function padNumber(slot, pad) {
    let seen = state.pads.get(slot);

    if (seen?.id !== pad.id) {
        seen = { id: pad.id, number: state.nextPad++ };
        state.pads.set(slot, seen);
    }

    return seen.number;
}

/**
 * Writes one record per slot: [index, the pad's number or 0 for none, mapping, buttonCount, axes…,
 * buttons…]. Returns how many records were written. The browser takes empty slots off the end of its list,
 * so a pad that is gone may be one with no record.
 */
export function pollGamepads(view) {
    const pads = gamepadSlots();
    const capacity = Math.floor(view.length / GamepadRecord);
    let written = 0;

    // Staged and handed over with one set(), so the view is written once. A host whose view is
    // not a typed array works too.
    const staged = new Float64Array(capacity * GamepadRecord);

    for (let slot = 0; slot < pads.length && written < capacity; slot++) {
        const pad = pads[slot];
        let at = written * GamepadRecord;

        if (!pad) {
            state.pads.delete(slot);
            staged[at] = slot;
            staged[at + 1] = 0;
            staged.fill(0, at + 2, at + GamepadRecord);
            written++;
            continue;
        }

        staged[at++] = slot;
        staged[at++] = padNumber(slot, pad);
        staged[at++] = pad.mapping === "standard" ? 1 : 0;
        staged[at++] = Math.min(pad.buttons.length, GamepadButtons);

        for (let axis = 0; axis < GamepadAxes; axis++) {
            staged[at + axis] = axis < pad.axes.length ? pad.axes[axis] : 0;
        }

        at += GamepadAxes;

        for (let button = 0; button < GamepadButtons; button++) {
            staged[at + button] = button < pad.buttons.length ? pad.buttons[button].value : 0;
        }

        written++;
    }

    for (const slot of [...state.pads.keys()]) {
        if (slot >= pads.length) {
            state.pads.delete(slot);
        }
    }

    if (written > 0) {
        view.set(staged.subarray(0, written * GamepadRecord), 0);
    }

    return written;
}

export function gamepadName(index) {
    const pad = gamepadSlots()[index];
    return pad ? pad.id : "";
}

// What each pad was last asked to play, for the main motors and the triggers' apart, with when it
// ends, and the timer that goes on with the longer.
const rumbles = new WeakMap();

/**
 * Runs one pair of motors, and the other on as it was. A pad plays one effect at a time, so both pairs
 * are in it (playMotors).
 */
function playRumble(index, pair, first, second, milliseconds) {
    const actuator = gamepadSlots()[index]?.vibrationActuator;

    if (!actuator?.playEffect) {
        return false;
    }

    const playing = rumbles.get(actuator) ?? { main: [0, 0, 0], triggers: [0, 0, 0], next: 0 };
    playing[pair] = [first, second, performance.now() + milliseconds];
    rumbles.set(actuator, playing);
    playMotors(actuator, playing);
    return true;
}

/** Plays what both pairs have, until the first of them is over, and then what is left of the other. */
function playMotors(actuator, playing) {
    clearTimeout(playing.next);
    const now = performance.now();
    const left = motors => Math.max(0, motors[2] - now);
    const running = [left(playing.main), left(playing.triggers)].filter(time => time > 0);
    const duration = running.length > 0 ? Math.min(...running) : 0;
    const magnitude = (motors, at) => left(motors) > 0 ? motors[at] : 0;
    const effect = {
        duration,
        strongMagnitude: magnitude(playing.main, 0),
        weakMagnitude: magnitude(playing.main, 1)
    };

    if (runsTriggers(actuator)) {
        effect.leftTrigger = magnitude(playing.triggers, 0);
        effect.rightTrigger = magnitude(playing.triggers, 1);
        actuator.playEffect("trigger-rumble", effect).catch(() => { });
    } else {
        actuator.playEffect("dual-rumble", effect).catch(() => { });
    }

    if (Math.max(...running) > duration) {
        // Not before the first is over, or its last moment would be played again.
        playing.next = setTimeout(() => playMotors(actuator, playing), Math.ceil(duration));
    }
}

const runsTriggers = actuator => !!actuator?.playEffect && !!actuator.effects?.includes("trigger-rumble");

/** Rumble of the main motors, where the pad and the browser both have it. */
export function rumble(index, low, high, milliseconds) {
    return playRumble(index, "main", low, high, milliseconds);
}

/** Rumble of the motors in the triggers, where the pad and the browser both have it. */
export function rumbleTriggers(index, left, right, milliseconds) {
    return hasTriggerRumble(index) && playRumble(index, "triggers", left, right, milliseconds);
}

/** Whether the triggers have motors: `trigger-rumble` is among the actuator's effects, in Chromium. */
export function hasTriggerRumble(index) {
    return runsTriggers(gamepadSlots()[index]?.vibrationActuator);
}

export function stopRumble(index) {
    const actuator = gamepadSlots()[index]?.vibrationActuator;

    if (actuator) {
        clearTimeout(rumbles.get(actuator)?.next);
        rumbles.delete(actuator);
        actuator.reset?.().catch(() => { });
    }
}

export function hasRumble(index) {
    const pad = gamepadSlots()[index];
    return !!pad?.vibrationActuator?.playEffect;
}

// ── Screen, processors, power ────────────────────────────────────────────────────────────────

export function screenWidth() { return screen.width; }
export function screenHeight() { return screen.height; }
export function screenAvailWidth() { return screen.availWidth; }
export function screenAvailHeight() { return screen.availHeight; }

// Where the work area begins on the screen. No standard has availLeft and availTop, and every browser
// does, but counted over all the screens: the screen's own place is taken off where the browser says it.
export function screenAvailLeft() { return (screen.availLeft ?? 0) - (screen.left ?? 0); }
export function screenAvailTop() { return (screen.availTop ?? 0) - (screen.top ?? 0); }

export function isHdr() {
    return !!globalThis.matchMedia && holds("(dynamic-range: high)");
}

// What WebDisplays says of the screen, but for HDR, whose query tells of its own changes.
function describeScreen() {
    return [screen.width, screen.height, screen.availWidth, screen.availHeight, screenAvailLeft(), screenAvailTop(), globalThis.devicePixelRatio].join(" ");
}

// Queues DisplaysChanged where the screen is another than it was: the page was moved to a second one, or
// its size, work area or scale changed. Looked at as the window is resized and once a pump, since most
// browsers have no event for a move. Before `initialize` and after `shutDown` nothing is looked at.
function lookAtScreen() {
    if (state.screen === null) {
        return;
    }

    const now = describeScreen();

    if (now !== state.screen) {
        state.screen = now;
        push(Kind.displaysChanged, 0, performance.now(), state.modifiers, 0, 0, 0, 0, 0, 0, 0);
    }
}

// Not exported: `initialize` is the only caller and it is in this file. An `export` here would
// claim a WebHost call that does not exist, which tests/js/platform-web.test.mjs refuses.
function startBatteryWatch() {
    // getBattery() is gone from Firefox and Safari, on purpose: it is a fingerprinting surface.
    // Absent means "this browser will not say", which WebPowerInfo already models as absent.
    navigator.getBattery?.().then(battery => {
        state.battery = battery;
    }).catch(() => { });
}

export function hasBattery() { return !!state.battery; }
export function batteryLevel() { return state.battery ? state.battery.level : -1; }
export function batteryCharging() { return !!state.battery?.charging; }

export function batteryDischargingTime() {
    const seconds = state.battery?.dischargingTime;
    return seconds === undefined || !isFinite(seconds) ? -1 : seconds;
}

export function openUrl(url) {
    // Not with "noopener": window.open then returns null for a tab it opened as for one the pop-up
    // blocker refused, by the HTML Standard. The opened page still gets no handle to this one, with
    // which it could navigate it somewhere else: its opener is taken away before this script ends,
    // and so before the page is loaded. A javascript: URL is no page and would run as this one.
    try {
        if (new URL(url, document.baseURI).protocol === "javascript:") {
            return false;
        }
    } catch {
        return false;
    }

    const opened = globalThis.open(url, "_blank");

    if (!opened) {
        return false;
    }

    opened.opener = null;
    return true;
}

// ── Notifications ────────────────────────────────────────────────────────────────────────────

/** 1 where the page may post, 0 where it may ask, -1 where the user refused, -2 with no Notification. */
export function notificationPermission() {
    if (typeof globalThis.Notification !== "function") {
        return -2;
    }

    const permission = globalThis.Notification.permission;
    return permission === "granted" ? 1 : permission === "denied" ? -1 : 0;
}

/**
 * Asks the user, and says when they have answered: the answer itself is notificationPermission's. A
 * browser that will not ask (outside a click or a key) answers at once, with nothing changed.
 */
export function requestNotificationPermission() {
    const session = state.session;
    const answered = () => {
        if (session === state.session) {
            push(Kind.notificationsAnswered, 0, performance.now(), 0, 0, 0, 0, 0, 0, 0, 0);
        }
    };

    globalThis.Notification.requestPermission().then(answered, answered);
}

const pageToken = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16)).join("-");

/**
 * For the page: has notifications with buttons go through its service worker, whose script is
 * notification-worker.js or takes it in. Before the program starts, which asks whether there are any.
 */
export function useNotificationWorker(registration) {
    const { serviceWorker } = navigator;

    if (!state.notificationWorker) {
        serviceWorker.addEventListener("message", event => {
            const { data } = event;

            if (data?.platformNotification === "whose") {
                event.ports[0].postMessage(data.page === state.page);
            } else if (data?.platformNotification === "pressed") {
                pushText(Kind.notificationPressed, 0, performance.now(), 0, 0, 0, data.text, 0);
            }
        });
        serviceWorker.startMessages?.();
    }

    state.page ??= pageToken();
    state.notificationWorker = registration;
    registration.active?.postMessage({ platformNotification: "ready" });
}

/** Whether a notification has buttons: the page gave its service worker, and the browser shows some. */
export function hasNotificationActions() {
    return Boolean(state.notificationWorker?.active) && globalThis.Notification?.maxActions > 0;
}

// Shown and closed one after another, as they were asked for: each is a promise of the worker's.
function throughWorker(what) {
    state.notificationWork = state.notificationWork.then(what).catch(error => console.warn(`A notification was not shown: ${error.message}`));
}

// The program's list of actions: a unit separator between the parts of one, a record separator between two.
function actionsOf(list) {
    return !list ? [] : list.split("\u001e").map(one => {
        const [action, title, placeholder] = one.split("\u001f");
        // A field is not in every browser that has buttons: another shows the button alone.
        return action.includes("?") ? { action, title, type: "text", placeholder } : { action, title };
    });
}

// The urgency is NotificationUrgency's: 0 comes silently, 2 stays until the user has done with it. The picture is a PNG.
export function showNotification(tag, title, body, urgency = 1, picture = null, actions = "") {
    let shown;
    const icon = picture?.length ? URL.createObjectURL(new Blob([picture.slice()], { type: "image/png" })) : undefined;
    const letGo = () => {
        if (icon) {
            URL.revokeObjectURL(icon);
        }
    };

    const options = { tag, body, icon, silent: urgency === 0, requireInteraction: urgency === 2 };
    const worker = state.notificationWorker?.active ? state.notificationWorker : null;
    const showThroughWorker = () => {
        const data = { platformNotification: true, page: state.page, url: location.href };
        throughWorker(() => worker.showNotification(title, { ...options, data, actions: actionsOf(actions) }).finally(letGo));
        return true;
    };

    if (worker && actions) {
        return showThroughWorker();
    }

    try {
        shown = new globalThis.Notification(title, options);
    } catch {
        // Chrome on Android has the constructor and throws from it: there, only a service worker may.
        if (worker) {
            return showThroughWorker();
        }

        letGo();
        return false;
    }

    state.notifications.set(tag, shown);
    const forget = () => {
        letGo();
        if (state.notifications.get(tag) === shown) {
            state.notifications.delete(tag);
        }
    };

    shown.onclose = forget;
    shown.onclick = () => {
        // The tab, which only this handler may bring forward; the canvas is focused by the program.
        globalThis.focus();
        shown.close();
        forget();
        pushText(Kind.notificationPressed, 0, performance.now(), 0, 0, 0, tag, 0);
    };

    return true;
}

export function closeNotification(tag) {
    state.notifications.get(tag)?.close();
    state.notifications.delete(tag);

    if (state.notificationWorker) {
        throughWorker(async () => {
            for (const shown of await state.notificationWorker.getNotifications({ tag })) {
                shown.close();
            }
        });
    }
}

// ── Dropped files ────────────────────────────────────────────────────────────────────────────
//
// Parked in arrival order, matching the order of the dropFile events in the same drain. The event
// carries the name because that is all PlatformEvent has room for; the size and the type, by which a
// program decides whether it wants the file, are asked for beside it, and the bytes separately, and
// asynchronously, because reading a File is a Promise and always was.

export function droppedFileCount() {
    return state.droppedFiles.length;
}

export function droppedFileName(index) {
    return state.droppedFiles[index]?.name ?? "";
}

/** A parked File's size in bytes, which the browser knows with nothing read. */
export function droppedFileSize(index) {
    return state.droppedFiles[index]?.size ?? 0;
}

/** Its MIME type, by its name's extension, or nothing where the browser knows none. */
export function droppedFileType(index) {
    return state.droppedFiles[index]?.type ?? "";
}

/**
 * Releases the first `count` parked Files — the ones the program took last frame. Counted rather than
 * emptied, because a drop that happened between the two pumps is already in the array and clearing
 * the whole thing would throw it away before anybody saw it.
 */
export function clearDroppedFiles(count) {
    if (count > 0) {
        state.droppedFiles.splice(0, count);
    }
}

/** Begins reading a parked File, which is kept until it is read, whatever clearDroppedFiles lets go of. Its number, or 0. */
export function readDroppedFile(index) {
    const file = state.droppedFiles[index];

    if (!file) {
        return 0;
    }

    const id = state.nextFileRead++;
    const read = { bytes: null, failed: false };
    state.fileReads.set(id, read);
    file.arrayBuffer().then(buffer => {
        read.bytes = new Uint8Array(buffer);
    }, () => {
        // Moved or deleted since it was dropped, or not to be read.
        read.failed = true;
    });
    return id;
}

/** How many bytes a read brought; -1 while it goes on, and -2 where it failed. */
export function fileReadSize(id) {
    const read = state.fileReads.get(id);
    return !read || read.failed ? -2 : read.bytes?.length ?? -1;
}

/** Copies what a read brought and forgets it, or only forgets it where the view has no room. */
export function takeDroppedFile(id, view) {
    const bytes = state.fileReads.get(id)?.bytes;
    state.fileReads.delete(id);

    if (!bytes || view.length < bytes.length) {
        return false;
    }

    view.set(bytes);
    return true;
}

// ── Boot ─────────────────────────────────────────────────────────────────────────────────────

let started = false;

/** Attaches the document-wide listeners. Called by WebPlatform's constructor; nothing until shutDown after that. */
export function initialize() {
    if (started) {
        return;
    }

    started = true;
    attachDocumentListeners();
    startBatteryWatch();
}

/**
 * Undoes `initialize`, for WebPlatform's dispose, once its canvas is destroyed: listens to the page no more,
 * and forgets what was queued and held, so that another platform on the page starts with none of it.
 */
export function shutDown() {
    started = false;
    state.screen = null;
    state.edges?.remove();
    state.edges = null;
    state.covered = [0, 0, 0, 0];
    state.session++;

    for (const [target, type, listener, options] of state.pageListeners.splice(0)) {
        target.removeEventListener(type, listener, options);
    }

    setAsksBeforeLeaving(false);
    setDisplayAwake(false);
    disownChords();
    stopFrameLoop();
    state.textInput?.remove();
    state.textInput = null;
    state.composedKeys.clear();

    // They stay on the user's screen, and bring the tab forward no more.
    for (const shown of state.notifications.values()) {
        shown.onclick = null;
        shown.onclose = null;
    }

    state.notifications.clear();
    state.page = state.notificationWorker ? pageToken() : null;
    state.taken += state.count;
    state.count = 0;
    state.lastPress = null;
    state.strings.clear();
    state.droppedFiles.length = 0;
    state.fileReads.clear();
    state.clipboardText = "";
    state.clipboardData.clear();
    forgetClipboardImage();
    state.modifiers = 0;
    state.pointerLockAsked = null;
}
