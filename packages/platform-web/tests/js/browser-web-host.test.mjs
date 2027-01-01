// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The page's half of BrowserWebHost (www/browser-web-host.js), under Node:
//
//     node packages/platform-web/tests/js/browser-web-host.test.mjs
//
// The names first. A program built with BrowserWebHost imports one function
// for each of platform-web.js's exports, and `received`; the script makes
// exactly those; and BrowserWebHost answers every WebHost member. Each list is
// written twice, in Sable and here, and nothing across the language boundary
// can derive one from the other, so the Sable is read and the lists compared.
//
// Then what crosses, against a stand-in for the loader's Program: a
// WebAssembly memory of its own, and an export the frame loop calls. Strings
// go as UTF-8 addresses and counts and come back held and copied; buffers are
// written where they are; Bools are 0 and 1. What the exports themselves do
// is tests/js/platform-web.test.mjs's, and what a browser does with them is
// browser-page.mjs's. No clock, no network, no dependencies. Exits non-zero on
// the first failure.

import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";

// ── The little of a page the exports called here touch ───────────────────────────────────────

const titles = [];
globalThis.document = {
    set title(value) { titles.push(value); },
    get title() { return titles.at(-1) ?? ""; },
    querySelector: () => null,
    addEventListener() { },
    removeEventListener() { },
    // For the element that measures what a phone covers.
    createElement: () => ({ style: {}, setAttribute() { }, remove() { }, addEventListener() { } }),
    body: { appendChild() { } },
    activeElement: null
};
globalThis.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 };
globalThis.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { } });
const frames = [];
globalThis.requestAnimationFrame = callback => frames.push(callback);
globalThis.cancelAnimationFrame = () => { };
globalThis.addEventListener = globalThis.removeEventListener = () => { };
const opened = [];
globalThis.open = url => { opened.push(url); return {}; };
Object.defineProperty(globalThis, "navigator", {
    value: { getGamepads: () => [], clipboard: { writeText: () => Promise.resolve() } },
    configurable: true
});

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

// ── The script, the exports and the Sable ────────────────────────────────────────────────────

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "../..");
const sable = file => readFileSync(join(pkg, file), "utf8");

const platform = await import(pathToFileURL(join(pkg, "www/platform-web.js")).href);
const { imports } = await import(pathToFileURL(join(pkg, "www/browser-web-host.js")).href);

const source = sable("src/BrowserWebHost.sb");
const declared = [...source.matchAll(/@extern\("js", "platformWeb\.(\w+)"\)/g)].map(match => match[1]);
check(declared.length > 0, "BrowserWebHost's imports were read");
equal(new Set(declared).size, declared.length, "no function is imported twice");

// The page calls useNotificationWorker, and the program does not.
const exported = Object.keys(platform).filter(name => name !== "useNotificationWorker");
const expected = new Set([...exported, "received"]);

for (const name of declared) {
    check(expected.has(name), `the import platformWeb.${name} is an export of platform-web.js, or received`);
}

for (const name of expected) {
    check(declared.includes(name), `platform-web.js's ${name} is imported by BrowserWebHost`);
}

// The loader's Program, as far as the script reads it: memory, exports and the two readers.
const memory = new WebAssembly.Memory({ initial: 1 });
const ticks = [];
const program = {
    memory,
    exports: { platformWebFrame: time => ticks.push(time), platformWebWoken: () => ticks.push("woken") },
    bytes: (address, count) => new Uint8Array(memory.buffer, address >>> 0, count),
    string: (address, count) => new TextDecoder().decode(new Uint8Array(memory.buffer, address >>> 0, count))
};

const made = imports(program);
equal(Object.keys(made).join(), "platformWeb", "the imports are one module's, platformWeb");
const host = made.platformWeb;

for (const name of declared) {
    equal(typeof host[name], "function", `the script gives platformWeb.${name}`);
}

for (const name of Object.keys(host)) {
    check(declared.includes(name), `the script's ${name} is imported by BrowserWebHost`);
}

const members = [...sable("src/WebHost.sb").matchAll(/^ {4}(?:fn|var) (\w+)/gm)].map(match => match[1]);
check(members.length > 0, "WebHost's members were read");

for (const member of members) {
    check(new RegExp(`^ {4}public (?:fn|var) ${member}\\b`, "m").test(source), `BrowserWebHost answers WebHost.${member}`);
}

check(source.includes('@export("js", "platformWebFrame")'), "the module exports the frame the script calls back");

// ── What crosses ─────────────────────────────────────────────────────────────────────────────

const encoder = new TextEncoder();

/** Writes `text` at `address`, as the program's UTF-8 would be; returns its byte count. */
function put(text, address) {
    const bytes = encoder.encode(text);
    new Uint8Array(memory.buffer, address, bytes.length).set(bytes);
    return bytes.length;
}

/** Copies what the script holds to `address`, as `received` does for the program, and reads it. */
function take(count, address) {
    host.received(address);
    return new TextDecoder().decode(new Uint8Array(memory.buffer, address, count));
}

// A string to the page: its UTF-8's address and count.
host.setTitle(64, put("Gâme — 1", 64));
equal(document.title, "Gâme — 1", "a title crosses as UTF-8 at an address, with its byte count");
host.setTitle(0, 0);
equal(document.title, "", "an empty string crosses as no bytes");

equal(host.openUrl(128, put("https://example.org/", 128)), true, "openUrl answers what the browser did");
equal(opened.at(-1), "https://example.org/", "…with the URL the program gave");

// Three strings in one call.
const notified = [];
globalThis.Notification = class {
    static permission = "granted";
    constructor(title, options) { notified.push([options.tag, title, options.body, options.requireInteraction]); }
    close() { notified.push(["closed"]); }
};
equal(host.notificationPermission(), 1, "the permission crosses as a number");
equal(host.showNotification(64, put("-7", 64), 128, put("Gebäut", 128), 256, put("", 256), 2, 256, 0), true, "a notification crosses as three strings and its urgency");
equal(notified.at(-1).join("|"), "-7|Gebäut||true", "…the tag, the title, the body and that, in that order");
host.closeNotification(64, put("-7", 64));
equal(notified.at(-1).join("|"), "closed", "…and it is closed by its tag");

// A string from the page: held, its byte count returned, and copied where the program made room.
equal(host.clipboardText(), 0, "no paste yet: an empty string, of no bytes");
equal(host.clipboardData(256, put("text/html", 256)), -1, "a format the paste did not bring is none: -1");
equal(host.droppedFileName(0), 0, "no dropped file: its name is empty");

platform.setClipboardText("héllo");
const count = host.clipboardText();
equal(count, 6, "the clipboard's text is held, and its UTF-8's count returned");
equal(take(count, 512), "héllo", "received copies the held text to where the program made room");
check(new Uint8Array(memory.buffer, 512 + count, 1)[0] === 0, "…and no further");
host.received(1024);
equal(new Uint8Array(memory.buffer, 1024, 1)[0], 0, "what was received is let go: a second copy writes nothing");

// A buffer: written where it is, through a view of the program's memory made for the call.
const area = 2048;
new Float64Array(memory.buffer, area, 4).fill(7);
equal(host.onScreenKeyboardArea(area, 4), false, "no keyboard on screen");
equal(new Float64Array(memory.buffer, area, 4).join(), "0,0,0,0", "…and the empty area written where the program's buffer is");
equal(host.pollGamepads(area, 36), 0, "no pads: none written");
equal(host.drainEvents(area, 12 * 4), 0, "an empty ring: no records");

// Numbers and Bools: as they are, and 0 or 1 from the program.
equal(host.screenWidth(), 1920, "the screen's width crosses as a number");
equal(host.screenAvailHeight(), 1040, "…and its available height");
equal(host.isHdr(), false, "a Bool comes back as a boolean, which WebAssembly takes as 0 or 1");
equal(host.dpiScale(0), 1, "the page's ratio, where there is no devicePixelRatio");

// The frame loop: the module's export, called from each animation frame with the browser's time.
host.startFrameLoop();
equal(frames.length, 1, "starting the loop asks for an animation frame");
frames.shift()(16.5);
equal(ticks.join(), "16.5", "the frame calls the module's platformWebFrame with the time");
host.stopFrameLoop();
host.wakeSoon();
await Promise.resolve();
equal(ticks.at(-1), "woken", "a ring of the program's waker calls the module's platformWebWoken");
check(source.includes('@export("js", "platformWebWoken")'), "…which the module exports");

// The import names in the doc comment's page are the script's.
check(source.includes('import { imports } from "./browser-web-host.js"'), "BrowserWebHost's doc comment loads this script by its name");

// A page has one program: another is told so, before it takes the first one's events (#1489).
const says = body => {
    try {
        body();
        return "";
    } catch (error) {
        return error.message;
    }
};
host.shutDown();
const other = { ...program };
const second = imports(other).platformWeb;
host.initialize();
host.initialize();
check(says(() => second.initialize()).includes("one program's"), "a program started while another runs is refused");
check(says(() => imports({ ...program })).includes("one program's"), "…and so are the imports of a third");
host.shutDown();
equal(says(() => second.initialize()), "", "once the first is over, the page is the other's");
second.shutDown();

console.log(`${passed} checks passed`);
