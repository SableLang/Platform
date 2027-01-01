// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// examples/web-canvas, built for the browser, run in headless Chromium: the
// program loads, BrowserWebHost adopts the page's canvas, the canvas is drawn,
// and a click and a key reach the program as events.
//
//     cd examples/web-canvas && sable build --target wasm32-browser
//     node packages/platform-web/tests/js/browser-page.mjs <the directory of web-canvas.wasm>
//
// The directory is the one the build wrote the module and its loader
// (sable.mjs) to. The page is served from here, over HTTP on the loopback
// (a page cannot load a module from a file:// URL), with platform-web's
// scripts beside it, and Chromium is driven over its DevTools protocol:
// Node's own WebSocket, no package. CHROME names the browser; by default
// google-chrome, chromium or chromium-browser on the path.
//
// With --serve it serves the page and prints its address, for a person to
// open, and runs no browser.
//
// Waiting is for what the page says, polled: a deadline bounds each wait so
// that a page that never gets there fails rather than hangs, and is not what
// is being tested. Exits non-zero on the first failure.

import { createServer } from "node:http";
import { readFile, mkdtemp } from "node:fs/promises";
import { rmSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");

// The browser and its profile, once started: what a failure stops and removes.
let browser = null;
let profile = null;
let server = null;

/** Stops the browser and the server, and exits with `status`. */
function finish(status) {
    browser?.kill();
    server?.close();
    // Best effort: the browser may still be writing its profile as it goes.
    try {
        if (profile) {
            rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        }
    } catch {
        // Left in the temporary directory.
    }

    process.exit(status);
}

function fail(what) {
    console.error(`FAILED: ${what}`);
    finish(1);
}

const given = process.argv.slice(2);
const serveOnly = given.includes("--serve");
const build = given.find(argument => !argument.startsWith("--"));

if (!build) {
    console.error("usage: node browser-page.mjs [--serve] <the directory of web-canvas.wasm>");
    process.exit(2);
}

// ── The page, and what it loads ──────────────────────────────────────────────────────────────

const files = {
    "/": join(root, "examples/web-canvas/index.html"),
    "/index.html": join(root, "examples/web-canvas/index.html"),
    "/web-canvas.wasm": join(resolve(build), "web-canvas.wasm"),
    "/sable.mjs": join(resolve(build), "sable.mjs"),
    "/platform-web.js": join(root, "packages/platform-web/www/platform-web.js"),
    "/browser-web-host.js": join(root, "packages/platform-web/www/browser-web-host.js"),
    "/notification-worker.js": join(root, "packages/platform-web/www/notification-worker.js")
};

const types = { html: "text/html", js: "text/javascript", mjs: "text/javascript", wasm: "application/wasm" };

server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const file = files[path];

    if (!file) {
        response.writeHead(404).end();
        return;
    }

    try {
        const body = await readFile(file);
        response.writeHead(200, { "Content-Type": types[file.split(".").pop()] ?? "application/octet-stream" }).end(body);
    } catch {
        response.writeHead(404).end();
    }
});

await new Promise(started => server.listen(0, "127.0.0.1", started));
const address = `http://127.0.0.1:${server.address().port}/`;

if (serveOnly) {
    console.log(`web-canvas at ${address} (Ctrl-C stops it)`);
    await new Promise(() => { });
}

for (const [path, file] of Object.entries(files)) {
    try {
        await readFile(file);
    } catch {
        fail(`${file}, served as ${path}, is not there: was web-canvas built for wasm32-browser into ${build}?`);
    }
}

// ── Chromium ─────────────────────────────────────────────────────────────────────────────────

function chrome() {
    if (process.env.CHROME) {
        return process.env.CHROME;
    }

    for (const name of ["google-chrome", "chromium", "chromium-browser"]) {
        if (spawnSync("which", [name]).status === 0) {
            return name;
        }
    }

    fail("no Chromium: name one with CHROME");
}

profile = await mkdtemp(join(tmpdir(), "web-canvas-chrome-"));
browser = spawn(chrome(), [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=800,600",
    // Ubuntu 24.04 keeps unprivileged user namespaces from Chrome's sandbox; the page is our own.
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "about:blank"
], { stdio: ["ignore", "ignore", "pipe"] });

const socketUrl = await new Promise((found, failed) => {
    let said = "";
    browser.stderr.on("data", chunk => {
        said += chunk;
        const match = said.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
            found(match[1]);
        }
    });
    browser.on("exit", code => failed(new Error(`Chromium exited (${code}) before it listened:\n${said}`)));
}).catch(error => fail(error.message));

// ── The DevTools protocol, over one socket ───────────────────────────────────────────────────

const socket = new WebSocket(socketUrl);
await new Promise((opened, failed) => {
    socket.onopen = opened;
    socket.onerror = () => failed(new Error(`no DevTools socket at ${socketUrl}`));
}).catch(error => fail(error.message));

let nextId = 1;
const pending = new Map();
const consoleLines = [];

socket.onmessage = message => {
    const data = JSON.parse(message.data);

    if (data.id && pending.has(data.id)) {
        const { done, failed } = pending.get(data.id);
        pending.delete(data.id);
        data.error ? failed(new Error(`${data.error.message} (${data.error.code})`)) : done(data.result);
        return;
    }

    if (data.method === "Runtime.consoleAPICalled") {
        consoleLines.push(data.params.args.map(arg => arg.value ?? arg.description ?? "").join(" "));
    } else if (data.method === "Runtime.exceptionThrown") {
        consoleLines.push(`exception: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
    }
};

function send(method, params = {}, sessionId = undefined) {
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((done, failed) => pending.set(id, { done, failed }));
}

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const page = (method, params) => send(method, params, sessionId);

async function evaluate(expression) {
    const { result, exceptionDetails } = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });

    if (exceptionDetails) {
        fail(`${expression} threw: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    }

    return result.value;
}

const sleep = milliseconds => new Promise(done => setTimeout(done, milliseconds));

/** Polls `expression` until `accept` takes its value; fails, saying `what`, past the deadline. */
async function until(expression, accept, what) {
    const deadline = Date.now() + 30000;
    let value;

    while (Date.now() < deadline) {
        value = await evaluate(expression);

        if (accept(value)) {
            return value;
        }

        await sleep(50);
    }

    const state = await evaluate("JSON.stringify(window.webCanvas ?? null)");
    fail(`${what}: last ${JSON.stringify(value)}\npage: ${state}\nconsole:\n${consoleLines.join("\n")}`);
}

let passed = 0;

function check(condition, what) {
    if (!condition) {
        fail(what);
    }

    passed++;
    console.log(`ok: ${what}`);
}

const center = `(() => {
    const canvas = document.getElementById("canvas");
    const pixel = canvas.getContext("2d").getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
    return [...pixel];
})()`;

const color = (expected) => value => Array.isArray(value) && expected.every((channel, index) => value[index] === channel);

// ── The run ──────────────────────────────────────────────────────────────────────────────────

await page("Runtime.enable");
await page("Page.enable");
await page("Page.navigate", { url: address });

const status = await until("window.webCanvas?.status", value => value && value !== "loading", "the program loaded and main returned");
check(status === "running", `main returned 0 (${status})`);

const output = () => "window.webCanvas.output";
await until(output(), text => text.includes("main returns"), "main printed that it returns");
check(true, "main ran to its end and returned to the page");

// What `createCanvas(null)` makes is laid out by the browser, which no stub does.
const filling = await evaluate(`(() => {
    const canvas = document.createElement("canvas");
    Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", display: "block" });
    document.body.appendChild(canvas);
    const rect = canvas.getBoundingClientRect();
    canvas.remove();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, across: innerWidth, down: innerHeight };
})()`);
check(filling.x === 0 && filling.y === 0 && filling.width === filling.across && filling.height === filling.down,
    `a canvas styled as the default one is covers the viewport (${filling.width}x${filling.height} of ${filling.across}x${filling.down})`);

const canvas = await evaluate(`(() => {
    const canvas = document.getElementById("canvas");
    const rect = canvas.getBoundingClientRect();
    return { handle: canvas.getAttribute("data-platform-canvas"), width: canvas.width, height: canvas.height,
             x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, dpr: devicePixelRatio };
})()`);
check(canvas.handle === "1", `BrowserWebHost adopted the page's canvas as handle 1 (${canvas.handle})`);
check(canvas.width === Math.round(320 * canvas.dpr) && canvas.height === Math.round(240 * canvas.dpr),
    `its backing store is its CSS box times the ratio (${canvas.width}x${canvas.height} at ${canvas.dpr})`);
check(await evaluate("document.title") === "web-canvas", "the window's title is the document's");
check((await evaluate(output())).includes(`canvas 1, 320x240 CSS pixels`), "the program read the canvas's size through the host");

await until(center, color([0x20, 0x40, 0xC0, 255]), "the canvas was painted blue");
check(true, "the canvas was drawn from the program's memory");

// The page's own count of animation frames, beside the program's loop: input is pumped a frame at
// a time, so frames must be running for it to arrive.
await evaluate(`window.frames_ = 0; requestAnimationFrame(function count() { window.frames_++; requestAnimationFrame(count); })`);
await until("window.frames_", value => value >= 3, "the page ran frames");
check(true, "the page is running animation frames");

// A click on the canvas: the DOM's pointer events, through platform-web.js's ring, a drain, and
// WebPlatform's translation.
for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await page("Input.dispatchMouseEvent", { type, x: canvas.x, y: canvas.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}

await until(output(), text => text.includes("MouseButtonDown Primary"), "the click reached the program");
check(true, "the click reached the program as a MouseButtonDown of the primary button");
await until(center, color([0xC0, 0x20, 0x20, 255]), "the program painted the canvas red for the click");
check(true, "the program painted the canvas red for the click");

// A key, to the canvas the click focused.
check(await evaluate(`document.activeElement === document.getElementById("canvas")`), "the click gave the canvas the keyboard");
await page("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyA", key: "a", text: "a", windowsVirtualKeyCode: 65 });
await page("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyA", key: "a", windowsVirtualKeyCode: 65 });

await until(output(), text => text.includes("KeyDown"), "the key reached the program");
check(true, "the key reached the program as a KeyDown");
await until(center, color([0x20, 0xA0, 0x40, 255]), "the program painted the canvas green for the key");
check(true, "the program painted the canvas green for the key");

// A press where the hidden text field lies, with text input on and off. The module the page loaded is
// the one this import gives, so the field is the program's.
for (const [state, change] of [["on", "platform.activateTextInput(1); platform.setCandidateArea(1, 0, 0, 320, 240)"], ["off", "platform.deactivateTextInput()"]]) {
    await evaluate(`import("/platform-web.js").then(platform => { ${change}; })`);
    const presses = await evaluate(`${output()}.split("MouseButtonDown").length`);

    for (const type of ["mousePressed", "mouseReleased"]) {
        await page("Input.dispatchMouseEvent", { type, x: canvas.x, y: canvas.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    }

    await until(`${output()}.split("MouseButtonDown").length`, value => value === presses + 1, `a press over the text field reached the program, text input ${state}`);
    check(true, `a press over the text field reaches the canvas, text input ${state}`);
}

// A canvas with a border, padding and a scale, in a copy of the module of its own: a mouse and what
// it is told of say one place.
const placed = await evaluate(`(async () => {
    const platform = await import("/platform-web.js?alone");
    const framed = document.createElement("canvas");
    framed.id = "framed";
    framed.width = 300;
    framed.height = 200;
    Object.assign(framed.style, { position: "fixed", left: "20px", top: "300px", border: "10px solid", padding: "5px", transform: "scale(0.5)", transformOrigin: "0 0" });
    document.body.appendChild(framed);
    platform.initialize();
    const handle = platform.createCanvas("#framed");
    const events = new Float64Array(12 * 64);
    const last = () => { const taken = platform.drainEvents(events); return [...events.slice((taken - 1) * 12 + 4, (taken - 1) * 12 + 6)]; };
    last();
    window.framed_ = { platform, last, handle, framed };
    const size = () => [platform.clientWidth(handle), platform.clientHeight(handle), framed.width / devicePixelRatio, framed.height / devicePixelRatio].join();
    const first = size();
    const point = new Touch({ identifier: 1, target: framed, clientX: 20 + (15 + 100) / 2, clientY: 300 + (15 + 50) / 2 });
    framed.dispatchEvent(new TouchEvent("touchstart", { changedTouches: [point], cancelable: true }));
    const finger = last();
    platform.setClientSize(handle, 280, 180);
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const second = size();
    last();
    return { first, second, finger };
})()`);
check(placed.first === "300,200,300,200", `a canvas's size is its content's, as laid out (${placed.first})`);
check(placed.second === "280,180,280,180", `a size asked for is the size got (${placed.second})`);
await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: 20 + (15 + 100) / 2, y: 300 + (15 + 50) / 2 });
const pointed = await until("window.framed_.last()", value => value.length === 2, "the mouse reached the framed canvas");
check(Math.abs(pointed[0] - 100) <= 1 && Math.abs(pointed[1] - 50) <= 1, `the mouse is at 100, 50 of the content (${pointed})`);
check(Math.abs(placed.finger[0] - 100) <= 1 && Math.abs(placed.finger[1] - 50) <= 1, `…and so is a finger there (${placed.finger})`);

// More padding, which moves the content and leaves its size (#1611).
await evaluate(`(async () => {
    window.framed_.framed.style.padding = "25px";
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    window.framed_.last();
})()`);
await page("Input.dispatchMouseEvent", { type: "mouseMoved", x: 20 + (35 + 100) / 2, y: 300 + (35 + 50) / 2 });
const padded = await until("window.framed_.last()", value => value.length === 2, "the mouse reached the canvas with more padding");
check(Math.abs(padded[0] - 100) <= 1 && Math.abs(padded[1] - 50) <= 1, `with more padding it is there still (${padded})`);

// What is hidden has no keyboard (#1633).
const focused = await evaluate(`(() => {
    const { platform, handle, framed } = window.framed_;
    const said = [];
    for (const step of [() => platform.focus(handle), () => platform.setVisible(handle, false), () => platform.focus(handle), () => platform.setVisible(handle, true), () => platform.focus(handle)]) {
        step();
        said.push(document.activeElement === framed);
    }
    return said.join();
})()`);
check(focused === "true,false,false,false,true", `a canvas has the keyboard only while it is shown (${focused})`);

// A notification with buttons, which Chrome shows through a service worker alone: the one that is
// shipped. Nothing here can press it; notification-worker.test.mjs plays that.
await send("Browser.grantPermissions", { origin: new URL(address).origin, permissions: ["notifications"] });
const notified = await evaluate(`(async () => {
    const platform = await import("/platform-web.js");
    await navigator.serviceWorker.register("/notification-worker.js");
    const registration = await navigator.serviceWorker.ready;
    platform.useNotificationWorker(registration);
    const surface = new OffscreenCanvas(8, 8);
    surface.getContext("2d").fillRect(0, 0, 8, 8);
    const picture = new Uint8Array(await (await surface.convertToBlob({ type: "image/png" })).arrayBuffer());
    const given = { has: platform.hasNotificationActions(), took: platform.showNotification("7", "Ada", "Coming?", 2, picture, "3?\\u001fReply\\u001fMessage\\u001e4!\\u001fCall\\u001f") };
    const seen = async count => {
        for (let turn = 0; turn < 100; turn++) {
            const shown = await registration.getNotifications();
            if (shown.length === count) {
                return shown.map(one => [one.tag, one.title, one.body, one.requireInteraction, ...one.actions.flatMap(action => [action.action, action.title])].join("|")).join();
            }
            await new Promise(done => setTimeout(done, 50));
        }
        return "never " + count;
    };
    given.shown = await seen(1);
    platform.closeNotification("7");
    given.left = await seen(0);
    return given;
})()`);
check(notified.has && notified.took && notified.shown === "7|Ada|Coming?|true|3?|Reply|4!|Call" && notified.left === "",
    `a notification with buttons is shown by the page's worker, and closed (${JSON.stringify(notified)})`);

console.log(`\n${passed} checks passed. The program printed:\n${await evaluate(output())}`);
finish(0);
