// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The browser half's own tests, run under Node against a DOM stub:
//
//     node packages/platform-web/tests/js/platform-web.test.mjs
//
// platform-web.js on a stub of the DOM, and that the script and the program
// agree: it is a contract, not a helper. The twelve-double record, the event
// kinds, the HID key table and the WebHost calls are each written twice, once
// here and once in Sable, and nothing can make one side derive the other across
// the language boundary. So the Sable sources are read here, and every copy
// compared.
//
// Everything asserted is arithmetic and table lookup; what needs a real
// browser (pointer lock, the IME, full screen) is not touched. No clock, no
// network: one turn of the event loop, for a promise the paste listener awaits,
// is an ordering and not a delay. No dependencies, no install step. Exits
// non-zero on the first failure.

import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";

// ── A DOM stub, big enough to make a canvas and fire events at it ────────────────────────────

const listeners = new Map();
const keyOf = (target, type) => `${target.__id}:${type}`;

/** Takes a listener off, whatever its options: no test here has one listener twice. */
function removeEventListener(type, listener) {
    listeners.set(keyOf(this, type), (listeners.get(keyOf(this, type)) ?? []).filter(kept => kept !== listener));
}

let nextId = 1;

function makeElement(tag) {
    return {
        __id: nextId++,
        tagName: tag.toUpperCase(),
        style: {},
        attributes: {},
        width: 0,
        height: 0,
        tabIndex: 0,
        value: "",
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        hasAttribute(name) { return name in this.attributes; },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        addEventListener(type, listener) {
            listeners.set(keyOf(this, type), (listeners.get(keyOf(this, type)) ?? []).concat(listener));
        },
        removeEventListener,
        focus(options) { globalThis.document.activeElement = this; this.focusOptions = options; },
        blur() { globalThis.document.activeElement = null; },
        removed: false,
        remove() { this.removed = true; },
        appendChild() { },
        requestPointerLock() { },
        requestFullscreen: () => Promise.resolve(),
        setPointerCapture() {
            // As the Pointer Events specification has it.
            if (document.pointerLockElement) {
                throw new DOMException("the pointer is locked", "InvalidStateError");
            }
        },
        releasePointerCapture() { }
    };
}

const body = makeElement("body");
const canvasElement = makeElement("canvas");

// A canvas with no CSS size, which the layout sizes from its own width and height attributes, in
// CSS pixels: what measure() writes, it would read back next time.
const bareElement = makeElement("canvas");
bareElement.width = 300;
bareElement.height = 150;
bareElement.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: bareElement.style.width ? parseFloat(bareElement.style.width) : bareElement.width,
    height: bareElement.style.height ? parseFloat(bareElement.style.height) : bareElement.height
});

globalThis.document = {
    __id: 0,
    body,
    activeElement: null,
    visibilityState: "visible",
    // Whether the page has the focus, which activeElement does not say.
    focused: true,
    hasFocus() { return this.focused; },
    title: "",
    fullscreenElement: null,
    pointerLockElement: null,
    createElement: makeElement,
    querySelector: selector => (selector === "#view" ? canvasElement : selector === "#bare" ? bareElement : null),
    addEventListener(type, listener) {
        listeners.set(keyOf(this, type), (listeners.get(keyOf(this, type)) ?? []).concat(listener));
    },
    removeEventListener,
    exitPointerLock() { this.pointerLockExits = (this.pointerLockExits ?? 0) + 1; },
    exitFullscreen: () => Promise.resolve()
};

globalThis.devicePixelRatio = 2;
// What a phone covers of the page, as its style sheet has it: left, top, right and bottom.
let covered = [0, 0, 0, 0];
globalThis.getComputedStyle = element => element.tagName === "CANVAS" ? (element.computed ?? {})
    : { paddingLeft: `${covered[0]}px`, paddingTop: `${covered[1]}px`, paddingRight: `${covered[2]}px`, paddingBottom: `${covered[3]}px` };
globalThis.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 };
// The `change` listeners the resolution queries hold, so that a test can see one taken off.
const mediaListeners = new Set();
// The queries that hold, for a test to say.
const mediaMatches = new Set();
// How many queries were made.
let queriesMade = 0;
globalThis.matchMedia = query => (queriesMade++, {
    get matches() { return mediaMatches.has(query); },
    addEventListener(_, listener) { if (query.startsWith("(resolution")) mediaListeners.add(listener); },
    removeEventListener(_, listener) { mediaListeners.delete(listener); }
});

// Each observer, with the element it watches, for a test to call back as the layout would.
const observers = [];
// Whether the browser counts a box in device pixels: Safari does not.
let observesPixels = true;
globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); }
    observe(element, options) {
        if (options?.box === "device-pixel-content-box" && !observesPixels) throw new TypeError("not a box");
        this.element = element;
        this.box = options?.box;
    }
    disconnect() { this.disconnected = true; }
};
const observe = element => observers.filter(o => o.element === element && !o.disconnected).forEach(o => o.callback([]));
const observePixels = (element, inlineSize, blockSize) =>
    observers.filter(o => o.element === element && !o.disconnected).forEach(o => o.callback([{ devicePixelContentBoxSize: [{ inlineSize, blockSize }] }]));
globalThis.__id = -1;
globalThis.addEventListener = document.addEventListener;
globalThis.removeEventListener = removeEventListener;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => { };
globalThis.innerWidth = 800;
globalThis.innerHeight = 600;

// Two ports, and the empty one is the half that matters: getGamepads() returns a sparse array
// with a null for every empty port, and pollGamepads has a branch of its own for those.
const stubGamepad = {
    index: 1,
    id: "Test Pad (STANDARD GAMEPAD)",
    mapping: "standard",
    axes: [0.25, -0.5, 0, 0],
    buttons: [{ value: 1 }, { value: 0 }],
    vibrationActuator: null
};

// navigator is a getter-only global in modern Node, so it is redefined rather than assigned.
Object.defineProperty(globalThis, "navigator", {
    value: { hardwareConcurrency: 8, getGamepads: () => [null, stubGamepad] },
    configurable: true
});

function fire(element, type, event) {
    for (const listener of listeners.get(keyOf(element, type)) ?? []) {
        listener({ preventDefault() { }, timeStamp: 0, ...event });
    }
}

// ── Assertions ───────────────────────────────────────────────────────────────────────────────

let passed = 0;

function check(condition, what) {
    if (!condition) {
        console.error(`FAILED: ${what}`);
        process.exit(1);
    }

    passed++;
}

function equal(actual, expected, what) {
    check(actual === expected, `${what} — expected ${expected}, got ${actual}`);
}

function near(actual, expected, what) {
    check(Math.abs(actual - expected) < 1e-9, `${what} — expected ${expected}, got ${actual}`);
}

// ── The module, and the Sable it has to agree with ───────────────────────────────────────────

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "../..");
const sable = file => readFileSync(join(pkg, file), "utf8");

// A file URL, not the path: on Windows a path's drive letter reads as a URL scheme.
const scriptPath = join(pkg, "www/platform-web.js");
const platform = await import(pathToFileURL(scriptPath).href);
const script = readFileSync(scriptPath, "utf8");

/** `Name = 12` members of a Sable enum, as a map. */
function enumValues(source) {
    const values = new Map();

    for (const match of source.matchAll(/^\s+([A-Z]\w*) = (\d+)\s*$/gm)) {
        values.set(match[1], Number(match[2]));
    }

    return values;
}

/** A `const Name = { a: 1, ... }` table of the script, evaluated. */
function scriptTable(name) {
    const start = script.indexOf(`const ${name} = {`);
    check(start >= 0, `the script has a ${name} table`);
    const end = script.indexOf("};", start);
    return Function(`"use strict"; return (${script.slice(start + `const ${name} = `.length, end + 1)});`)();
}

// ── The record is the same twelve doubles on both sides ──────────────────────────────────────

const RECORD = Number(/const RECORD = (\d+);/.exec(script)[1]);
const stride = Number(/static let stride: Int = (\d+)/.exec(sable("src/WebEventRecord.sb"))[1]);
equal(RECORD, stride, "the script's RECORD is WebEventRecord.stride");

const GamepadRecord = 4 + Number(/const GamepadAxes = (\d+);/.exec(script)[1]) + Number(/const GamepadButtons = (\d+);/.exec(script)[1]);
const gamepadSource = sable("src/WebGamepad.sb");
const sableGamepadRecord = 4
    + Number(/static let axisCount: Int = (\d+)/.exec(gamepadSource)[1])
    + Number(/static let buttonCount: Int = (\d+)/.exec(gamepadSource)[1]);
equal(GamepadRecord, sableGamepadRecord, "a gamepad record is WebGamepad.recordStride on both sides");

// ── The kinds are PlatformEventKind's and WebEventKind's ─────────────────────────────────────

const Kind = scriptTable("Kind");
const platformKinds = enumValues(sable("../platform/src/PlatformEventKind.sb"));
const webKinds = enumValues(sable("src/WebEventKind.sb"));

for (const [name, value] of Object.entries(Kind)) {
    const capitalized = name[0].toUpperCase() + name.slice(1);
    const expected = platformKinds.get(capitalized) ?? webKinds.get(capitalized);
    equal(value, expected, `the script's Kind.${name} is the Sable kind's value`);
}

// The modifier bits are KeyModifiers'.
const Mod = scriptTable("Mod");
const modifierValues = enumValues(sable("../platform/src/KeyModifiers.sb"));

for (const [name, value] of Object.entries(Mod)) {
    equal(value, modifierValues.get(name[0].toUpperCase() + name.slice(1)), `Mod.${name} is KeyModifiers' bit`);
}

// The HID table names only keys Key has, which WebKeys lets through (`Key.of`; KeyTests has every
// one of them), each of them once.
const Keys = scriptTable("Keys");
const keyValues = new Set(enumValues(sable("../platform/src/Key.sb")).values());
equal(new Set(Object.values(Keys)).size, Object.keys(Keys).length, "no two codes are one key");

for (const [code, usage] of Object.entries(Keys)) {
    check(keyValues.has(usage), `Keys.${code} (${usage}) is a value of Key`);
}

// ── Every export is a WebHost call, and every WebHost call has its export ────────────────────
//
// Which script functions a BrowserWebHost member calls. A member answered from two calls (a
// size) names both; one with no call of its own (the clipboard image's size) names what it reads.

const calls = {
    initialize: ["initialize"],
    shutDown: ["shutDown"],
    isPageHidden: ["isPageHidden"],
    drainEvents: ["drainEvents"],
    droppedEvents: ["droppedEvents"],
    now: ["now"],
    colorScheme: ["colorScheme"],
    accessibility: ["accessibility"],
    pointers: ["pointers"],
    isCrossOriginIsolated: ["isCrossOriginIsolated"],
    isApple: ["isApple"],
    modifiers: ["modifiers"],
    takeString: ["takeString"],
    createCanvas: ["createCanvas"],
    destroyCanvas: ["destroyCanvas"],
    clientSize: ["clientWidth", "clientHeight"],
    safeInsets: ["safeInset"],
    pixelSize: ["pixelWidth", "pixelHeight"],
    dpiScale: ["dpiScale"],
    setAcceptsDrops: ["setAcceptsDrops"],
    setClientSize: ["setClientSize"],
    setVisible: ["setVisible"],
    isVisible: ["isVisible"],
    setOpacity: ["setOpacity"],
    opacity: ["opacity"],
    focus: ["focus"],
    isFocused: ["isFocused"],
    setTitle: ["setTitle"],
    requestFullscreen: ["requestFullscreen"],
    exitFullscreen: ["exitFullscreen"],
    isFullscreen: ["isFullscreen"],
    setCursor: ["setCursor"],
    requestPointerLock: ["requestPointerLock"],
    exitPointerLock: ["exitPointerLock"],
    isPointerLocked: ["isPointerLocked"],
    setAsksBeforeLeaving: ["setAsksBeforeLeaving"],
    startFrameLoop: ["startFrameLoop"],
    stopFrameLoop: ["stopFrameLoop"],
    waker: ["wakeSoon"],
    whenWoken: [],
    refreshRate: ["refreshRate"],
    hasClipboardText: ["hasClipboardText"],
    clipboardText: ["clipboardText"],
    setClipboardText: ["setClipboardText"],
    setClipboardImage: ["setClipboardImage"],
    setClipboardData: ["setClipboardData"],
    clipboardImageSize: ["clipboardImageWidth", "clipboardImageHeight"],
    readClipboardImage: ["readClipboardImage"],
    clipboardFormats: ["clipboardFormats"],
    clipboardData: ["clipboardData"],
    clearClipboard: ["clearClipboard"],
    activateTextInput: ["activateTextInput"],
    deactivateTextInput: ["deactivateTextInput"],
    setCandidateArea: ["setCandidateArea"],
    hasOnScreenKeyboard: ["hasOnScreenKeyboard"],
    onScreenKeyboardArea: ["onScreenKeyboardArea"],
    isTextInputActive: ["isTextInputActive"],
    pollGamepads: ["pollGamepads"],
    gamepadName: ["gamepadName"],
    rumble: ["rumble"],
    rumbleTriggers: ["rumbleTriggers"],
    hasTriggerRumble: ["hasTriggerRumble"],
    stopRumble: ["stopRumble"],
    hasRumble: ["hasRumble"],
    screenSize: ["screenWidth", "screenHeight"],
    screenAvailableSize: ["screenAvailWidth", "screenAvailHeight"],
    screenAvailableOrigin: ["screenAvailLeft", "screenAvailTop"],
    isHdr: ["isHdr"],
    hasBattery: ["hasBattery"],
    batteryLevel: ["batteryLevel"],
    isBatteryCharging: ["batteryCharging"],
    batteryDischargingTime: ["batteryDischargingTime"],
    setOwnedChords: ["disownChords", "ownChord"],
    isDisplayAwake: ["isDisplayAwake"],
    setDisplayAwake: ["setDisplayAwake"],
    openUrl: ["openUrl"],
    notificationPermission: ["notificationPermission"],
    requestNotificationPermission: ["requestNotificationPermission"],
    showNotification: ["showNotification"],
    hasNotificationActions: ["hasNotificationActions"],
    closeNotification: ["closeNotification"],
    droppedFileCount: ["droppedFileCount"],
    droppedFileName: ["droppedFileName"],
    readDroppedFile: ["readDroppedFile"],
    droppedFileSize: ["droppedFileSize"],
    droppedFileType: ["droppedFileType"],
    fileReadSize: ["fileReadSize"],
    takeDroppedFile: ["takeDroppedFile"],
    clearDroppedFiles: ["clearDroppedFiles"]
};

const members = [...sable("src/WebHost.sb").matchAll(/^ {4}(?:fn|var) (\w+)/gm)].map(match => match[1]);
check(members.length > 0, "WebHost's members were read");

for (const member of members) {
    check(member in calls, `WebHost.${member} has script functions named for it`);

    for (const name of calls[member]) {
        equal(typeof platform[name], "function", `WebHost.${member}'s ${name} is an export of the script`);
    }
}

const called = new Set(Object.values(calls).flat());

// The page's to call, before the program starts.
const calledByPages = ["useNotificationWorker"];

for (const name of Object.keys(platform).filter(name => !calledByPages.includes(name))) {
    check(called.has(name), `the export ${name} is called by a WebHost member`);
}

for (const member of Object.keys(calls)) {
    check(members.includes(member), `${member}, named here, is still a WebHost member`);
}

// ── Waking the program ───────────────────────────────────────────────────────────────────────

let wakes = 0;
platform.wakeSoon(() => wakes++);
platform.wakeSoon(() => wakes++);
equal(wakes, 0, "the program is not called from inside its own call");
await Promise.resolve();
equal(wakes, 1, "…but once it has returned, with no frame, and once for two rings");
platform.wakeSoon(() => wakes++);
await Promise.resolve();
equal(wakes, 2, "a ring after that calls it again");

// ── The canvas ───────────────────────────────────────────────────────────────────────────────

const handle = platform.createCanvas("#view");

equal(handle, 1, "createCanvas returns a handle");
equal(canvasElement.attributes["data-platform-canvas"], "1", "the attribute WebCanvas names is stamped on the element");
check(sable("src/WebCanvas.sb").includes('attribute: String = "data-platform-canvas"'), "…and it is WebCanvas.attribute");
equal(canvasElement.style.touchAction, "none", "the browser's own touch gestures are suppressed");

// The backing store is the CSS box times devicePixelRatio, and it is what a swapchain is built at.
equal(platform.clientWidth(handle), 800, "client width is CSS pixels");
equal(platform.pixelWidth(handle), 1600, "pixel width is CSS times DPR");
equal(platform.pixelHeight(handle), 1200, "pixel height is CSS times DPR");
equal(canvasElement.width, 1600, "the canvas backing store was resized");
equal(platform.dpiScale(0), 2, "the page's ratio, for no canvas");
equal(platform.clientWidth(99), 0, "an unknown canvas has no size");

equal(platform.createCanvas("#nothing"), 0, "a selector matching nothing is refused");

// ── The ring ─────────────────────────────────────────────────────────────────────────────────

// A typed array stands in for the program's memory, as a Float64Array over the WebAssembly
// memory's buffer would.
const buffer = new Float64Array(RECORD * 64);

let taken = platform.drainEvents(buffer);

equal(taken, 1, "creating the canvas queued its size");
equal(buffer[0], Kind.windowResized, "…as a WindowResized");
equal(buffer[4], 800, "…carrying the logical width");
equal(buffer[6], 1600, "…and the framebuffer width");

// A box between two pixels is as many as the browser says, which rounds its edges.
observePixels(canvasElement, 1599, 1200);
equal(canvasElement.width, 1599, "the store is the browser's own count of pixels");
equal(platform.pixelWidth(handle), 1599, "…and so is the framebuffer");
equal(platform.drainEvents(buffer), 1, "…which is a resize, though the box is the size it was");
observePixels(canvasElement, 1700, 1200);
equal(canvasElement.width, 1600, "a count that is not of this layout is not taken");
observe(canvasElement);
equal(canvasElement.width, 1600, "with no count it is the size times the ratio");
platform.drainEvents(buffer);

// ── Keyboard: KeyboardEvent.code onto USB HID, by position ───────────────────────────────────

fire(canvasElement, "keydown", {
    code: "KeyQ", timeStamp: 12.5, repeat: false, shiftKey: true, getModifierState: () => false
});

fire(canvasElement, "keyup", {
    code: "AltRight", timeStamp: 13, altKey: true, getModifierState: () => false
});

taken = platform.drainEvents(buffer);

equal(taken, 2, "two key events");
equal(buffer[0], Kind.keyDown, "a key down");
equal(buffer[9], 20, "KeyQ is HID 20 — the position, not the letter an AZERTY keyboard prints there");
equal(buffer[3], 1, "shift is reported as the left one");
equal(buffer[2], 12.5, "the browser's own timestamp survives, sub-millisecond");
equal(buffer[RECORD + 0], Kind.keyUp, "a key up");
equal(buffer[RECORD + 9], 230, "AltRight is HID 230");
equal(buffer[RECORD + 3], 1 << 5, "…and corrects the modifier mask to the right-hand bit, which is AltGr");

fire(canvasElement, "keydown", { code: "Unidentified", timeStamp: 1, getModifierState: () => false });
platform.drainEvents(buffer);
equal(buffer[9], 0, "a key with no HID position is Key.Unknown, for the program to drop");

for (const [code, usage] of [["NumpadEqual", 103], ["AudioVolumeMute", 127], ["NumpadComma", 133], ["IntlRo", 135], ["KanaMode", 136], ["IntlYen", 137], ["Convert", 138], ["NonConvert", 139], ["Lang1", 144], ["Lang2", 145]]) {
    fire(canvasElement, "keydown", { code, timeStamp: 1, getModifierState: () => false });
    platform.drainEvents(buffer);
    equal(buffer[9], usage, `${code} is HID ${usage}`);
}

fire(canvasElement, "keydown", { code: "KeyA", timeStamp: 1, repeat: true, getModifierState: n => n === "CapsLock" });
platform.drainEvents(buffer);
equal(buffer[10], 1, "a repeat is said in the device slot");
equal(buffer[3], 1 << 8, "caps lock is a modifier bit");

// What a press types, as a code point: the layout's letter, and nothing for a named key, a chord or
// a press the input method takes. AltGr types, though Windows says Control and Alt are held.
const altGraph = n => n === "AltGraph";

for (const [what, press, types] of [
    ["a letter", { key: "j" }, 0x6a],
    ["Shift's letter", { key: "J", shiftKey: true }, 0x4a],
    ["another layout's letter", { key: "ш" }, 0x448],
    ["a character of two UTF-16 units", { key: "😀" }, 0x1f600],
    ["Escape", { key: "Escape" }, 0],
    ["a dead key", { key: "Dead" }, 0],
    ["Ctrl+J", { key: "j", ctrlKey: true }, 0],
    ["Meta+J", { key: "j", metaKey: true }, 0],
    ["AltGr's character", { key: "@", ctrlKey: true, altKey: true, getModifierState: altGraph }, 0x40],
    ["a press being composed", { key: "k", isComposing: true }, 0],
]) {
    fire(canvasElement, "keydown", { code: "KeyJ", timeStamp: 1, getModifierState: () => false, ...press });
    platform.drainEvents(buffer);
    equal(buffer[8], types, `${what} types ${types}`);
}

// What is on the key, which a shortcut goes by, in a chord too.
for (const [what, press, letter] of [
    ["a letter", { key: "z" }, 0x7a],
    ["Shift's letter", { key: "Z", shiftKey: true }, 0x7a],
    ["Ctrl+Z", { key: "z", ctrlKey: true }, 0x7a],
    ["Ctrl+Shift+Z", { key: "Z", ctrlKey: true, shiftKey: true }, 0x7a],
    ["Shift's sign", { key: "!", shiftKey: true }, 0],
    ["AltGr's character", { key: "@", ctrlKey: true, altKey: true, getModifierState: altGraph }, 0],
    ["Escape", { key: "Escape" }, 0],
]) {
    fire(canvasElement, "keydown", { code: "KeyY", timeStamp: 1, getModifierState: () => false, ...press });
    platform.drainEvents(buffer);
    equal(buffer[4], letter, `${what} is ${letter} on the key`);
}

// ── Wheel: three units, one contract ─────────────────────────────────────────────────────────

fire(canvasElement, "wheel", { deltaMode: 1, deltaX: 0, deltaY: -3, offsetX: 10, offsetY: 20, timeStamp: 1 });
fire(canvasElement, "wheel", { deltaMode: 0, deltaX: 0, deltaY: -100, offsetX: 10, offsetY: 20, timeStamp: 2 });
fire(canvasElement, "wheel", { deltaMode: 2, deltaX: 0, deltaY: -1, offsetX: 10, offsetY: 20, timeStamp: 3 });
fire(canvasElement, "wheel", { deltaMode: 1, deltaX: 3, deltaY: 0, offsetX: 10, offsetY: 20, timeStamp: 4 });

taken = platform.drainEvents(buffer);

equal(taken, 4, "four wheel events");
equal(buffer[0], Kind.mouseWheel, "a wheel event");
near(buffer[7], 1, "three lines up is one notch, positive up (Firefox)");
equal(buffer[9], 1, "…and lines are a notched wheel");
near(buffer[RECORD + 7], 1, "a hundred pixels up is one notch (Chrome, trackpad)");
equal(buffer[RECORD + 9], 0, "…and pixels are no evidence of notches");
near(buffer[2 * RECORD + 7], 1, "one page up is one notch");
near(buffer[3 * RECORD + 6], 1, "three lines right is one notch, positive right, as the desktop's backends give it");
near(buffer[3 * RECORD + 7], 0, "…and no vertical scroll");

// A trackpad's pinch is a wheel with a Control that nobody holds; and with one held, a wheel.
const pinch = { deltaMode: 0, deltaX: 0, deltaY: -10, ctrlKey: true, offsetX: 10, offsetY: 20, timeStamp: 5 };
let isPrevented = false;
fire(canvasElement, "wheel", { ...pinch, preventDefault: () => { isPrevented = true; } });
check(isPrevented, "a pinch does not zoom the page");
fire(canvasElement, "keydown", { code: "ControlLeft", key: "Control", ctrlKey: true, timeStamp: 6, getModifierState: () => false });
fire(canvasElement, "wheel", pinch);
fire(canvasElement, "keyup", { code: "ControlLeft", key: "Control", ctrlKey: false, timeStamp: 7, getModifierState: () => false });
equal(platform.drainEvents(buffer), 4, "a pinch, and a wheel between two keys");
equal(buffer[0], Kind.trackpadPinched, "a pinch is one");
near(buffer[8], Math.exp(0.1), "…by a factor above 1 as the fingers part");
equal(buffer[3], 0, "…with no Control held");
equal(buffer[2 * RECORD], Kind.mouseWheel, "Ctrl and the wheel are not a pinch");

// ── Mouse: role, not side; offset, not a layout read ─────────────────────────────────────────

// What a browser sends for the mouse, by the Pointer Events specification: the pointer event, whose
// `detail` is 0, and right after it the mouse event, whose `detail` is the click count.
const mouse = (type, button, buttons, x, y, detail) => {
    const event = { button, buttons, offsetX: x, offsetY: y, timeStamp: 3 };
    fire(canvasElement, type, { ...event, pointerType: "mouse", pointerId: 1, detail: 0 });

    if (button >= 0) {
        // buttons 1, 2, 4 are the primary, the secondary and the middle one, whose `button` is 0, 2, 1.
        const isDown = (buttons & [1, 4, 2][button]) !== 0;
        fire(canvasElement, isDown ? "mousedown" : "mouseup", { ...event, detail });
    }
};

mouse("pointerdown", 2, 2, 5, 6, 1);

taken = platform.drainEvents(buffer);

equal(taken, 1, "a mouse button");
equal(buffer[0], Kind.mouseButtonDown, "…down");
equal(buffer[9], 2, "PointerEvent.button 2 is MouseButton.Secondary");
equal(buffer[10], 1, "…pressed once");
equal(buffer[4], 5, "the position comes from offsetX");
equal(buffer[5], 6, "…and offsetY");

mouse("pointermove", -1, 2, 8, 10);
equal(platform.drainEvents(buffer), 1, "a move with a button held is a move alone");
equal(buffer[0], Kind.mouseMoved, "a move");
equal(buffer[6], 3, "…whose delta is the difference from the last position");
equal(buffer[7], 4, "…on both axes");

// Three moves folded into one event, which is the last of them.
const folded = [[10, 11, 5], [13, 11, 6], [14, 15, 7]].map(([clientX, clientY, timeStamp]) => ({ clientX, clientY, timeStamp }));
fire(canvasElement, "pointermove", {
    pointerType: "mouse", pointerId: 1, button: -1, buttons: 2, offsetX: 14, offsetY: 15, clientX: 14, clientY: 15, timeStamp: 7,
    getCoalescedEvents: () => folded
});
equal(platform.drainEvents(buffer), 3, "each move folded into an event is told of");
equal([0, 1, 2].map(i => buffer.slice(i * RECORD + 4, i * RECORD + 8).join()).join(" "), "10,11,2,1 13,11,3,0 14,15,1,4", "…in order, the deltas adding up");
check(buffer[2] < buffer[RECORD + 2] && buffer[RECORD + 2] < buffer[2 * RECORD + 2], "…each with its own time");

mouse("pointerup", 2, 0, 8, 10, 1);
equal(platform.drainEvents(buffer), 1, "the button let go");
equal(buffer[0], Kind.mouseButtonUp, "…is its release");
equal(buffer[9], 2, "…of the same button");

// The count is the system's own, not one derived from timestamps.
for (const clicks of [1, 2, 3]) {
    mouse("pointerdown", 0, 1, 5, 6, clicks);
    mouse("pointerup", 0, 0, 5, 6, clicks);
}

equal(platform.drainEvents(buffer), 6, "three clicks are six events");

for (const clicks of [1, 2, 3]) {
    const at = (clicks - 1) * 2 * RECORD;
    equal(buffer[at + 10], clicks, `press ${clicks} says it is the ${clicks}. click`);
    equal(buffer[at + RECORD + 10], clicks, "…and so does its release");
}

// A drain that takes only what came before the press leaves the press to be counted.
mouse("pointermove", -1, 0, 5, 6);
fire(canvasElement, "pointerdown", { pointerType: "mouse", button: 0, buttons: 1, offsetX: 5, offsetY: 6, detail: 0, timeStamp: 3, pointerId: 1 });
equal(platform.drainEvents(new Float64Array(RECORD)), 1, "the move is taken");
fire(canvasElement, "mousedown", { button: 0, buttons: 1, detail: 2 });
equal(platform.drainEvents(buffer), 1, "…then the press");
equal(buffer[10], 2, "…with its count");
mouse("pointerup", 0, 0, 5, 6, 2);
platform.drainEvents(buffer);

// ── Several buttons: pointerdown and pointerup are the first and the last alone ──────────────

mouse("pointerdown", 0, 1, 5, 6, 1);
mouse("pointermove", 2, 3, 5, 6, 1);
mouse("pointermove", 0, 2, 5, 6, 1);
mouse("pointerup", 2, 0, 5, 6, 1);

taken = platform.drainEvents(buffer);
const chord = [];

for (let index = 0; index < taken; index++) {
    if (buffer[index * RECORD] !== Kind.mouseMoved) {
        chord.push(`${buffer[index * RECORD]}:${buffer[index * RECORD + 9]}`);
    }
}

equal(chord.join(" "),
    `${Kind.mouseButtonDown}:1 ${Kind.mouseButtonDown}:2 ${Kind.mouseButtonUp}:1 ${Kind.mouseButtonUp}:2`,
    "each press and each release is reported once, a button pressed while another is held among them");

fire(canvasElement, "pointerdown", {
    pointerType: "touch", button: 0, offsetX: 1, offsetY: 1, timeStamp: 4, pointerId: 2
});

equal(platform.drainEvents(buffer), 0, "a touch is not also reported as a pointer, or every finger arrives twice");

// ── A pen is a mouse ─────────────────────────────────────────────────────────────────────────

fire(canvasElement, "pointerdown", {
    pointerType: "pen", button: 0, offsetX: 7, offsetY: 8, detail: 1, timeStamp: 4, pointerId: 3
});
fire(canvasElement, "pointermove", { pointerType: "pen", offsetX: 9, offsetY: 8, timeStamp: 4 });
fire(canvasElement, "pointerup", {
    pointerType: "pen", button: 0, offsetX: 9, offsetY: 8, detail: 1, timeStamp: 4, pointerId: 3
});

taken = platform.drainEvents(buffer);

equal(taken, 3, "a pen's press, move and release arrive, which a desktop browser sends no touches for");
equal(buffer[0], Kind.mouseButtonDown, "…as the mouse's");
equal(buffer[9], 1, "…the primary button");
equal(buffer[RECORD + 0], Kind.mouseMoved, "…then a move");
equal(buffer[2 * RECORD + 0], Kind.mouseButtonUp, "…then the release");

// Turned round, a pen draws with its eraser: button 5, and 32 among the buttons.
fire(canvasElement, "pointerdown", {
    pointerType: "pen", button: 5, buttons: 32, offsetX: 7, offsetY: 8, detail: 0, timeStamp: 4, pointerId: 3
});
fire(canvasElement, "pointermove", { pointerType: "pen", button: -1, buttons: 32, offsetX: 9, offsetY: 8, timeStamp: 4, pointerId: 3 });
fire(canvasElement, "pointerup", {
    pointerType: "pen", button: 5, buttons: 0, offsetX: 9, offsetY: 8, detail: 0, timeStamp: 4, pointerId: 3
});
equal(platform.drainEvents(buffer), 3, "a pen's eraser presses, moves and lets go");
equal(`${buffer[0]}:${buffer[9]} ${buffer[RECORD]} ${buffer[2 * RECORD]}:${buffer[2 * RECORD + 9]}`,
    `${Kind.mouseButtonDown}:1 ${Kind.mouseMoved} ${Kind.mouseButtonUp}:1`, "…as the primary button");

// A pen's record says which end it is, how hard it presses and how it leans; a mouse's says nothing.
fire(canvasElement, "pointermove", {
    pointerType: "pen", button: -1, buttons: 1, pressure: 0.25, tiltX: 30, tiltY: -45, offsetX: 9, offsetY: 8, timeStamp: 4, pointerId: 3
});
fire(canvasElement, "pointermove", {
    pointerType: "pen", button: -1, buttons: 32, pressure: 0.5, tiltX: 0, tiltY: 0, offsetX: 9, offsetY: 8, timeStamp: 4, pointerId: 3
});
fire(canvasElement, "pointermove", { pointerType: "mouse", button: -1, buttons: 0, pressure: 0, offsetX: 9, offsetY: 8, timeStamp: 4, pointerId: 1 });
equal(platform.drainEvents(buffer), 3, "three moves");
equal(buffer[11], 2 + 4 * (120 + 181 * 45), "a pen's tip, 30 degrees to the right and 45 away");
equal(buffer[8], 0.25, "…and its pressure");
equal(buffer[RECORD + 11], 3 + 4 * (90 + 181 * 90), "its eraser, upright");
equal(buffer[2 * RECORD + 11], 0, "a mouse");
equal(buffer[2 * RECORD + 8], 1, "…which presses in full");

// The browser takes the pen over, for a scroll or a palm: a pointercancel and no pointerup.
fire(canvasElement, "pointerdown", {
    pointerType: "pen", button: 0, buttons: 1, offsetX: 7, offsetY: 8, detail: 0, timeStamp: 4, pointerId: 3
});
fire(canvasElement, "pointercancel", {
    pointerType: "pen", button: 0, buttons: 0, offsetX: 0, offsetY: 0, detail: 0, timeStamp: 5, pointerId: 3
});
equal(platform.drainEvents(buffer), 2, "a press the browser cancels is let go");
equal(buffer[RECORD + 0], Kind.mouseButtonUp, "…as a release");
equal(buffer[RECORD + 9], 1, "…of the button that was held");
equal(buffer[RECORD + 4], 7, "…where the pen last was, a cancel having no position");
fire(canvasElement, "pointercancel", { pointerType: "pen", button: 0, buttons: 0, offsetX: 0, offsetY: 0, timeStamp: 5, pointerId: 3 });
fire(canvasElement, "pointercancel", { pointerType: "touch", button: 0, buttons: 0, offsetX: 0, offsetY: 0, timeStamp: 5, pointerId: 4 });
equal(platform.drainEvents(buffer), 0, "…once, and nothing where nothing was held");

fire(canvasElement, "touchstart", {
    changedTouches: [{ identifier: 5, clientX: 1, clientY: 1, force: 0.5, touchType: "stylus" }], timeStamp: 4
});
equal(platform.drainEvents(buffer), 0, "a pencil iPadOS also sends as a touch is not a finger as well");

// Chrome on Android sends a stylus as a pen's pointer and as a touch that does not say what it is.
const stylus = [{ identifier: 0, clientX: 7, clientY: 8, force: 0.5 }];
const pen = { pointerType: "pen", button: 0, buttons: 1, offsetX: 7, offsetY: 8, clientX: 7, clientY: 8, timeStamp: 4, pointerId: 3 };
fire(canvasElement, "pointerdown", pen);
fire(canvasElement, "touchstart", { changedTouches: stylus, timeStamp: 4 });
fire(canvasElement, "touchmove", { changedTouches: [{ ...stylus[0], clientX: 9 }], timeStamp: 4 });
fire(canvasElement, "pointerup", { ...pen, buttons: 0 });
fire(canvasElement, "touchend", { changedTouches: stylus, timeStamp: 4 });
taken = platform.drainEvents(buffer);
equal([...Array(taken).keys()].map(index => buffer[index * RECORD]).join(" "), `${Kind.mouseButtonDown} ${Kind.mouseButtonUp}`, "a stylus Android sends as both is one press");
fire(canvasElement, "touchstart", { changedTouches: stylus, timeStamp: 5 });
fire(canvasElement, "touchend", { changedTouches: stylus, timeStamp: 5 });
equal(platform.drainEvents(buffer), 2, "…and a finger at the same place after it is a finger");
fire(canvasElement, "pointerdown", pen);
fire(canvasElement, "touchstart", { changedTouches: [{ identifier: 1, clientX: 70, clientY: 80, force: 0.5 }], timeStamp: 5 });
fire(canvasElement, "touchend", { changedTouches: [{ identifier: 1, clientX: 70, clientY: 80 }], timeStamp: 5 });
fire(canvasElement, "pointerup", { ...pen, buttons: 0 });
equal(platform.drainEvents(buffer), 4, "…as is one beside the pen");

// ── Touch: the browser's identifier and its pressure ─────────────────────────────────────────

fire(canvasElement, "touchstart", {
    changedTouches: [{ identifier: 99, clientX: 30, clientY: 40, force: 0.5 }], timeStamp: 4
});

taken = platform.drainEvents(buffer);

equal(taken, 1, "a touch down");
equal(buffer[0], Kind.touchDown, "…as TouchDown");
equal(buffer[10], 99, "the browser's identifier, for TouchTracker to turn into a small dense id");
equal(buffer[8], 0.5, "pressure");
equal(buffer[4], 30, "the position, from the bounding rect TouchEvent has no offset for");

fire(canvasElement, "touchcancel", { changedTouches: [{ identifier: 99, clientX: 30, clientY: 40 }], timeStamp: 5 });
platform.drainEvents(buffer);
equal(buffer[0], Kind.touchUp, "a cancel lets the finger go");
equal(buffer[9], 1, "…and says that it was one");
fire(canvasElement, "touchend", { changedTouches: [{ identifier: 99, clientX: 30, clientY: 40 }], timeStamp: 6 });
platform.drainEvents(buffer);
equal(buffer[0], Kind.touchUp, "a finger lifted");
equal(buffer[9], 0, "…is no cancel");

// ── Focus ────────────────────────────────────────────────────────────────────────────────────

fire(canvasElement, "blur", {});
platform.drainEvents(buffer);
equal(buffer[0], Kind.windowFocusLost, "losing the focus is the window's");
equal(buffer[3], 0, "…and forgets the modifiers, released where the page did not hear");

// ── The text input's field is the canvas's, not another window ───────────────────────────────

canvasElement.focusOptions = undefined;
platform.focus(handle);
equal(canvasElement.focusOptions?.preventScroll, true, "asking for the focus does not scroll the page to the canvas");
fire(canvasElement, "focus", {});
platform.drainEvents(buffer);
check(platform.activateTextInput(handle), "text input opens on a canvas");
const field = document.activeElement;
check(field !== canvasElement && platform.isTextInputActive(), "…and the hidden field has the focus");
check(platform.isFocused(handle), "…which is still the window's focus");
equal(field.autocapitalize, "off", "…and capitalizes nothing by itself");
platform.activateTextInput(handle, 0, 1 | 4 | 8);
equal(`${field.autocapitalize} ${field.spellcheck} ${field.enterKeyHint}`, "sentences true enter", "a chat box's keyboard");
platform.activateTextInput(handle, 0, 2);
equal(`${field.autocapitalize} ${field.spellcheck} ${field.enterKeyHint}`, "words false ", "a name's");
platform.activateTextInput(handle);
fire(canvasElement, "blur", { relatedTarget: field });
fire(field, "focus", { relatedTarget: canvasElement });
equal(platform.drainEvents(buffer), 0, "the focus moving from the canvas to its own field is no focus change");

let prevented = false;
fire(canvasElement, "mousedown", { preventDefault() { prevented = true; } });
check(prevented, "a press on the canvas is kept from taking the focus from the field");
fire(canvasElement, "pointerdown", { pointerType: "mouse", button: 0, offsetX: 1, offsetY: 1, detail: 1, timeStamp: 6, pointerId: 1 });
equal(document.activeElement, field, "…and pointerdown does not take it either");
check(platform.isTextInputActive(), "…so the text input stays open");
fire(canvasElement, "pointerup", { pointerType: "mouse", button: 0, offsetX: 1, offsetY: 1, detail: 1, timeStamp: 6, pointerId: 1 });
platform.drainEvents(buffer);

fire(field, "blur", { relatedTarget: null });
platform.drainEvents(buffer);
equal(buffer[0], Kind.windowFocusLost, "the focus leaving the page from the field is the window's");
equal(buffer[1], handle, "…the field's canvas's");
fire(field, "focus", { relatedTarget: null });
platform.drainEvents(buffer);
equal(buffer[0], Kind.windowFocusGained, "…and coming back to the field is the window's too");
check(field.tabIndex === -1 && !field.disabled && !field.hasAttribute("aria-hidden"), "Tab does not go to the field, and what has the focus is not hidden");

platform.deactivateTextInput();
check(field.disabled && field.hasAttribute("aria-hidden"), "with text input off nothing can focus the field");
platform.drainEvents(buffer);
prevented = false;

for (const type of ["keydown", "beforeinput", "keyup"]) {
    fire(field, type, { code: "Tab", key: "Tab", inputType: "deleteContentBackward", timeStamp: 6, preventDefault() { prevented = true; } });
}

equal(platform.drainEvents(buffer), 0, "…and a key it hears all the same is nobody's");
check(!prevented, "…and the browser's to act on");
equal(document.activeElement, canvasElement, "closing the text input gives the focus back to the canvas");
fire(field, "blur", { relatedTarget: canvasElement });
fire(canvasElement, "focus", { relatedTarget: field });
equal(platform.drainEvents(buffer), 0, "…which is no focus change either");
prevented = false;
fire(canvasElement, "mousedown", { preventDefault() { prevented = true; } });
check(!prevented, "…and a press focuses the canvas again as it should");

// ── Strings travel by handle ─────────────────────────────────────────────────────────────────

// A canvas takes no drops until it is told to: the browser hears that over it, and a drop that
// comes all the same is held nowhere.
const over = { dataTransfer: { dropEffect: "copy" }, offsetX: 1, offsetY: 2, timeStamp: 5 };
fire(canvasElement, "dragover", over);
equal(over.dataTransfer.dropEffect, "none", "a canvas that takes no drops refuses what is dragged over it");
fire(canvasElement, "drop", { dataTransfer: { files: [{ name: "no.txt" }], getData: () => "no" }, offsetX: 1, offsetY: 2, timeStamp: 5 });
equal(platform.drainEvents(buffer), 0, "…and queues none");
equal(platform.droppedFileCount(), 0, "…nor holds the file");
platform.setAcceptsDrops(handle, true);
over.dataTransfer.dropEffect = "copy";
fire(canvasElement, "dragover", over);
equal(over.dataTransfer.dropEffect, "copy", "one that takes them leaves the effect be");
fire(canvasElement, "dragover", over);
fire(canvasElement, "dragover", { ...over, offsetX: 3 });
fire(canvasElement, "dragleave", { timeStamp: 6 });
equal(platform.drainEvents(buffer), 3, "a drag begins, moves where it moved, and leaves");
equal(buffer[0], Kind.dropBegin, "it begins where it came in");
equal(buffer[RECORD + 0], Kind.dropMoved, "…says where it went");
equal(buffer[RECORD + 4] > buffer[4], true, "…which is further right");
equal(buffer[2 * RECORD + 0], Kind.dropCanceled, "…and that it is gone with nothing dropped");
fire(canvasElement, "dragleave", { timeStamp: 6 });
equal(platform.drainEvents(buffer), 0, "a drag that is not there does not leave");

fire(canvasElement, "drop", {
    dataTransfer: { files: [{ name: "level.vxb", size: 12 }], getData: () => "hello" },
    offsetX: 1, offsetY: 2, timeStamp: 5
});

taken = platform.drainEvents(buffer);

// The files are bracketed, so that the program can tell one drag of five files from five drags
// of one.
equal(taken, 4, "a bracket, the dropped file inside it, and the text that came with it");
equal(buffer[0], Kind.dropBegin, "the bracket opens first");
equal(buffer[4], buffer[RECORD + 4], "…carrying the same position as the file, which is where the group is hit-tested");
equal(buffer[RECORD + 0], Kind.dropFile, "then the file");
equal(platform.takeString(buffer[RECORD + 8]), "level.vxb", "the file's name, by handle");
equal(platform.takeString(buffer[RECORD + 8]), "", "…and the handle is released once taken");
equal(buffer[2 * RECORD + 0], Kind.dropText, "then the text, which came with them");
equal(platform.takeString(buffer[2 * RECORD + 8]), "hello", "the dropped text");
equal(buffer[3 * RECORD + 0], Kind.dropComplete, "then the bracket closes");

equal(platform.droppedFileCount(), 1, "the File itself is held, because a browser gives no path");
equal(platform.droppedFileName(0), "level.vxb", "…under the same index as the event's order");
platform.clearDroppedFiles(1);
equal(platform.droppedFileCount(), 0, "and let go when the program has taken it");

fire(canvasElement, "drop", {
    dataTransfer: { files: [
        { name: "a", arrayBuffer: () => Promise.resolve(new Uint8Array([1, 2, 3]).buffer) },
        { name: "b", arrayBuffer: () => Promise.reject(new Error("NotFoundError")) }
    ], getData: () => "" },
    offsetX: 1, offsetY: 2, timeStamp: 5
});
platform.drainEvents(buffer);
const [readA, readB] = [platform.readDroppedFile(0), platform.readDroppedFile(1)];
equal(platform.readDroppedFile(2), 0, "a file that is not there is not read");
platform.clearDroppedFiles(2);
equal(platform.fileReadSize(readA), -1, "a file is not read at once, and is kept past its frame");
await new Promise(resolve => setImmediate(resolve));
equal(platform.fileReadSize(readA), 3, "…and says its size once it is");
const contents = new Uint8Array(3);
check(platform.takeDroppedFile(readA, contents), "…and is copied");
equal(contents.join(), "1,2,3", "…whole");
equal(platform.fileReadSize(readA), -2, "…and forgotten");
equal(platform.fileReadSize(readB), -2, "one that cannot be read says so");

// ── A drain smaller than the queue keeps the rest, in order ──────────────────────────────────

for (let index = 0; index < 10; index++) {
    fire(canvasElement, "keydown", { code: "KeyA", timeStamp: index, repeat: false, getModifierState: () => false });
}

const small = new Float64Array(RECORD * 4);
const seen = [];

do {
    taken = platform.drainEvents(small);

    for (let index = 0; index < taken; index++) {
        seen.push(small[index * RECORD + 2]);
    }
} while (taken === 4);

equal(seen.length, 10, "every event survives a drain smaller than the queue");
check(seen.every((value, index) => value === index), `…in order — got ${seen.join(",")}`);

// ── The window's state ───────────────────────────────────────────────────────────────────────

platform.setTitle("Game");
equal(document.title, "Game", "the title is the document's");
platform.setCursor(handle, "pointer");
equal(canvasElement.style.cursor, "pointer", "the cursor is the canvas's CSS");
platform.drainEvents(buffer);
platform.setVisible(handle, true);
platform.setVisible(handle, true);
equal(platform.drainEvents(buffer), 1, "a window made shown says so, once");
equal(buffer[0], Kind.windowShown, "…as its event");
platform.setVisible(handle, false);
equal(canvasElement.style.visibility, "hidden", "hiding is CSS visibility");
check(!platform.isVisible(handle), "…and reads back");
platform.drainEvents(buffer);
equal(buffer[0], Kind.windowHidden, "…and is the window's event");
platform.setVisible(handle, true);
equal(platform.opacity(handle), 1, "a canvas is opaque until told otherwise");
platform.setOpacity(handle, 0.5);
equal(canvasElement.style.opacity, "0.5", "opacity is the canvas's CSS");
equal(platform.opacity(handle), 0.5, "…and reads back");
platform.setOpacity(handle, 1);
equal(canvasElement.style.opacity, "", "…and opaque again is the page's own opacity back");
platform.setOpacity(handle, 0.25);
equal(platform.opacity(0), 1, "an unknown canvas is opaque");
platform.focus(handle);
check(platform.isFocused(handle), "focus is the canvas's");
platform.setClientSize(handle, 320, 200);
equal(canvasElement.style.width, "320px", "a size asked for is a CSS size");

// ── Accessibility ────────────────────────────────────────────────────────────────────────────

equal(platform.accessibility(), 0, "a browser that knows no query answers for nothing");
mediaMatches.add("(prefers-reduced-motion: no-preference)").add("(forced-colors: none)");
equal(platform.accessibility(), 5, "…one that does says neither is asked for");
mediaMatches.clear();
mediaMatches.add("(prefers-reduced-motion: reduce)").add("(prefers-contrast: more)");
equal(platform.accessibility(), 15, "…or that both are");
mediaMatches.clear();
mediaMatches.add("(forced-colors: active)");
equal(platform.accessibility(), 12, "…forced colors are high contrast");
mediaMatches.clear();
mediaMatches.add("(prefers-reduced-transparency: no-preference)").add("(inverted-colors: none)");
equal(platform.accessibility(), 80, "…neither less transparency nor inverted colors");
mediaMatches.clear();
mediaMatches.add("(prefers-reduced-transparency: reduce)").add("(inverted-colors: inverted)");
equal(platform.accessibility(), 240, "…or both");
mediaMatches.clear();

equal(platform.pointers(), 0, "a machine with no pointer has none");
mediaMatches.add("(pointer: coarse)").add("(any-pointer: coarse)").add("(any-pointer: fine)");
equal(platform.pointers(), 13, "a tablet with a mouse is a finger first");
mediaMatches.clear();

// ── Gamepads ─────────────────────────────────────────────────────────────────────────────────

const pads = new Float64Array(GamepadRecord * 4);

equal(platform.pollGamepads(pads), 2, "pollGamepads writes a record per port");
equal(pads[0], 0, "…an empty port reports its slot");
equal(pads[1], 0, "…and reports itself disconnected");
equal(pads[GamepadRecord], 1, "…a connected pad reports its index");
equal(pads[GamepadRecord + 1], 1, "…and reports itself connected");
equal(pads[GamepadRecord + 2], 1, "…and its standard mapping");
equal(pads[GamepadRecord + 3], 2, "…and how many buttons it has");
near(pads[GamepadRecord + 4], 0.25, "…and its first axis");
equal(pads[GamepadRecord + 4 + 8], 1, "…and its first button's value, after the eight axes");
equal(platform.gamepadName(1), "Test Pad (STANDARD GAMEPAD)", "a pad's name is its id");
check(!platform.hasRumble(1), "a pad without an actuator cannot rumble");
check(!platform.rumble(1, 1, 1, 100), "…and says so when asked");

const effects = [];
stubGamepad.vibrationActuator = { playEffect: (kind, options) => { effects.push([kind, options]); return Promise.resolve(); } };
check(platform.rumble(1, 0.75, 0.25, 100), "a pad with an actuator rumbles");
equal(effects[0][1].strongMagnitude, 0.75, "low is the strong motor");
equal(effects[0][1].weakMagnitude, 0.25, "high is the weak one");
equal(effects[0][0], "dual-rumble", "…as the effect every pad has");
check(!platform.hasTriggerRumble(1) && !platform.rumbleTriggers(1, 1, 1, 100), "a pad that lists no trigger-rumble has no trigger motors");
stubGamepad.vibrationActuator = {
    effects: ["dual-rumble", "trigger-rumble"],
    playEffect: (kind, options) => { effects.push([kind, options]); return Promise.resolve(); }
};
check(platform.hasTriggerRumble(1), "one that lists it has them");
check(platform.rumble(1, 0.75, 0.25, 60000), "its main motors rumble");
check(platform.rumbleTriggers(1, 0.5, 1, 60000), "…and its triggers");
equal(effects.at(-1)[0], "trigger-rumble", "…by the effect that has all four");
equal(effects.at(-1)[1].leftTrigger, 0.5, "…the left trigger");
equal(effects.at(-1)[1].rightTrigger, 1, "…the right one");
equal(effects.at(-1)[1].strongMagnitude, 0.75, "…with the main motors as they were");
platform.rumble(1, 0, 0, 100);
equal(effects.at(-1)[1].leftTrigger, 0.5, "…and the triggers go on when the main motors change");
platform.stopRumble(1);
platform.rumble(1, 1, 1, 100);
equal(effects.at(-1)[1].leftTrigger, 0, "…until they are stopped");

const area = new Float64Array(4);
check(!platform.onScreenKeyboardArea(area), "no on-screen keyboard is measured here");
equal(area[2], 0, "…and the area written is empty");

// Chromium's VirtualKeyboard measures nothing until the page sets overlaysContent.
platform.activateTextInput(handle);
globalThis.visualViewport = { height: 300, offsetTop: 0 };
const virtualKeyboard = { overlaysContent: false, boundingRect: { x: 0, y: 0, width: 0, height: 0 } };
navigator.virtualKeyboard = virtualKeyboard;
check(platform.onScreenKeyboardArea(area), "a keyboard is seen by the visual viewport it shortens");
equal(area.join(), "0,300,800,300", "…and covers the rest of the window");
virtualKeyboard.overlaysContent = true;
virtualKeyboard.boundingRect = { x: 0, y: 350, width: 800, height: 250 };
check(platform.onScreenKeyboardArea(area), "…and by the browser's own measure, where the page asked for it");
equal(area.join(), "0,350,800,250", "…which is what is written");
delete navigator.virtualKeyboard;
// Zoomed to twice its size, by two fingers.
globalThis.visualViewport = { height: 300, offsetTop: 0, scale: 2 };
check(!platform.onScreenKeyboardArea(area), "a page that is zoomed has no keyboard for that");
globalThis.visualViewport = { height: 200, offsetTop: 50, scale: 2 };
check(platform.onScreenKeyboardArea(area), "…and may have one");
equal(area.join(), "0,250,800,100", "…which covers what is under the part in view");
delete globalThis.visualViewport;
platform.deactivateTextInput();
platform.drainEvents(buffer);

// ── A URL in a new tab ───────────────────────────────────────────────────────────────────────

let blocked = false;
const tabs = [];
globalThis.open = (url, target, features = "") => {
    if (blocked) {
        return null;
    }

    const tab = { url, target, opener: globalThis };
    tabs.push(tab);

    // By the HTML Standard, for a tab that was opened all the same.
    return /noopener|noreferrer/.test(features) ? null : tab;
};
check(platform.openUrl("https://example.org/"), "a URL opened says so");
equal(tabs.length, 1, "…in one tab");
equal(tabs[0].target, "_blank", "…a new one");
equal(tabs[0].opener, null, "…which has no handle to this page");
blocked = true;
check(!platform.openUrl("https://example.org/"), "…and one the pop-up blocker refused says so");
blocked = false;
check(!platform.openUrl("javascript:alert(1)"), "a script is no page to open");
check(!platform.openUrl("https://["), "…nor is what is no URL");
equal(tabs.length, 1, "…and neither opens a tab");

// ── Full screen, where an iPhone's Safari has none for a canvas ─────────────────────────────

{
    const { requestFullscreen } = canvasElement;
    delete canvasElement.requestFullscreen;
    platform.requestFullscreen(handle);
    platform.exitFullscreen();
    check(!platform.isFullscreen(handle), "a browser that fills the screen with no canvas is asked for nothing");
    Object.assign(canvasElement, { requestFullscreen });
}

// ── The pasted image ─────────────────────────────────────────────────────────────────────────
//
// ImageData.data is a Uint8ClampedArray, and the route is the paste listener rather than a poke at
// module state, because decodeClipboardImage is what produces the clamped array.

globalThis.createImageBitmap = async () => ({ width: 2, height: 2, close() { } });

const clamped = Uint8ClampedArray.of(
    10, 20, 30, 40,
    50, 60, 70, 80,
    90, 100, 110, 120,
    130, 140, 150, 160
);

globalThis.OffscreenCanvas = class {
    getContext() {
        return { drawImage() { }, getImageData: () => ({ data: clamped }) };
    }
};

platform.initialize();

fire(globalThis.document, "paste", {
    clipboardData: {
        types: ["text/plain", "text/html"],
        getData: type => (type === "text/plain" ? "pasted" : type === "text/html" ? "<b>pasted</b>" : ""),
        items: [{ type: "image/png", getAsFile: () => ({ name: "shot.png" }) }]
    }
});

// A turn of the event loop, not a delay: decodeClipboardImage awaits createImageBitmap, so the
// rest of it runs as a microtask, and setImmediate is queued behind every one of those.
await new Promise(resolve => setImmediate(resolve));

equal(platform.clipboardText(), "pasted", "the paste carried its text");
check(platform.hasClipboardText(), "…and says that it has one");
equal(platform.clipboardData("text/html"), "<b>pasted</b>", "…and its other formats");
equal(platform.clipboardFormats(), "text/plain\ntext/html", "…which it names");
equal(platform.clipboardData("image/svg+xml"), null, "…and none it did not carry");
equal(platform.clipboardImageWidth(), 2, "…and decoded the image it carried");
equal(platform.clipboardImageHeight(), 2, "…at its own height");

const pixels = new Uint8Array(16);

check(platform.readClipboardImage(pixels), "readClipboardImage writes the clamped source into a Uint8Array");
equal(pixels[0], 10, "…and the first pixel's red is the one the canvas held");
equal(pixels[3], 40, "…its alpha, so the channel order survived");
equal(pixels[15], 160, "…and the last byte of the last pixel");
check(!platform.readClipboardImage(new Uint8Array(15)), "…and a view one byte short is refused rather than half-filled");

const pasteText = text => fire(globalThis.document, "paste", {
    clipboardData: { types: ["text/plain"], getData: () => text, items: [{ type: "text/plain" }] }
});
const pasteImage = () => fire(globalThis.document, "paste", {
    clipboardData: { types: ["Files"], getData: () => "", items: [{ type: "image/png", getAsFile: () => ({}) }] }
});

pasteText("hello");
equal(platform.clipboardImageWidth(), 0, "a paste of text forgets the image before it");
equal(platform.clipboardText(), "hello", "…and brings its text");

// Decodes that end when the test says.
const decodes = [];
globalThis.createImageBitmap = () => new Promise(resolve => decodes.push(width => resolve({ width, height: 2, close() { } })));
const turn = () => new Promise(resolve => setImmediate(resolve));

const changes = () => {
    const count = platform.drainEvents(buffer);
    return [...Array(count).keys()].filter(index => buffer[index * RECORD] === Kind.clipboardChanged).length;
};
changes();
pasteImage();
equal(changes(), 1, "a paste is told of");
await turn();
equal(changes(), 0, "…and nothing more while its image is decoded");
decodes.shift()(2);
await turn();
equal(platform.clipboardImageWidth(), 2, "an image is there once decoded");
equal(changes(), 1, "…which is told of too");
pasteImage();
equal(platform.clipboardImageWidth(), 0, "a second one forgets the first at once");
pasteImage();
decodes[1](3);
await turn();
decodes[0](2);
await turn();
equal(platform.clipboardImageWidth(), 3, "a decode that ends after a later paste's puts nothing back");

navigator.clipboard = { writeText: () => Promise.resolve() };
check(platform.setClipboardText("copied"), "text is written");
equal(platform.clipboardImageWidth(), 0, "…and forgets the image");
equal(platform.clipboardData("text/plain"), "copied", "…and is the one format there");
check(platform.setClipboardText(""), "empty text is written");
equal(platform.clipboardData("text/plain"), null, "…and leaves no text there, as clearing does");
check(platform.setClipboardText("copied"), "…and text after it");

{
    const utf8 = text => new TextEncoder().encode(text);
    const shot = Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8);
    check(!platform.setClipboardData(utf8("<b>x</b>"), "text/html"), "a browser with no ClipboardItem writes no HTML");
    const canvasBefore = globalThis.OffscreenCanvas;
    let drawn = null;
    globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
    globalThis.OffscreenCanvas = class {
        constructor(width, height) { this.size = `${width}x${height}`; }
        getContext() { return { putImageData: image => { drawn = image; } }; }
        async convertToBlob({ type }) { return { type, size: this.size }; }
    };
    check(!platform.setClipboardImage(shot, 2, 1), "…and no image");
    equal(platform.clipboardText(), "copied", "…and what was there stays");

    const written = [];
    globalThis.ClipboardItem = class { constructor(formats) { this.formats = formats; } };
    navigator.clipboard.write = async items => { written.push(items[0].formats); };
    check(platform.setClipboardImage(shot, 2, 1), "an image is written");
    shot.fill(0);
    const png = await written[0]["image/png"];
    equal(`${png.type} ${png.size}`, "image/png 2x1", "…as a PNG of its size");
    equal([...drawn.data].join(), "1,2,3,4,5,6,7,8", "…of the pixels as they were at the call");
    equal(platform.clipboardImageWidth(), 2, "…and reads back");
    const back = new Uint8Array(8);
    check(platform.readClipboardImage(back) && back[7] === 8, "…its pixels too");
    check(!platform.hasClipboardText(), "…in place of the text");

    check(platform.setClipboardData(utf8("<b>x</b>"), "text/html"), "HTML is written");
    equal(await written[1]["text/html"].text(), "<b>x</b>", "…as it was given");
    equal(platform.clipboardData("text/html"), "<b>x</b>", "…and reads back");
    equal(platform.clipboardImageWidth(), 0, "…in place of the image");
    check(!platform.setClipboardData(utf8("x"), "application/x-thing"), "a format no browser is known to take is refused");
    check(!platform.setClipboardData(Uint8Array.of(0xff), "text/html"), "…and bytes that are not text");
    globalThis.ClipboardItem.supports = format => format.startsWith("web ");
    check(platform.setClipboardData(utf8("x"), "web application/x-thing"), "a browser that says what it takes is asked");
    check(!platform.setClipboardData(utf8("x"), "text/html"), "…and believed");
    navigator.clipboard.write = () => { throw new Error("no"); };
    check(!platform.setClipboardData(utf8("y"), "web application/x-thing"), "a write that throws is refused");
    equal(platform.clipboardData("web application/x-thing"), "x", "…and leaves what was there");
    check(platform.setClipboardText("copied"), "text goes on");
    globalThis.OffscreenCanvas = canvasBefore;
    delete globalThis.ClipboardItem;
    delete globalThis.ImageData;
}

delete navigator.clipboard;

platform.clearClipboard();
equal(platform.clipboardText(), "", "clearing forgets the paste");
check(!platform.hasClipboardText(), "…and says so");

// ── Leaving the page, for good or not ────────────────────────────────────────────────────────

platform.drainEvents(buffer);
fire(globalThis, "pagehide", { persisted: true });
equal(platform.drainEvents(buffer), 1, "the page goes into the back/forward cache");
equal(buffer[0], Kind.pageHidden, "…which is hidden, not over");
fire(globalThis, "pageshow", { persisted: true });
equal(platform.drainEvents(buffer), 1, "…and comes back");
equal(buffer[0], Kind.pageVisible, "…visible");
document.visibilityState = "hidden";
fire(globalThis, "pageshow", { persisted: true });
document.visibilityState = "visible";
fire(globalThis, "pageshow", { persisted: false });
equal(platform.drainEvents(buffer), 0, "nothing for one in a tab not looked at, nor for a page's first showing");
let asked = 0;
const leave = () => fire(globalThis, "beforeunload", { preventDefault() { asked++; } });
leave();
equal(asked, 0, "a tab is closed with no question");
platform.setAsksBeforeLeaving(true);
leave();
equal(asked, 1, "…which the browser asks where the program has something to lose");
platform.setAsksBeforeLeaving(false);
leave();
equal(asked, 1, "…and only then");

fire(globalThis, "pagehide", { persisted: false });
platform.drainEvents(buffer);
equal(buffer[0], Kind.pageUnloading, "a page that cannot come back is over");

// ── The modifiers held as the canvas gains the focus ─────────────────────────────────────────
//
// A focus event carries none, so the window's own listeners keep what the rest of the page heard.

equal(platform.modifiers(), 0, "no modifiers once the focus is lost");
platform.drainEvents(buffer);
fire(globalThis, "keydown", { code: "Tab", shiftKey: true, getModifierState: () => false });
equal(platform.modifiers(), Mod.leftShift, "a key pressed elsewhere in the page says what is held");
fire(canvasElement, "focus", {});
platform.drainEvents(buffer);
equal(buffer[0], Kind.windowFocusGained, "Shift+Tab into the canvas");
equal(buffer[3], Mod.leftShift, "…with the Shift still held");
equal(platform.modifiers(), Mod.leftShift, "…which the program can ask for");
fire(globalThis, "keyup", { code: "ShiftLeft", shiftKey: false, getModifierState: () => false });
equal(platform.modifiers(), 0, "…until it is let go");
fire(globalThis, "pointerdown", { ctrlKey: true, getModifierState: () => false });
equal(platform.modifiers(), Mod.leftControl, "a press elsewhere in the page says so too");
fire(globalThis, "blur", {});
equal(platform.modifiers(), 0, "the page losing the focus forgets them");
fire(canvasElement, "blur", {});
platform.drainEvents(buffer);

// ── Threads ──────────────────────────────────────────────────────────────────────────────────

equal(platform.isCrossOriginIsolated(), false, "a page whose browser says nothing is not isolated");
globalThis.crossOriginIsolated = true;
equal(platform.isCrossOriginIsolated(), true, "…and one that is says so");
delete globalThis.crossOriginIsolated;

// ── The screen, the battery, the frame loop ──────────────────────────────────────────────────

equal(platform.screenWidth(), 1920, "the screen's width");
equal(platform.screenAvailHeight(), 1040, "…and the work area, which is availHeight");
check(!platform.isHdr(), "…not HDR, where the media query does not match");
check(!platform.hasBattery(), "no battery said");
equal(platform.batteryLevel(), -1, "…so no level");
equal(platform.batteryDischargingTime(), -1, "…and no time left");

let frames = 0;
let scheduled = null;
globalThis.requestAnimationFrame = callback => { scheduled = callback; return 7; };
platform.startFrameLoop(() => frames++);

for (let frame = 1; frame <= 12; frame++) {
    scheduled(frame * 1000 / 120);
}

equal(frames, 12, "each animation frame calls the program's frame");
near(platform.refreshRate(), 120, "the rate is measured from the frames, here 120 Hz");
platform.stopFrameLoop();
near(platform.refreshRate(), 120, "the measure is kept after the loop stops");

platform.activateTextInput(handle);
platform.requestPointerLock(handle);
document.pointerLockElement = canvasElement;
const exitsBefore = document.pointerLockExits ?? 0;
equal(mediaListeners.size, 1, "the canvas watches its scale");
platform.destroyCanvas(handle);
check(!("data-platform-canvas" in canvasElement.attributes), "a destroyed canvas loses the attribute");
equal(platform.clientWidth(handle), 0, "…and is forgotten");
check(!platform.isTextInputActive(), "…and lets its text input go");
equal(document.pointerLockExits, exitsBefore + 1, "…and its pointer lock");
document.pointerLockElement = null;
platform.drainEvents(buffer);
check(!platform.activateTextInput(handle), "…and text input cannot open on it");
check(!("tabindex" in canvasElement.attributes), "…an adopted canvas has the tabindex it was given taken back");
equal(canvasElement.style.touchAction, "", "…and its touch-action");
equal(canvasElement.style.opacity, "", "…and its opacity");
equal(mediaListeners.size, 0, "…and the scale's media query no longer listened to");
check(!canvasElement.removed, "…and stays in the page, which owns it");
equal(canvasElement.style.width, "", "…and the CSS size setClientSize wrote is taken back");
equal(canvasElement.style.height, "", "…on both axes");

// ── An adopted canvas with no CSS size does not grow ─────────────────────────────────────────

const bare = platform.createCanvas("#bare");
equal(bareElement.style.width, "300px", "a canvas sized by its attributes is pinned to its layout width");
equal(bareElement.style.height, "150px", "…and height");
equal(platform.pixelWidth(bare), 600, "…and its backing store is that times the ratio");

for (let round = 0; round < 3; round++) {
    observe(bareElement);
}

equal(platform.clientWidth(bare), 300, "…and stays so when the observer sees the store it wrote");
equal(bareElement.width, 600, "…rather than doubling every round");
platform.destroyCanvas(bare);
equal(bareElement.style.width, "", "…and is unpinned when destroyed");
equal(bareElement.style.height, "", "…on both axes");

equal(bareElement.width, 300, "…and has the store it had, which it is laid out by");
equal(bareElement.height, 150, "…on both axes");

// One the page keeps out of its layout (display: none) has no box to find that out by, until it is shown.
const { getBoundingClientRect: laidOut } = bareElement;
bareElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
const unshown = platform.createCanvas("#bare");
observe(bareElement);
equal(`${bareElement.width}x${bareElement.height} ${bareElement.style.width}`, "300x150 ", "a canvas with no box keeps its attributes, and is not pinned");
equal(platform.pixelWidth(unshown), 300, "…which are its size meanwhile");
bareElement.getBoundingClientRect = laidOut;

for (let round = 0; round < 3; round++) {
    observe(bareElement);
}

equal(`${platform.clientWidth(unshown)} ${bareElement.width} ${bareElement.style.width}`, "300 600 300px", "…and shown, it is pinned and does not grow");
bareElement.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
observe(bareElement);
equal(`${platform.clientWidth(unshown)} ${bareElement.width}`, "300 600", "…and out of the layout again it has the size it had");
bareElement.getBoundingClientRect = laidOut;
platform.destroyCanvas(unshown);
equal(`${bareElement.width}x${bareElement.height} ${bareElement.style.width}`, "300x150 ", "…and is given back as it was");

// ── A canvas made is a canvas removed ────────────────────────────────────────────────────────

observesPixels = false;
const made = platform.createCanvas(null);
observesPixels = true;
equal(observers.at(-2).box, undefined, "a browser that counts no pixels is asked for the box it knows");
check(made > 0, "a canvas is made where no selector is given");
const madeElement = observers.at(-1).element;
check(madeElement.style.position === "fixed" && madeElement.style.inset === "0", "…over the viewport, in a page with no CSS of its own");
check(madeElement !== canvasElement && madeElement !== bareElement && !madeElement.removed, "…a new element");
platform.destroyCanvas(made);
check(madeElement.removed, "…and destroying it takes it out of the page");

const askedBefore = document.querySelector;
document.querySelector = () => { throw new DOMException("not a valid selector", "SyntaxError"); };
equal(platform.createCanvas(""), 0, "an empty selector is refused, and makes no canvas");
equal(platform.createCanvas("#2d"), 0, "a malformed one is refused, and throws nothing");
document.querySelector = askedBefore;
document.body = null;
equal(platform.createCanvas(null), 0, "a page with no body is refused");
document.body = body;

// ── Notifications: the permission, the question, and a press ─────────────────────────────────

equal(platform.notificationPermission(), -2, "a browser with no Notification says so");

const shown = [];
globalThis.Notification = class {
    static permission = "default";
    static answer = "granted";
    static requestPermission() {
        this.permission = this.answer;
        return this.answer === "default" ? Promise.reject(new Error("no gesture")) : Promise.resolve(this.answer);
    }

    constructor(title, options) {
        if (this.constructor.throws) {
            throw new TypeError("Illegal constructor");
        }

        this.title = title;
        this.options = options;
        shown.push(this);
    }

    close() { this.closed = true; }
};

const notificationRecords = () => {
    const taken = platform.drainEvents(buffer);
    return Array.from({ length: taken }, (_, index) => buffer.slice(index * RECORD, (index + 1) * RECORD))
        .filter(record => record[0] === Kind.notificationsAnswered || record[0] === Kind.notificationPressed);
};

notificationRecords();
equal(platform.notificationPermission(), 0, "before the user is asked, the page may ask");

for (const [answer, permission] of [["default", 0], ["denied", -1], ["granted", 1]]) {
    Notification.answer = answer;
    platform.requestNotificationPermission();
    await new Promise(resolve => setTimeout(resolve, 0));
    const answered = notificationRecords();
    equal(answered.length, 1, `${answer}: the answer is one record`);
    equal(answered[0][0], 204, "…of its own kind");
    equal(platform.notificationPermission(), permission, "…and the permission says what it was");
}

let focused = 0;
globalThis.focus = () => { focused++; };
check(platform.showNotification("7", "Built", "den/main"), "a notification is shown");
equal(shown[0].title, "Built", "…with its title");
equal(shown[0].options.body, "den/main", "…its body");
equal(shown[0].options.tag, "7", "…and its tag, which one after it replaces");
check(!shown[0].options.silent && !shown[0].options.requireInteraction && shown[0].options.icon === undefined, "…as any, with no picture");
shown[0].onclick();
const pressed = notificationRecords();
equal(pressed.length, 1, "a press is one record");
equal(pressed[0][0], 91, "…a NotificationPressed");
equal(platform.takeString(pressed[0][8]), "7", "…whose string is the tag");
equal(focused, 1, "…the tab is brought forward");
check(shown[0].closed, "…and the notification goes");

platform.showNotification("8", "Pushed", "");
platform.closeNotification("9");
check(!shown[1].closed, "closing one that is not there closes no other");
platform.closeNotification("8");
check(shown[1].closed, "one is closed by its tag");
platform.closeNotification("8");

platform.showNotification("8", "Synced", "", 0);
check(shown[2].options.silent && !shown[2].options.requireInteraction, "one of low urgency is silent");
platform.showNotification("8", "Ada", "", 2, new Uint8Array([1, 2, 3]));
check(shown[3].options.requireInteraction && !shown[3].options.silent, "a critical one stays");
equal((await (await fetch(shown[3].options.icon)).arrayBuffer()).byteLength, 3, "…with its picture, which the page holds");
shown[3].onclose();
equal(await fetch(shown[3].options.icon).then(() => "there", () => "gone"), "gone", "…until it is closed");

Notification.throws = true;
check(!platform.showNotification("8", "Built", ""), "a browser that lets only a service worker post is said to refuse");

// Through the page's service worker, which alone has buttons.
const posted = [];
const workerSaid = [];
const workerMessages = {};
const worker = {
    active: { postMessage: message => workerSaid.push(message.platformNotification) },
    showNotification: (title, options) => {
        posted.push({ title, ...options, close() { this.closed = true; } });
        return options.body === "refused" ? Promise.reject(new Error("no")) : Promise.resolve();
    },
    getNotifications: ({ tag }) => Promise.resolve(posted.filter(one => one.tag === tag))
};
const settled = () => new Promise(resolve => setTimeout(resolve, 0));
navigator.serviceWorker = { addEventListener: (kind, handler) => { workerMessages[kind] = handler; }, startMessages() {} };
globalThis.location ??= { href: "https://app.invalid/" };
check(!platform.hasNotificationActions(), "there are no buttons before the page gives its worker");
platform.useNotificationWorker(worker);
check(!platform.hasNotificationActions(), "…nor in a browser that shows none");
Notification.maxActions = 2;
check(platform.hasNotificationActions() && workerSaid.join() === "ready", "…and then there are, and the worker knows of the page");
check(platform.showNotification("8", "Built", "", 1, new Uint8Array([1])), "where the page may not post, its worker does");
await settled();
equal(posted[0].actions.length, 0, "…with no buttons, where none are asked for");
equal(await fetch(posted[0].icon).then(() => "there", () => "gone"), "gone", "…whose picture is let go of once it is shown");
Notification.throws = false;
const shownByPage = shown.length;
platform.showNotification("9", "Ada", "Coming?", 2, null, "3?\u001fReply\u001fMessage\u001e4!\u001fCall\u001f");
await settled();
equal(shown.length, shownByPage, "one with buttons is the worker's");
equal(JSON.stringify(posted[1].actions), JSON.stringify([{ action: "3?", title: "Reply", type: "text", placeholder: "Message" }, { action: "4!", title: "Call" }]), "…as the program listed them");
check(posted[1].requireInteraction && posted[1].tag === "9" && posted[1].data.platformNotification, "…with the rest of it");
const answers = [];
const ask = page => workerMessages.message({ data: { platformNotification: "whose", page }, ports: [{ postMessage: answer => answers.push(answer) }] });
ask(posted[1].data.page);
ask("another");
equal(answers.join(), "true,false", "the page knows its own notifications");
notificationRecords();
workerMessages.message({ data: { platformNotification: "pressed", text: "9\n3?\nYes" } });
workerMessages.message({ data: "the page's own" });
const replied = notificationRecords();
equal(replied.length, 1, "a press by way of the worker is one record");
equal(platform.takeString(replied[0][8]), "9\n3?\nYes", "…with the action and the reply");
platform.closeNotification("9");
await settled();
check(posted[1].closed && !posted[0].closed, "one of the worker's is closed by its tag");
const { warn } = console;
const warned = [];
console.warn = text => warned.push(text);
platform.showNotification("9", "Ada", "refused", 1, null, "4!\u001fCall\u001f");
await settled();
console.warn = warn;
equal(warned.length, 1, "one the worker could not show is said in the console");
worker.active = null;
check(!platform.hasNotificationActions(), "a worker that is not active has no buttons");
Notification.throws = true;

// ── The issues found by reading the script against a browser's rules ─────────────────────────
//
// Each on a canvas adopted anew, with what the ring said since the last look.

platform.drainEvents(buffer);
Object.assign(canvasElement.style, { cursor: "help", visibility: "", opacity: "0.9", width: "50%", height: "40%" });
canvasElement.width = 640;
canvasElement.height = 480;
const view = platform.createCanvas("#view");
const kindNames = new Map(Object.entries(Kind).map(([name, value]) => [value, name]));

/** What was queued since the last look, as objects. */
const queued = () => {
    const found = [];

    for (let count = platform.drainEvents(buffer); count > 0; count = platform.drainEvents(buffer)) {
        for (let index = 0; index < count; index++) {
            const [kind, window, , modifiers, x, y, dx, dy, value, code, device] = buffer.slice(index * RECORD, (index + 1) * RECORD);
            found.push({ kind: kindNames.get(kind), window, modifiers, x, y, dx, dy, value, code, device });
        }
    }

    return found;
};
const kinds = () => queued().map(record => record.kind).join(" ");

// The page put away or left: a hidden tab has no frames, so the program is called inside the event (#781).
const heard = [];
kinds();
platform.startFrameLoop(() => { heard.push(kinds()); });
document.visibilityState = "hidden";
fire(document, "visibilitychange", {});
fire(document, "freeze", {});
fire(globalThis, "pagehide", { persisted: true });
fire(globalThis, "pagehide", { persisted: false });
equal(heard.join("|"), "pageHidden|memoryPressure|pageHidden|pageUnloading", "a page hidden, frozen or left has the program hear of it at once");
document.visibilityState = "visible";
fire(document, "visibilitychange", {});
equal(heard.length, 4, "…and one shown again waits for the next frame, which comes");
equal(kinds(), "pageVisible", "…with that");
platform.stopFrameLoop();

/** Fires an event, and says whether its default was prevented. */
const prevents = (element, type, event) => {
    let stopped = false;
    fire(element, type, { preventDefault() { stopped = true; }, getModifierState: () => false, timeStamp: 1, ...event });
    return stopped;
};

// Only a change of visibility is an event, and what a window made shown says first.
platform.setVisible(view, true);
queued();
platform.setVisible(view, true);
equal(kinds(), "", "showing a canvas that is shown is no event");
platform.setVisible(view, false);
platform.setVisible(view, false);
equal(kinds(), "windowHidden", "hiding it is one, once");
platform.setVisible(view, true);
equal(kinds(), "windowShown", "and showing it again");

// FakeWebHostTests has these of the fake: a layout that is as it was, a hidden tab, a focus asked for.
observe(canvasElement);
equal(kinds(), "", "a size that is what it was is no event");
document.visibilityState = "hidden";
check(!platform.isVisible(view), "a canvas is not visible in a hidden tab");
document.visibilityState = "visible";
check(platform.isVisible(view), "…and is again in one looked at");
const quietFocus = canvasElement.focus;
canvasElement.focus = function () { quietFocus.call(this); fire(this, "focus", {}); };
platform.focus(view);
canvasElement.focus = quietFocus;
equal(kinds(), "windowFocusGained", "a focus asked for is queued, as the browser's event for it is");

// The focus is the page's as well as the canvas's.
platform.focus(view);
check(platform.isFocused(view), "the canvas has the focus");
document.focused = false;
fire(canvasElement, "blur", {});
equal(kinds(), "windowFocusLost", "the user goes to another program");
check(!platform.isFocused(view), "…and it has the focus no more, though it stays the active element");
document.focused = true;
check(platform.isFocused(view), "…until they come back");

// A press under a pointer lock, where setPointerCapture throws.
document.pointerLockElement = canvasElement;
fire(canvasElement, "pointerdown", { pointerType: "mouse", button: 0, buttons: 1, offsetX: 5, offsetY: 6, timeStamp: 1, pointerId: 1 });
fire(canvasElement, "pointerup", { pointerType: "mouse", button: 0, buttons: 0, offsetX: 5, offsetY: 6, timeStamp: 1, pointerId: 1 });
document.pointerLockElement = null;
equal(kinds(), "mouseButtonDown mouseButtonUp", "a click under a pointer lock is a press and a release");

// A button pressed elsewhere in the page and let go over the canvas.
fire(canvasElement, "pointermove", { pointerType: "mouse", button: -1, buttons: 1, offsetX: 5, offsetY: 6, timeStamp: 1, pointerId: 1 });
fire(canvasElement, "pointermove", { pointerType: "mouse", button: 2, buttons: 3, offsetX: 5, offsetY: 6, timeStamp: 1, pointerId: 1 });
fire(canvasElement, "pointermove", { pointerType: "mouse", button: 2, buttons: 1, offsetX: 5, offsetY: 6, timeStamp: 1, pointerId: 1 });
fire(canvasElement, "pointerup", { pointerType: "mouse", button: 0, buttons: 0, offsetX: 5, offsetY: 6, timeStamp: 1, pointerId: 1 });
equal(queued().filter(record => record.kind !== "mouseMoved").map(record => `${record.kind}:${record.code}`).join(" "),
    "mouseButtonDown:2 mouseButtonUp:2", "a button not pressed on the canvas is not let go there; one pressed there meanwhile is");

// A finger lifted presses nothing.
for (const [type, force] of [["touchstart", 0.3], ["touchmove", 0], ["touchend", 0], ["touchstart", 0], ["touchend", 0.2]]) {
    fire(canvasElement, type, { changedTouches: [{ identifier: 1, clientX: 1, clientY: 1, force }], timeStamp: 1 });
}
equal(queued().map(record => record.value).join(), "0.3,1,0,1,0.2",
    "a force of 0 is one not measured, but for a finger lifted, which has what the browser gives");

// The keys the browser is kept from, on the canvas.
for (const code of ["Tab", "F1", "F3", "Space", "Backspace", "ArrowUp", "PageUp", "PageDown", "Home", "End"]) {
    check(prevents(canvasElement, "keydown", { code }), `${code} is kept from the browser`);
    check(!prevents(canvasElement, "keydown", { code, altKey: true }), `…and Alt+${code} is not`);
    check(!prevents(canvasElement, "keydown", { code, ctrlKey: true }), `…nor Ctrl+${code}`);
}

// The mouse's other buttons are the program's: Back would leave the page.
for (const type of ["mousedown", "mouseup", "auxclick"]) {
    equal([0, 1, 2, 3, 4].filter(button => prevents(canvasElement, type, { button })).join(), "1,3,4", `${type} of the middle, back and forward buttons is not the browser's`);
}

document.activeElement = body;
prevents(canvasElement, "mousedown", { button: 3 });
equal(document.activeElement, canvasElement, "…and they focus the canvas, as the first does by itself");

// A chord the program handles is kept from the browser too, in the canvas and in the text field.
platform.ownChord(22, 1 << 2);
platform.ownChord(9, 1 << 3 | 1 << 1);
platform.activateTextInput(view);
const typingField = document.activeElement;

for (const [where, element] of [["the canvas", canvasElement], ["the text field", typingField]]) {
    check(prevents(element, "keydown", { code: "KeyS", ctrlKey: true }), `Ctrl+S, which the program handles, is not the browser's on ${where}`);
    check(prevents(element, "keydown", { code: "KeyF", ctrlKey: true, shiftKey: true }), "…nor one asked for by its right-hand modifiers");
    check(!prevents(element, "keydown", { code: "KeyS", ctrlKey: true, shiftKey: true }), "…with another modifier it is another chord");
    check(!prevents(element, "keydown", { code: "KeyP", ctrlKey: true }), "…and one not named is the browser's");
}

platform.deactivateTextInput();
platform.disownChords();
check(!prevents(canvasElement, "keydown", { code: "KeyS", ctrlKey: true }), "given back, it is the browser's again");
queued();
for (const code of ["F5", "F11", "F12", "KeyA"]) {
    check(!prevents(canvasElement, "keydown", { code }), `${code} is the browser's`);
}
check(prevents(canvasElement, "keydown", { code: "Numpad3", key: "PageDown" }), "the number pad's PageDown is one too");
for (const [code, key] of [["Slash", "/"], ["Digit7", "/"], ["NumpadDivide", "/"], ["Quote", "'"]]) {
    check(prevents(canvasElement, "keydown", { code, key }), `${key} typed with ${code} opens no quick find`);
    check(!prevents(canvasElement, "keydown", { code, key, ctrlKey: true }), `…and Ctrl+${key} is the browser's`);
}
check(!prevents(canvasElement, "keydown", { code: "Slash", key: "-" }), "a key in the slash's place that types another is not one");
queued();

// AltGr, which Windows says is Control and Alt.
const press = (element, event) => fire(element, "keydown", { timeStamp: 1, getModifierState: () => false, ...event });
press(canvasElement, { code: "KeyQ", key: "@", ctrlKey: true, altKey: true, getModifierState: altGraph });
let [typed] = queued();
equal(typed.modifiers, Mod.rightAlt, "a key typed with AltGr has the right Alt, and neither left Control nor left Alt");
equal(typed.value, 0x40, "…and its character");
press(canvasElement, { code: "KeyQ", key: "q", ctrlKey: true, altKey: true });
equal(queued()[0].modifiers, Mod.leftControl | Mod.leftAlt, "Ctrl+Alt is what it was");
check(!platform.isApple(), "a browser that names no Mac is on none");
navigator.platform = "MacIntel";
check(platform.isApple(), "…and one that does is");
press(canvasElement, { code: "KeyQ", key: "œ", altKey: true, getModifierState: altGraph });
equal(queued()[0].modifiers, Mod.leftAlt, "a Mac's Option is Alt, whatever Firefox calls it");
delete navigator.platform;

// ── The text field ───────────────────────────────────────────────────────────────────────────

platform.activateTextInput(view);
const editor = document.activeElement;
platform.setCandidateArea(view, 10, 20, 200, 24);
equal(editor.style.pointerEvents, "none", "a press over the text field is the canvas's");
check(prevents(canvasElement, "wheel", { deltaMode: 0, deltaX: 0, deltaY: 10, offsetX: 1, offsetY: 1 }), "the wheel is kept from the page while the canvas's text field has the focus");
queued();

for (const code of ["Tab", "F3"]) {
    check(prevents(editor, "keydown", { code, key: code }), `${code} is kept from the browser in the text field too`);
}
for (const code of ["Space", "Backspace", "ArrowLeft", "Home", "F5"]) {
    check(!prevents(editor, "keydown", { code, key: code }), `…and ${code} is left to it`);
}
check(!prevents(editor, "keydown", { code: "Slash", key: "/" }), "…and so is a slash");
queued();

// A paste: the key, and the clipboard, and no text.
const insert = (value, event = {}) => { editor.value = value; fire(editor, "input", { data: value, ...event }); };
press(editor, { code: "KeyV", key: "v", ctrlKey: true });
const paste = { clipboardData: { types: ["text/plain"], getData: () => "pasted", items: [] } };
check(prevents(document, "paste", { ...paste, target: editor }), "the browser is kept from pasting into the field");
insert("pasted", { inputType: "insertFromPaste" });
let records = queued();
equal(records.map(record => record.kind).join(" "), "keyDown clipboardChanged", "a paste is its key and that the clipboard is another, and no text");
equal(platform.clipboardText(), "pasted", "…and the clipboard's content");
equal(platform.clipboardData("text/plain"), "pasted", "…which has its format");
equal(editor.value, "", "…and leaves nothing in the field");
check(!prevents(document, "paste", { ...paste, target: body }), "a paste into the page's own is the page's");
queued();
insert("typed", { inputType: "insertText" });
records = queued();
equal(records.map(record => platform.takeString(record.value)).join(), "typed", "text typed is text");

// The keys an input method takes.
fire(editor, "compositionstart", {});
press(editor, { code: "Enter", key: "Enter", isComposing: true });
press(editor, { code: "Backspace", key: "Process", keyCode: 229 });
fire(editor, "keyup", { code: "Backspace", key: "Backspace", isComposing: true, timeStamp: 1 });
equal(kinds(), "", "a key the input method uses is not the program's, nor its release");
fire(editor, "compositionupdate", { data: "😀" });
[typed] = queued();
equal(typed.code, 1, "the caret is counted in characters");
equal(platform.takeString(typed.value), "😀", "…of the text composed");
fire(editor, "compositionend", { data: "😀" });
fire(editor, "keyup", { code: "Enter", key: "Enter", timeStamp: 1 });
equal(kinds(), "textEditing textInput", "the word is committed, and the Enter that did it is not a key let go");
press(editor, { code: "Enter", key: "Enter" });
fire(editor, "keyup", { code: "Enter", key: "Enter", timeStamp: 1 });
equal(kinds(), "keyDown keyUp", "the next Enter is the program's");

// An on-screen keyboard, which names what a key does and not where it is, or nothing at all.
for (const [key, code] of [["Enter", 40], ["Backspace", 42]]) {
    for (const nameless of ["", "Unidentified"]) {
        press(editor, { code: nameless, key });
        const inputType = key === "Enter" ? "insertLineBreak" : "deleteContentBackward";
        fire(editor, "beforeinput", { inputType, timeStamp: 1 });
        fire(editor, "keyup", { code: nameless, key, timeStamp: 1 });
        equal(queued().map(record => `${record.kind}:${record.code}`).join(" "), `keyDown:${code} keyUp:${code}`, `${key} with a code of "${nameless}" arrives once`);
        press(editor, { code: "", key: "Unidentified", keyCode: 229 });
        fire(editor, "beforeinput", { inputType, timeStamp: 1 });
        fire(editor, "keyup", { code: "", key: "Unidentified", keyCode: 229, timeStamp: 1 });
        equal(queued().map(record => `${record.kind}:${record.code}`).join(" "), `keyDown:${code} keyUp:${code}`, `…and so where only beforeinput says it is ${key}`);
    }
}
press(editor, { code: "", key: "Unidentified", keyCode: 229 });
fire(editor, "beforeinput", { inputType: "insertText", data: "a", timeStamp: 1 });
insert("a", { inputType: "insertText" });
equal(kinds(), "textInput", "a letter of such a keyboard is its text");

// Turning text input off abandons what is composed: the browser ends it as the focus moves.
const { focus } = canvasElement;
const endsComposition = function () {
    editor.value = "かな";
    fire(editor, "input", { data: "かな", inputType: "insertCompositionText" });
    fire(editor, "compositionend", { data: "かな" });
    focus.call(this);
};
fire(editor, "compositionstart", {});
fire(editor, "compositionupdate", { data: "かな" });
queued();
canvasElement.focus = endsComposition;
platform.deactivateTextInput();
canvasElement.focus = focus;
records = queued();
equal(records.map(record => record.kind).join(" "), "textEditing", "deactivating says nothing is composed any more, and no text comes of it");
equal(platform.takeString(records[0].value), "", "…the composition being empty");
equal(editor.value, "", "…and the field too");

// The keyboard's area is from the canvas's top left.
const { getBoundingClientRect } = canvasElement;
canvasElement.getBoundingClientRect = () => ({ left: 30, top: 100, width: 800, height: 600 });
platform.activateTextInput(view);
globalThis.visualViewport = { height: 200, offsetTop: 0 };
check(platform.onScreenKeyboardArea(area), "a keyboard over a canvas inside the page");
equal(area.join(), "-30,100,800,400", "…is measured from the canvas");
navigator.virtualKeyboard = { overlaysContent: true, boundingRect: { x: 0, y: 350, width: 800, height: 250 } };
platform.onScreenKeyboardArea(area);
equal(area.join(), "-30,250,800,250", "…by the browser's own measure too");
delete navigator.virtualKeyboard;
delete globalThis.visualViewport;
canvasElement.getBoundingClientRect = getBoundingClientRect;
platform.deactivateTextInput();
queued();

// ── A pointer lock and a full screen granted late ────────────────────────────────────────────

const lockExits = () => document.pointerLockExits ?? 0;
platform.requestPointerLock(view);
platform.exitPointerLock();
let exits = lockExits();
document.pointerLockElement = canvasElement;
fire(document, "pointerlockchange", {});
equal(lockExits(), exits + 1, "a lock granted after the pointer was let go is let go too");
platform.requestPointerLock(view);
exits = lockExits();
fire(document, "pointerlockchange", {});
equal(lockExits(), exits, "…and one still wanted is kept");
platform.exitPointerLock();
equal(lockExits(), exits + 1, "…until it is let go");

// Refused to the program's, and another element of the page has it (#1612).
platform.requestPointerLock(view);
document.pointerLockElement = body;
fire(document, "pointerlockchange", {});
exits = lockExits();
platform.exitPointerLock();
{
    platform.requestPointerLock(view);
    const beside = platform.createCanvas(null);
    platform.requestPointerLock(beside);
    platform.destroyCanvas(beside);
}
equal(lockExits(), exits, "a lock of the page's own stays");
document.pointerLockElement = null;
fire(document, "pointerlockchange", {});
queued();

let grantFullscreen;
canvasElement.requestFullscreen = () => new Promise(resolve => { grantFullscreen = resolve; });
document.exitFullscreen = () => { document.fullscreenElement = null; return Promise.resolve(); };
platform.requestFullscreen(view);
platform.exitFullscreen();
document.fullscreenElement = canvasElement;
grantFullscreen();
await turn();
equal(document.fullscreenElement, null, "so is a full screen granted after it was left");
document.fullscreenElement = body;
platform.exitFullscreen();
equal(document.fullscreenElement, body, "an element of the page's own stays in full screen");
queued();
fire(document, "fullscreenchange", {});
equal(queued().length, 0, "…and says nothing of the canvas");
document.fullscreenElement = canvasElement;
fire(document, "fullscreenchange", {});
fire(document, "fullscreenchange", {});
equal(queued().map(record => record.kind).join(" "), "windowModeChanged", "a canvas that fills the screen says so once");
document.fullscreenElement = null;
fire(document, "fullscreenchange", {});
equal(queued().map(record => record.kind).join(" "), "windowModeChanged", "…and once more as the user leaves it");

// ── Gamepads: forbidden, gone, and swapped ───────────────────────────────────────────────────

const { getGamepads } = navigator;
const pad = id => ({ index: 0, id, mapping: "standard", axes: [], buttons: [], vibrationActuator: null });
const numbers = list => {
    navigator.getGamepads = () => list;
    return Array.from({ length: platform.pollGamepads(pads) }, (_, slot) => pads[slot * GamepadRecord + 1]).join();
};
const first = Number(numbers([pad("Xbox")]));
check(first > 0, "a pad has a number");
equal(numbers([pad("Xbox")]), `${first}`, "…which it keeps");
equal(numbers([pad("DualSense")]), `${first + 1}`, "…and one in its place has another");
equal(numbers([]), "", "a list that got shorter has no record of the pad that is gone");
equal(numbers([null, pad("DualSense")]), `0,${first + 2}`, "a number is not given again");
fire(globalThis, "gamepaddisconnected", { gamepad: { index: 1 } });
equal(numbers([null, pad("DualSense")]), `0,${first + 3}`, "a pad of the same model put in between two polls is another");

navigator.getGamepads = () => { throw new DOMException("policy", "SecurityError"); };
equal(platform.pollGamepads(pads), 0, "a page that may not use gamepads has none");
equal(platform.gamepadName(0), "", "…of no name");
check(!platform.hasRumble(0) && !platform.rumble(0, 1, 1, 1), "…nor rumble");
platform.stopRumble(0);
navigator.getGamepads = getGamepads;

// ── The page: hidden from the start, short of memory, and its screen ─────────────────────────

queued();
fire(document, "freeze", {});
records = queued();
equal(records.map(record => `${record.kind}:${record.value}`).join(" "), "memoryPressure:2", "a freeze, which is fired at the document, is a memory warning");
fire(document, "resume", {});
equal(queued().map(record => `${record.kind}:${record.value}`).join(" "), "memoryPressure:0", "…that is over once the page runs again");
check(!platform.isPageHidden(), "a page in front is not hidden");
document.visibilityState = "hidden";
check(platform.isPageHidden(), "…and one opened in the background is, before anything changed");
document.visibilityState = "visible";

equal(platform.screenAvailLeft(), 0, "a browser that does not say where the work area is, says 0");
Object.assign(screen, { availLeft: 1990, availTop: 25, left: 1920 });
equal(platform.screenAvailLeft(), 70, "the work area is where it is on its screen");
equal(platform.screenAvailTop(), 25, "…below a menu bar");

// ── The display kept awake ───────────────────────────────────────────────────────────────────

platform.setDisplayAwake(true);
check(!platform.isDisplayAwake(), "a browser with no wake lock keeps nothing awake");
platform.setDisplayAwake(false);

const locks = [];
let grantsLock = true;
navigator.wakeLock = {
    request: () => {
        if (!grantsLock) return Promise.reject(new Error("low battery"));
        const lock = { released: false, release() { this.released = true; return Promise.resolve(); } };
        locks.push(lock);
        return Promise.resolve(lock);
    }
};
platform.setDisplayAwake(true);
platform.setDisplayAwake(true);
check(!platform.isDisplayAwake(), "it is not awake before the browser has agreed");
await turn();
check(platform.isDisplayAwake() && locks.length === 1, "one lock is asked for, and held");
document.visibilityState = "hidden";
locks[0].released = true;
fire(document, "visibilitychange", {});
await turn();
check(!platform.isDisplayAwake() && locks.length === 1, "a hidden page has none");
document.visibilityState = "visible";
fire(document, "visibilitychange", {});
await turn();
check(platform.isDisplayAwake() && locks.length === 2, "one that is seen again asks again");
platform.setDisplayAwake(false);
check(!platform.isDisplayAwake() && locks[1].released, "it is let go of");
platform.setDisplayAwake(true);
platform.setDisplayAwake(false);
await turn();
check(locks[2].released && !platform.isDisplayAwake(), "one granted too late is given back");
grantsLock = false;
platform.setDisplayAwake(true);
await turn();
check(!platform.isDisplayAwake(), "a refusal is no lock");
platform.setDisplayAwake(false);
platform.drainEvents(buffer);

// ── A frame that threw is the last ───────────────────────────────────────────────────────────

let throwing = 0;
const waitingFrames = new Map();
let nextFrame = 1;
globalThis.requestAnimationFrame = callback => { waitingFrames.set(nextFrame, callback); return nextFrame++; };
globalThis.cancelAnimationFrame = handle => waitingFrames.delete(handle);
platform.startFrameLoop(() => { throwing++; throw new Error("trap"); });

for (let frame = 0; frame < 3; frame++) {
    const [due] = waitingFrames;

    if (due) {
        waitingFrames.delete(due[0]);
        let error = null;
        try { due[1](frame * 16); } catch (caught) { error = caught; }
        equal(error?.message, "trap", "the error is the console's to say");
    }
}
equal(throwing, 1, "a program that stopped is called no more");
platform.startFrameLoop(() => throwing++);
equal(waitingFrames.size, 1, "…and a loop may be started again");
platform.stopFrameLoop();

// ── A full ring keeps nothing of what it refuses ─────────────────────────────────────────────

const strings = [];
const dropOne = name => fire(canvasElement, "drop", {
    dataTransfer: { files: [{ name }], getData: () => "" }, offsetX: 1, offsetY: 2, timeStamp: 1
});
platform.setAcceptsDrops(view, true);
dropOne("before");
strings.push(queued().find(record => record.kind === "dropFile").value);
platform.clearDroppedFiles(1);
while (platform.droppedEvents() === 0) {
    fire(canvasElement, "keydown", { code: "KeyA", timeStamp: 1 });
}
dropOne("refused");
equal(platform.droppedFileCount(), 0, "a file whose event was refused is not held");
check(queued().every(record => record.kind === "keyDown"), "…and no event names it");
dropOne("after");
strings.push(queued().find(record => record.kind === "dropFile").value);
equal(platform.droppedFileCount(), 1, "the next one is");
equal(strings[1], strings[0] + 1, "and no string was held for the one refused");
platform.takeString(strings[1]);
platform.clearDroppedFiles(1);

// Moves alone fill it, and nothing that has to be heard is lost to them.
{
    const lost = platform.droppedEvents();
    queued();
    fire(canvasElement, "keydown", { code: "KeyW", timeStamp: 1 });
    for (let i = 1; i <= 9000; i++) {
        fire(canvasElement, "pointermove", { pointerType: "mouse", offsetX: i, offsetY: 0, clientX: i, clientY: 0, button: -1, buttons: 0, timeStamp: i });
    }
    fire(canvasElement, "keyup", { code: "KeyW", timeStamp: 9001 });
    fire(canvasElement, "pointermove", { pointerType: "mouse", offsetX: 7, offsetY: 0, clientX: 7, clientY: 0, button: -1, buttons: 0, timeStamp: 9002 });
    document.visibilityState = "hidden";
    fire(document, "visibilitychange", {});
    document.visibilityState = "visible";
    fire(document, "visibilitychange", {});
    const all = queued();
    const moves = all.filter(record => record.kind === "mouseMoved");
    equal(all.filter(record => record.kind !== "mouseMoved").map(record => record.kind).join(" "), "keyDown keyUp pageHidden pageVisible", "a ring full of moves takes a release and the page's own events");
    equal(all.indexOf(moves[moves.length - 2]), 8191, "…and is no longer for the moves");
    equal(moves[moves.length - 2].x, 9000, "the last move is where the pointer went");
    equal(moves.slice(1, -1).reduce((sum, move) => sum + move.dx, 0), 8999, "…with the way of all folded into it");
    equal(moves[moves.length - 1].x, 7, "a move after a release is one of its own");
    equal(platform.droppedEvents(), lost, "nothing was refused");
}

// ── All that the window changed on the page's canvas is put back ─────────────────────────────

platform.setVisible(view, false);
platform.setCursor(view, "none");
platform.setOpacity(view, 0.5);
platform.setClientSize(view, 320, 200);
platform.requestFullscreen(view);
document.fullscreenElement = canvasElement;
platform.destroyCanvas(view);
equal(canvasElement.style.visibility, "", "the canvas is seen again");
equal(canvasElement.style.cursor, "help", "…with the page's cursor");
equal(canvasElement.style.opacity, "0.9", "…its opacity");
equal(`${canvasElement.style.width} ${canvasElement.style.height}`, "50% 40%", "…its CSS size");
equal(`${canvasElement.width} ${canvasElement.height}`, "640 480", "…and its own width and height");
equal(document.fullscreenElement, null, "…and not in full screen");
canvasElement.style.visibility = "hidden";
const shownAgain = platform.createCanvas("#view");
equal(canvasElement.style.visibility, "", "a window on a canvas the page had hidden is shown, as it says");
platform.destroyCanvas(shownAgain);
equal(canvasElement.style.visibility, "hidden", "…and hidden again after it");
canvasElement.style.visibility = "";

// ── A closed window leaves the page its title (#2036) ───────────────────────────────────────

for (const selector of ["#view", null]) {
    document.title = "The page's own";
    const named = platform.createCanvas(selector);
    platform.setTitle("Window");
    platform.setTitle("Level 2");
    equal(document.title, "Level 2", "the title is the window's while it is open");
    platform.destroyCanvas(named);
    equal(document.title, "The page's own", "…and the page's after it");
    const again = platform.createCanvas(selector);
    platform.setTitle("Window");
    document.title = "Another page of the site";
    platform.destroyCanvas(again);
    equal(document.title, "Another page of the site", "…unless the page took another since");
}

// ── What a canvas that is hidden does with the focus (#1633) ─────────────────────────────────

{
    const hiding = platform.createCanvas("#view");
    platform.focus(hiding);
    platform.setVisible(hiding, false);
    equal(document.activeElement, null, "a canvas that is hidden gives up the focus");
    platform.destroyCanvas(hiding);
}

// ── Drops taken back during a drag (#2043) ───────────────────────────────────────────────────

{
    const taking = platform.createCanvas("#view");
    const over = x => fire(canvasElement, "dragover", { offsetX: x, offsetY: 2, dataTransfer: {} });
    platform.setAcceptsDrops(taking, true);
    kinds();
    over(1);
    platform.setAcceptsDrops(taking, false);
    fire(canvasElement, "drop", { offsetX: 1, offsetY: 2, dataTransfer: { files: [], getData: () => "" } });
    equal(kinds(), "dropBegin dropCanceled", "a drag ends as its drops are taken no more");
    platform.setAcceptsDrops(taking, true);
    over(3);
    fire(canvasElement, "dragleave", {});
    equal(kinds(), "dropBegin dropCanceled", "…and the next one begins");
    platform.setAcceptsDrops(taking, false);
    equal(kinds(), "", "…and with none under way there is none to end");
    platform.destroyCanvas(taking);
    kinds();
}

// ── What a pump costs the browser (#2030, #2031) ─────────────────────────────────────────────

{
    const pumped = platform.createCanvas("#view");
    const pump = () => [platform.colorScheme(), platform.accessibility(), platform.pointers(), platform.isHdr(), platform.hasOnScreenKeyboard(), platform.onScreenKeyboardArea(new Float64Array(4))];
    pump();
    const made = queriesMade;
    const box = canvasElement.getBoundingClientRect;
    let measured = 0;
    canvasElement.getBoundingClientRect = () => { measured++; return box(); };
    globalThis.visualViewport = { height: 600, offsetTop: 0 };
    mediaMatches.add("(prefers-color-scheme: dark)");
    equal(pump()[0], 2, "a setting that changed is seen");
    mediaMatches.delete("(prefers-color-scheme: dark)");
    equal(pump()[0], 0, "…and once more");
    equal(queriesMade, made, "a second pump makes no query");
    equal(measured, 0, "…nor is the canvas measured with no text input open");
    delete globalThis.visualViewport;
    canvasElement.getBoundingClientRect = box;
    platform.destroyCanvas(pumped);
    kinds();
}

// ── What FakeWebHost answers, by the same questions (#2034) ─────────────────────────────────

{
    const asked = platform.createCanvas("#view");
    document.activeElement = null;
    platform.setAcceptsDrops(asked, true);
    kinds();
    platform.activateTextInput(asked);
    fire(document.activeElement, "focus", { relatedTarget: null });
    equal(kinds(), "windowFocusGained", "a text field brings its window the focus");
    fire(canvasElement, "drop", { offsetX: 1, offsetY: 2, dataTransfer: { files: [], getData: () => "" } });
    equal(kinds(), "dropBegin dropCanceled", "a drop of nothing is a drag that was canceled");
    fire(canvasElement, "touchend", { changedTouches: [{ identifier: 1, clientX: 1, clientY: 1, force: 0 }] });
    equal(queued().map(record => record.value).join(), "0", "a lifted finger presses nothing");
    check(!platform.rumble(0, 1, 1, 1) && !platform.rumble(9, 1, 1, 1), "a port with no pad does not rumble");
    const ratio = globalThis.devicePixelRatio;
    globalThis.devicePixelRatio = 3;
    [...mediaListeners].forEach(listener => listener());
    equal(kinds().split(" ").filter(kind => kind.startsWith("window")).join(" "), "windowResized windowDpiChanged", "another scale is another size in pixels, and is said");
    globalThis.devicePixelRatio = ratio;
    [...mediaListeners].forEach(listener => listener());
    platform.deactivateTextInput();
    platform.destroyCanvas(asked);
    kinds();
}

// ── The displays change when the screen does ─────────────────────────────────────────────────

kinds();
fire(globalThis, "resize", {});
equal(kinds(), "", "a resize of the window changes no display");
globalThis.screen = { ...globalThis.screen, width: 2560, height: 1440, availWidth: 2560, availHeight: 1440 };
equal(kinds(), "displaysChanged", "a page moved to another screen says so, though nothing was resized");
equal(kinds(), "", "…once");
globalThis.devicePixelRatio = 1.5;
fire(globalThis, "resize", {});
equal(kinds(), "displaysChanged", "another scale is another display");

// ── What a phone covers of a canvas ──────────────────────────────────────────────────────────

{
    const under = platform.createCanvas("#view");
    const box = canvasElement.getBoundingClientRect;
    const [width, height] = [globalThis.innerWidth, globalThis.innerHeight];
    [globalThis.innerWidth, globalThis.innerHeight] = [900, 600];
    // 20 from the left and at the top, 80 from the right and 100 from the bottom.
    canvasElement.getBoundingClientRect = () => ({ left: 20, top: 0, width: 800, height: 500 });
    kinds();
    equal(platform.safeInset(under, 0), 0, "nothing is covered");
    covered = [44, 10, 90, 21];
    fire(globalThis, "resize", {});
    equal(kinds(), "windowSafeAreaChanged", "a phone that is turned covers other edges");
    fire(globalThis, "resize", {});
    equal(kinds(), "", "…and says so once");
    equal([0, 1, 2, 3].map(side => platform.safeInset(under, side)).join(" "), "24 10 10 0", "a canvas away from an edge has less of it");
    equal(platform.safeInset(99, 0), 0, "a canvas that is gone has nothing covered");
    covered = [0, 0, 0, 0];
    fire(globalThis, "resize", {});
    kinds();
    canvasElement.getBoundingClientRect = box;
    [globalThis.innerWidth, globalThis.innerHeight] = [width, height];
    platform.destroyCanvas(under);
}

// ── A second platform on the page has none of the first one's events ─────────────────────────

let decode;
const decodesAtOnce = globalThis.createImageBitmap;
globalThis.createImageBitmap = () => new Promise(resolve => { decode = resolve; });
fire(document, "paste", {
    target: canvasElement,
    clipboardData: { types: ["text/plain", "Files"], getData: () => "first's", items: [{ type: "image/png", getAsFile: () => ({}) }] }
});
Notification.throws = false;
platform.showNotification("9", "Built", "");
const left = shown.at(-1);
Notification.answer = "granted";
platform.requestNotificationPermission();
const last = platform.createCanvas("#view");
platform.activateTextInput(last);
const lastField = document.activeElement;
check(parseFloat(lastField.style.fontSize) >= 16, "the text field's font is one an iPhone does not zoom in on");
press(canvasElement, { code: "KeyA" });
dropOne("left.txt");
platform.destroyCanvas(last);
fire(globalThis, "pagehide", { persisted: true });
platform.setAsksBeforeLeaving(true);
platform.ownChord(22, 1 << 2);
grantsLock = true;
platform.setDisplayAwake(true);
await turn();
check(platform.isDisplayAwake(), "the display is kept awake to the end");
platform.shutDown();
let isImageClosed = false;
decode({ width: 1, height: 1, close() { isImageClosed = true; } });
await turn();
globalThis.createImageBitmap = decodesAtOnce;
left.onclick?.();
fire(document, "visibilitychange", {});
fire(globalThis, "resize", {});
fire(globalThis, "keydown", { code: "KeyA", shiftKey: true });
equal(kinds(), "", "what the first queued is gone, and the page is listened to no more");
equal(platform.droppedFileCount(), 0, "…nor is a file held");
equal(platform.modifiers(), 0, "…nor a modifier");
asked = 0;
leave();
equal(asked, 0, "…nor is a tab closed with a question");
check(!platform.isDisplayAwake(), "…nor the display kept awake");
check(!platform.hasClipboardText() && platform.clipboardText() === "", "…nor what was pasted");
check(isImageClosed && platform.clipboardImageWidth() === 0, "…nor an image that was still being decoded");
check(lastField.removed, "…and the text field is out of the page");
platform.initialize();
platform.initialize();
fire(document, "visibilitychange", {});
equal(kinds(), "pageVisible", "a second platform hears the page, once");

// ── A page whose script starts the program before there is a body (#2029) ────────────────────

{
    platform.shutDown();
    const { body } = document;
    document.body = null;
    platform.initialize();
    equal(platform.createCanvas(null), 0, "with no body there is nowhere for a canvas");
    document.body = body;
    covered = [44, 0, 0, 0];
    globalThis.innerHeight = 600;
    const made = platform.createCanvas(null);
    check(made > 0, "…and once there is one there is");
    kinds();
    covered = [0, 0, 0, 0];
    fire(globalThis, "resize", {});
    equal(kinds(), "windowSafeAreaChanged", "…whose edges are watched from then on");
    platform.destroyCanvas(made);
    kinds();
}

// ── A border, padding and a transform (#883) ─────────────────────────────────────────────────

// Laid out at 300 by 200 with 5 of padding and a border of 10, and shown at half that by a transform.
const framed = makeElement("canvas");
framed.computed = {
    width: "300px", height: "200px", boxSizing: "content-box",
    paddingLeft: "5px", paddingTop: "5px", paddingRight: "5px", paddingBottom: "5px",
    borderLeftWidth: "10px", borderTopWidth: "10px", borderRightWidth: "10px", borderBottomWidth: "10px"
};
framed.getBoundingClientRect = () => ({ left: 100, top: 40, width: 165, height: 115 });
const inner = document.querySelector;
document.querySelector = selector => (selector === "#framed" ? framed : inner(selector));
const boxed = platform.createCanvas("#framed");
document.querySelector = inner;
platform.drainEvents(buffer);
equal(`${platform.clientWidth(boxed)}x${platform.clientHeight(boxed)}`, "300x200", "a canvas's size is its content's, as laid out");
fire(framed, "pointermove", { pointerType: "mouse", pointerId: 1, button: -1, buttons: 0, offsetX: 5 + 100, offsetY: 5 + 50, timeStamp: 1 });
fire(framed, "touchstart", { changedTouches: [{ identifier: 1, clientX: 100 + (15 + 100) / 2, clientY: 40 + (15 + 50) / 2, force: 1 }], timeStamp: 1 });
taken = platform.drainEvents(buffer);
const touched = [...Array(taken).keys()].find(index => buffer[index * RECORD] === Kind.touchDown);
near(buffer[4], 100, "the mouse counts from the content's corner");
near(buffer[5], 50, "…down too");
near(buffer[touched * RECORD + 4], 100, "a finger at that place says the same");
near(buffer[touched * RECORD + 5], 50, "…down too");

// Its padding alone is another (#1611).
framed.computed.paddingLeft = framed.computed.paddingTop = "40px";
observe(framed);
fire(framed, "pointermove", { pointerType: "mouse", pointerId: 1, button: -1, buttons: 0, offsetX: 40 + 7, offsetY: 40 + 8, timeStamp: 1 });
equal(queued().filter(record => record.kind === "mouseMoved").map(record => `${record.x},${record.y}`).join(), "7,8", "a padding that changed is counted with");
framed.computed.paddingLeft = framed.computed.paddingTop = "5px";
observe(framed);
platform.activateTextInput(boxed);
platform.setCandidateArea(boxed, 100, 50, 10, 20);
const under = document.activeElement.style;
equal(`${under.left} ${under.top} ${under.width} ${under.height}`, "157.5px 72.5px 5px 10px", "the caret's field is where the caret is shown");
platform.deactivateTextInput();
platform.setClientSize(boxed, 320, 240);
equal(framed.style.width, "320px", "a size asked for is the content's");
framed.computed.boxSizing = "border-box";
framed.computed.width = "330px";
platform.setClientSize(boxed, 320, 240);
equal(`${framed.style.width} ${framed.style.height}`, "350px 270px", "…with the border and padding on it where CSS counts them");
platform.destroyCanvas(boxed);
platform.drainEvents(buffer);

// ── Moves folded on a transformed canvas (#1492) ─────────────────────────────────────────────

{
    // Laid out at 300 by 200, and shown at half that.
    const scaled = makeElement("canvas");
    scaled.computed = { width: "300px", height: "200px", boxSizing: "content-box" };
    scaled.getBoundingClientRect = () => ({ left: 0, top: 0, width: 150, height: 100 });
    document.querySelector = selector => (selector === "#scaled" ? scaled : inner(selector));
    const drawn = platform.createCanvas("#scaled");
    document.querySelector = inner;
    queued();
    const at = clientX => ({ clientX, clientY: clientX / 2, pressure: 0, timeStamp: 1 });
    fire(scaled, "pointermove", {
        pointerType: "mouse", pointerId: 1, button: -1, buttons: 0, offsetX: 60, offsetY: 30, ...at(30),
        getCoalescedEvents: () => [at(10), at(20), at(30)]
    });
    const moves = queued();
    equal(moves.map(move => `${move.x},${move.y}`).join(" "), "20,10 40,20 60,30", "each folded move is where it was");
    equal(moves.map(move => move.dx).join(), "0,20,20", "…and as far from the one before");
    platform.destroyCanvas(drawn);
    queued();
}

{
    const place = platform.createCanvas("#view");
    queued();

    // ── The time a thing happened, and not when it was handled (#1494) ───────────────────────

    const times = () => {
        const found = [];
        const count = platform.drainEvents(buffer);

        for (let index = 0; index < count; index++) {
            found.push(`${kindNames.get(buffer[index * RECORD])}@${buffer[index * RECORD + 2]}`);
        }

        return found.join(" ");
    };
    platform.setCandidateArea(place, 100, 200, 3, 20);
    platform.activateTextInput(place);
    const field = document.activeElement;
    equal(`${field.style.left} ${field.style.top}`, "100px 200px", "an area told before the text input was ever on is the field's place (#1490)");
    times();
    fire(field, "keydown", { code: "KeyA", key: "a", timeStamp: 10 });
    field.value = "a";
    fire(field, "input", { inputType: "insertText", timeStamp: 11 });
    fire(field, "keyup", { code: "KeyA", key: "a", timeStamp: 12 });
    fire(field, "compositionstart", { timeStamp: 13 });
    fire(field, "compositionupdate", { data: "b", timeStamp: 14 });
    fire(field, "compositionend", { data: "b", timeStamp: 15 });
    fire(field, "blur", { relatedTarget: null, timeStamp: 16 });
    fire(field, "focus", { relatedTarget: null, timeStamp: 17 });
    equal(times(), "keyDown@10 textInput@11 keyUp@12 textEditing@14 textEditing@15 textInput@15 windowFocusLost@16 windowFocusGained@17", "a field's events are of the time they happened");
    platform.deactivateTextInput();
    fire(canvasElement, "blur", { relatedTarget: null, timeStamp: 20 });
    fire(canvasElement, "focus", { relatedTarget: null, timeStamp: 21 });
    fire(document, "visibilitychange", { timeStamp: 22 });
    fire(globalThis, "pagehide", { persisted: true, timeStamp: 23 });
    fire(globalThis, "pageshow", { persisted: true, timeStamp: 24 });
    fire(document, "freeze", { timeStamp: 25 });
    fire(document, "resume", { timeStamp: 26 });
    equal(times(), "windowFocusLost@20 windowFocusGained@21 pageVisible@22 pageHidden@23 pageVisible@24 memoryPressure@25 memoryPressure@26", "…and the page's");

    // ── Caps Lock on a Mac, whose events are its light's (#1495) ─────────────────────────────

    const caps = type => {
        fire(canvasElement, type, { code: "CapsLock", key: "CapsLock", timeStamp: 1 });
        return kinds();
    };
    equal([caps("keydown"), caps("keyup")].join("; "), "keyDown; keyUp", "Caps Lock is as any other key");
    navigator.platform = "MacIntel";
    equal([caps("keydown"), caps("keyup")].join("; "), "keyDown keyUp; keyDown keyUp", "…and on a Mac pressed and let go at each change of its light");
    platform.activateTextInput(place);
    queued();

    for (const type of ["keydown", "keyup"]) {
        fire(document.activeElement, type, { code: "CapsLock", key: "CapsLock", timeStamp: 1 });
        equal(kinds(), "keyDown keyUp", "…in the text field too");
    }

    platform.deactivateTextInput();
    navigator.maxTouchPoints = 5;
    equal(caps("keydown"), "keyDown", "…and not on an iPad, which calls itself a Mac");
    delete navigator.maxTouchPoints;
    delete navigator.platform;
    queued();

    // ── A paste into the page's own field (#1493) ────────────────────────────────────────────

    const pasteInto = (target, text, more = {}) => fire(document, "paste", {
        target, clipboardData: { types: ["text/plain"], getData: () => text, items: [] }, ...more
    });
    pasteInto(canvasElement, "for the program");
    equal(kinds(), "clipboardChanged", "a paste on the canvas is the program's");
    const search = makeElement("input");
    pasteInto(search, "for the page");
    pasteInto({ tagName: "DIV", isContentEditable: true }, "for the page");
    pasteInto(makeElement("div"), "for the page", { composedPath: () => [search] });
    equal(kinds(), "", "one into a field of the page's own is not");
    equal(platform.clipboardText(), "for the program", "…nor what it brought");

    // ── The motion without the system's acceleration (#1491) ─────────────────────────────────

    const asks = [];
    let refusal = null;
    canvasElement.requestPointerLock = (...options) => {
        asks.push(JSON.stringify(options));
        return refusal && options.length > 0 ? Promise.reject(refusal) : Promise.resolve();
    };
    platform.requestPointerLock(place);
    await turn();
    equal(asks.splice(0).join(" "), '[{"unadjustedMovement":true}]', "a lock is asked for with the device's own motion");
    refusal = new DOMException("no", "NotSupportedError");
    platform.requestPointerLock(place);
    await turn();
    equal(asks.splice(0).join(" "), '[{"unadjustedMovement":true}] []', "…and without where there is none");
    platform.requestPointerLock(place);
    platform.exitPointerLock();
    await turn();
    equal(asks.splice(0).length, 1, "…but not once it was given up");
    refusal = new DOMException("no", "NotAllowedError");
    platform.requestPointerLock(place);
    await turn();
    equal(asks.splice(0).length, 1, "…nor where the lock itself is refused");
    platform.exitPointerLock();
    platform.destroyCanvas(place);
    queued();
}

// ── The two pairs of motors, each for its own time (#1496) ───────────────────────────────────

{
    const clock = performance.now;
    const [later, cancel] = [globalThis.setTimeout, globalThis.clearTimeout];
    let time = 1000;
    let next = null;
    performance.now = () => time;
    globalThis.setTimeout = (call, delay) => (next = { call, at: time + delay });
    globalThis.clearTimeout = timer => { if (timer === next) next = null; };
    const pass = () => {
        const { call, at } = next;
        time = at;
        next = null;
        call();
    };
    const said = () => effects.splice(0).map(([, { duration, strongMagnitude, leftTrigger }]) => `${duration}:${strongMagnitude}/${leftTrigger}`).join(" ");
    platform.stopRumble(1);
    effects.length = 0;
    platform.rumble(1, 1, 1, 5000);
    platform.rumbleTriggers(1, 0.5, 0.5, 50);
    equal(said(), "5000:1/0 50:1/0.5", "a click of the triggers in a long rumble is one effect for the click");
    pass();
    equal(said(), "4950:1/0", "…and one for the rest of the rumble");
    equal(next, null, "…which is the last");
    platform.rumbleTriggers(1, 0.5, 0.5, 5000);
    said();
    platform.rumble(1, 0, 0, 0);
    equal(said(), "5000:0/0.5", "a rumble of no time stops the main motors alone");
    platform.rumble(1, 1, 1, 100);
    platform.stopRumble(1);
    equal(next, null, "all stopped, nothing goes on");
    said();
    platform.rumble(1, 1, 1, 0);
    equal(said(), "0:0/0", "and one of no time plays nothing");
    performance.now = clock;
    [globalThis.setTimeout, globalThis.clearTimeout] = [later, cancel];
}

// ── A dropped file's size, before any of it is read (#1488) ──────────────────────────────────

{
    let read = 0;
    const place = platform.createCanvas("#view");
    platform.setAcceptsDrops(place, true);
    fire(canvasElement, "drop", {
        dataTransfer: { files: [{ name: "film.mp4", size: 8 * 2 ** 30, type: "video/mp4", arrayBuffer: () => { read++; return Promise.resolve(new ArrayBuffer(0)); } }], getData: () => "" },
        offsetX: 1, offsetY: 2
    });
    equal(platform.droppedFileSize(0), 8 * 2 ** 30, "a dropped file's size is File.size");
    equal(platform.droppedFileType(0), "video/mp4", "…and its type File.type");
    equal(platform.droppedFileSize(1) + platform.droppedFileType(1), "0", "…and none of one that is not there");
    equal(read, 0, "…with none of it read");
    platform.clearDroppedFiles(1);
    platform.destroyCanvas(place);
}

console.log(`${passed} assertions passed`);
