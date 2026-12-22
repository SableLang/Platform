// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The browser half's own tests, run under Node against a DOM stub:
//
//     node packages/platform-web/tests/js/platform-web.test.mjs
//
// Ported from Vixen.Platform.Web.Tests' vixen-platform.test.mjs, and taking
// over from its InteropSurfaceTests the check that the script and the program
// agree: platform-web.js is a contract, not a helper. The twelve-double record,
// the event kinds, the HID key table and the WebHost calls are each written
// twice, once here and once in Sable, and nothing can make one side derive the
// other across the language boundary. So the Sable sources are read here, and
// every copy compared.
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
        removeEventListener() { },
        focus() { globalThis.document.activeElement = this; },
        blur() { globalThis.document.activeElement = null; },
        removed: false,
        remove() { this.removed = true; },
        appendChild() { },
        requestPointerLock() { },
        requestFullscreen: () => Promise.resolve(),
        setPointerCapture() { },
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
    title: "",
    fullscreenElement: null,
    pointerLockElement: null,
    createElement: makeElement,
    querySelector: selector => (selector === "#view" ? canvasElement : selector === "#bare" ? bareElement : null),
    addEventListener(type, listener) {
        listeners.set(keyOf(this, type), (listeners.get(keyOf(this, type)) ?? []).concat(listener));
    },
    removeEventListener() { },
    exitPointerLock() { this.pointerLockExits = (this.pointerLockExits ?? 0) + 1; },
    exitFullscreen: () => Promise.resolve()
};

globalThis.devicePixelRatio = 2;
globalThis.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 };
// The `change` listeners the resolution queries hold, so that a test can see one taken off.
const mediaListeners = new Set();
globalThis.matchMedia = query => ({
    matches: false,
    addEventListener(_, listener) { if (query.startsWith("(resolution")) mediaListeners.add(listener); },
    removeEventListener(_, listener) { mediaListeners.delete(listener); }
});

// Each observer, with the element it watches, for a test to call back as the layout would.
const observers = [];
globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); }
    observe(element) { this.element = element; }
    disconnect() { this.disconnected = true; }
};
const observe = element => observers.filter(o => o.element === element && !o.disconnected).forEach(o => o.callback([]));
globalThis.__id = -1;
globalThis.addEventListener = document.addEventListener;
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
        listener({ preventDefault() { }, ...event });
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
    const capitalised = name[0].toUpperCase() + name.slice(1);
    const expected = platformKinds.get(capitalised) ?? webKinds.get(capitalised);
    equal(value, expected, `the script's Kind.${name} is the Sable kind's value`);
}

// The modifier bits are KeyModifiers'.
const Mod = scriptTable("Mod");
const modifierValues = enumValues(sable("../platform/src/KeyModifiers.sb"));

for (const [name, value] of Object.entries(Mod)) {
    equal(value, modifierValues.get(name[0].toUpperCase() + name.slice(1)), `Mod.${name} is KeyModifiers' bit`);
}

// The HID table names only keys Key has, and WebKeys lets every one of them through: a number
// the table sends and WebKeys refuses is a key that silently never arrives.
const Keys = scriptTable("Keys");
const keyValues = new Set(enumValues(sable("../platform/src/Key.sb")).values());
const webKeys = sable("src/WebKeys.sb");
const allowed = code => code === 512
    || (code >= 4 && code <= 101 && code !== 50)
    || (code >= 104 && code <= 115)
    || (code >= 224 && code <= 231);
check(webKeys.includes("code >= 4 && code <= 101 && code != 50") && webKeys.includes("code == 512"),
    "WebKeys' ranges are the ones this test mirrors");

for (const [code, usage] of Object.entries(Keys)) {
    check(keyValues.has(usage), `Keys.${code} (${usage}) is a value of Key`);
    check(allowed(usage), `Keys.${code} (${usage}) is let through by WebKeys`);
}

// ── Every export is a WebHost call, and every WebHost call has its export ────────────────────
//
// Which script functions a BrowserWebHost member calls. A member answered from two calls (a
// size) names both; one with no call of its own (the clipboard image's size) names what it reads.

const calls = {
    initialise: ["initialise"],
    drainEvents: ["drainEvents"],
    droppedEvents: ["droppedEvents"],
    now: ["now"],
    colorScheme: ["colorScheme"],
    isCrossOriginIsolated: ["isCrossOriginIsolated"],
    modifiers: ["modifiers"],
    takeString: ["takeString"],
    createCanvas: ["createCanvas"],
    destroyCanvas: ["destroyCanvas"],
    clientSize: ["clientWidth", "clientHeight"],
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
    startFrameLoop: ["startFrameLoop"],
    stopFrameLoop: ["stopFrameLoop"],
    waker: ["wakeSoon"],
    whenWoken: [],
    refreshRate: ["refreshRate"],
    clipboardText: ["clipboardText"],
    setClipboardText: ["setClipboardText"],
    clipboardImageSize: ["clipboardImageWidth", "clipboardImageHeight"],
    readClipboardImage: ["readClipboardImage"],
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
    stopRumble: ["stopRumble"],
    hasRumble: ["hasRumble"],
    screenSize: ["screenWidth", "screenHeight"],
    screenAvailableSize: ["screenAvailWidth", "screenAvailHeight"],
    isHdr: ["isHdr"],
    hasBattery: ["hasBattery"],
    batteryLevel: ["batteryLevel"],
    isBatteryCharging: ["batteryCharging"],
    batteryDischargingTime: ["batteryDischargingTime"],
    openUrl: ["openUrl"],
    notificationPermission: ["notificationPermission"],
    requestNotificationPermission: ["requestNotificationPermission"],
    showNotification: ["showNotification"],
    droppedFileCount: ["droppedFileCount"],
    droppedFileName: ["droppedFileName"],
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

for (const name of Object.keys(platform)) {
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
near(buffer[3 * RECORD + 6], 1, "three lines right is one notch, positive right, as desktop's SDL gives it");
near(buffer[3 * RECORD + 7], 0, "…and no vertical scroll");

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

// ── Focus ────────────────────────────────────────────────────────────────────────────────────

fire(canvasElement, "blur", {});
platform.drainEvents(buffer);
equal(buffer[0], Kind.windowFocusLost, "losing the focus is the window's");
equal(buffer[3], 0, "…and forgets the modifiers, released where the page did not hear");

// ── The text input's field is the canvas's, not another window ───────────────────────────────

platform.focus(handle);
fire(canvasElement, "focus", {});
platform.drainEvents(buffer);
check(platform.activateTextInput(handle), "text input opens on a canvas");
const field = document.activeElement;
check(field !== canvasElement && platform.isTextInputActive(), "…and the hidden field has the focus");
check(platform.isFocused(handle), "…which is still the window's focus");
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

platform.deactivateTextInput();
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
const over = { dataTransfer: { dropEffect: "copy" } };
fire(canvasElement, "dragover", over);
equal(over.dataTransfer.dropEffect, "none", "a canvas that takes no drops refuses what is dragged over it");
fire(canvasElement, "drop", { dataTransfer: { files: [{ name: "no.txt" }], getData: () => "no" }, offsetX: 1, offsetY: 2, timeStamp: 5 });
equal(platform.drainEvents(buffer), 0, "…and queues none");
equal(platform.droppedFileCount(), 0, "…nor holds the file");
platform.setAcceptsDrops(handle, true);
over.dataTransfer.dropEffect = "copy";
fire(canvasElement, "dragover", over);
equal(over.dataTransfer.dropEffect, "copy", "one that takes them leaves the effect be");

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
equal(buffer[2 * RECORD + 0], Kind.dropComplete, "then the bracket closes");
equal(buffer[3 * RECORD + 0], Kind.dropText, "then the text, which is not part of the file group");
equal(platform.takeString(buffer[3 * RECORD + 8]), "hello", "the dropped text");

equal(platform.droppedFileCount(), 1, "the File itself is held, because a browser gives no path");
equal(platform.droppedFileName(0), "level.vxb", "…under the same index as the event's order");
platform.clearDroppedFiles(1);
equal(platform.droppedFileCount(), 0, "and let go when the program has taken it");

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

// ── Full screen, where only the prefixed functions are there ─────────────────────────────────
//
// WebKit's return nothing, where the standard's return a promise.

const { requestFullscreen } = canvasElement;
const { exitFullscreen } = document;
delete canvasElement.requestFullscreen;
delete document.exitFullscreen;
canvasElement.webkitRequestFullscreen = function () { document.webkitFullscreenElement = this; };
document.webkitExitFullscreen = () => { document.webkitFullscreenElement = null; };
platform.requestFullscreen(handle);
check(platform.isFullscreen(handle), "the prefixed function fills the screen");
platform.exitFullscreen();
check(!platform.isFullscreen(handle), "…and leaves it");
delete canvasElement.webkitRequestFullscreen;
delete document.webkitExitFullscreen;
platform.requestFullscreen(handle);
platform.exitFullscreen();
Object.assign(canvasElement, { requestFullscreen });
Object.assign(document, { exitFullscreen });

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

platform.initialise();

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
equal(platform.clipboardData("text/html"), "<b>pasted</b>", "…and its other formats");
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

pasteImage();
decodes.shift()(2);
await turn();
equal(platform.clipboardImageWidth(), 2, "an image is there once decoded");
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
delete navigator.clipboard;

platform.clearClipboard();
equal(platform.clipboardText(), "", "clearing forgets the paste");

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
const exitsBefore = document.pointerLockExits ?? 0;
equal(mediaListeners.size, 1, "the canvas watches its scale");
platform.destroyCanvas(handle);
check(!("data-platform-canvas" in canvasElement.attributes), "a destroyed canvas loses the attribute");
equal(platform.clientWidth(handle), 0, "…and is forgotten");
check(!platform.isTextInputActive(), "…and lets its text input go");
equal(document.pointerLockExits, exitsBefore + 1, "…and its pointer lock");
platform.drainEvents(buffer);
check(!platform.activateTextInput(handle), "…and text input cannot open on it");
check(!("tabindex" in canvasElement.attributes), "…an adopted canvas has the tabindex it was given taken back");
equal(canvasElement.style.touchAction, "", "…and its touch-action");
equal(canvasElement.style.opacity, "", "…and its opacity");
equal(mediaListeners.size, 0, "…and the scale's media query no longer listened to");
check(!canvasElement.removed, "…and stays in the page, which owns it");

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

// The CSS-sized canvas was not pinned: its width is the one setClientSize asked for.
equal(canvasElement.style.width, "320px", "a canvas sized by CSS is not pinned");

// ── A canvas made is a canvas removed ────────────────────────────────────────────────────────

const made = platform.createCanvas(null);
check(made > 0, "a canvas is made where no selector is given");
const madeElement = observers.at(-1).element;
check(madeElement !== canvasElement && madeElement !== bareElement && !madeElement.removed, "…a new element");
platform.destroyCanvas(made);
check(madeElement.removed, "…and destroying it takes it out of the page");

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
shown[0].onclick();
const pressed = notificationRecords();
equal(pressed.length, 1, "a press is one record");
equal(pressed[0][0], 91, "…a NotificationPressed");
equal(platform.takeString(pressed[0][8]), "7", "…whose string is the tag");
equal(focused, 1, "…the tab is brought forward");
check(shown[0].closed, "…and the notification goes");

Notification.throws = true;
check(!platform.showNotification("8", "Built", ""), "a browser that lets only a service worker post is said to refuse");

console.log(`${passed} assertions passed`);
