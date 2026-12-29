// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// examples/web-gpu or examples/web-ui, built for the browser, run in headless
// Chromium. Of web-gpu: the browser gives a device, a triangle is drawn on the
// page's canvas through GraphicsDevice, and drawn again at the size the canvas
// then has. Of web-ui: an Anbu document is drawn there by platform-ui's GPU
// back end, and again once it is clicked.
//
//     cd examples/web-gpu && sable build --target wasm32-browser
//     node packages/graphics-webgpu-browser/tests/js/browser-gpu-page.mjs <the directory of web-gpu.wasm>
//
// Which of the two it is, the directory says.
//
// Served, driven and waited for as platform-web's browser-page.mjs has it,
// --serve and CHROME too. It needs a GPU, a virtual machine's at least: without
// one Chrome gives a device and cannot make the image of the canvas.

import { createServer } from "node:http";
import { readFile, mkdtemp } from "node:fs/promises";
import { existsSync, rmSync } from "node:fs";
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

// What Chromium writes to its error stream, which says why there is no GPU.
let complaints = "";

function fail(what) {
    console.error(`FAILED: ${what}`);
    if (complaints) {
        console.error(`Chromium said:\n${complaints.split("\n").slice(-40).join("\n")}`);
    }

    finish(1);
}

const given = process.argv.slice(2);
const serveOnly = given.includes("--serve");
const build = given.find(argument => !argument.startsWith("--"));

if (!build) {
    console.error("usage: node browser-gpu-page.mjs [--serve] <the directory of web-gpu.wasm or web-ui.wasm>");
    process.exit(2);
}

// ── The page, and what it loads ──────────────────────────────────────────────────────────────

const example = existsSync(join(resolve(build), "web-ui.wasm")) ? "web-ui" : "web-gpu";

const files = {
    "/": join(root, `examples/${example}/index.html`),
    "/index.html": join(root, `examples/${example}/index.html`),
    [`/${example}.wasm`]: join(resolve(build), `${example}.wasm`),
    "/sable.mjs": join(resolve(build), "sable.mjs"),
    "/platform-web.js": join(root, "packages/platform-web/www/platform-web.js"),
    "/browser-web-host.js": join(root, "packages/platform-web/www/browser-web-host.js"),
    "/web-gpu.js": join(root, "packages/graphics-webgpu-browser/www/web-gpu.js"),
    "/browser-web-gpu-host.js": join(root, "packages/graphics-webgpu-browser/www/browser-web-gpu-host.js")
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
    console.log(`${example} at ${address} (Ctrl-C stops it)`);
    await new Promise(() => { });
}

for (const [path, file] of Object.entries(files)) {
    try {
        await readFile(file);
    } catch {
        fail(`${file}, served as ${path}, is not there: was ${example} built for wasm32-browser into ${build}?`);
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

profile = await mkdtemp(join(tmpdir(), "web-gpu-chrome-"));
browser = spawn(chrome(), [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=800,600",
    // A screenshot's colors are the page's, whatever display there is.
    "--force-color-profile=srgb",
    // The GPU of a virtual machine too, which Chrome may have on its list of those not to use.
    "--ignore-gpu-blocklist",
    "--enable-unsafe-webgpu",
    // Ubuntu 24.04 keeps unprivileged user namespaces from Chrome's sandbox; the page is our own.
    ...(process.platform === "linux" ? ["--no-sandbox", "--enable-features=Vulkan"] : []),
    "about:blank"
], { stdio: ["ignore", "ignore", "pipe"] });

const socketUrl = await new Promise((found, failed) => {
    browser.stderr.on("data", chunk => {
        complaints += chunk;
        const match = complaints.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
            found(match[1]);
        }
    });
    browser.on("exit", code => failed(new Error(`Chromium exited (${code}) before it listened`)));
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
    return untilRead(() => evaluate(expression), accept, what);
}

/** The same of what `read` gives. */
async function untilRead(read, accept, what) {
    const deadline = Date.now() + 30000;
    let value;

    while (Date.now() < deadline) {
        value = await read();

        if (accept(value)) {
            return value;
        }

        await sleep(50);
    }

    const state = await evaluate("JSON.stringify(window.webGpu ?? null)");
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

// What a canvas shows can be read in the frame it was drawn in, after the program's own callback:
// one asked for between frames runs after it. `places` are of the canvas's size, by name.
const read = places => `new Promise(done => requestAnimationFrame(() => {
    const canvas = document.getElementById("canvas");
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
    copy.drawImage(canvas, 0, 0);
    const colors = { width: canvas.width, height: canvas.height };
    for (const [name, [x, y]] of Object.entries(${JSON.stringify(places)})) {
        colors[name] = [...copy.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data];
    }

    done(colors);
}))`;

// What the page shows of the canvas, by name as `read` has it. An interface is drawn when it
// changes and not each frame, and a canvas is read as empty in a frame it was not drawn in.
async function shown(places) {
    const clip = await evaluate(`(() => { const box = document.getElementById("canvas").getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 }; })()`);
    const { data } = await page("Page.captureScreenshot", { format: "png", clip });
    return evaluate(`(async () => {
        const image = new Image();
        image.src = "data:image/png;base64,${data}";
        await image.decode();
        const copy = new OffscreenCanvas(image.width, image.height).getContext("2d");
        copy.drawImage(image, 0, 0);
        const colors = { width: image.width, height: image.height };
        for (const [name, [x, y]] of Object.entries(${JSON.stringify(places)})) {
            colors[name] = [...copy.getImageData(Math.floor(image.width * x), Math.floor(image.height * y), 1, 1).data];
        }

        return colors;
    })()`);
}

const near = (color, expected, by = 2) => expected.every((channel, index) => Math.abs(color[index] - channel) <= by);
const orange = [255, 128, 0, 255];
const blue = [0, 0, 128, 255];

/** web-gpu's: the triangle, at the canvas's size and at another. */
async function triangle() {
    const pixels = read({ center: [0.5, 0.5], corner: [0.05, 0.05], left: [0.1, 0.5] });
    const drawn = value => near(value.center, orange) && near(value.corner, blue) && near(value.left, blue);
    const first = await until(pixels, drawn, "the triangle was drawn");
    check(true, `the triangle is orange in the middle, over blue (${first.width}x${first.height})`);
    check(first.width === Math.round(320 * await evaluate("devicePixelRatio")), "at the canvas's size in pixels");

    await evaluate(`document.getElementById("canvas").style.width = "200px"`);
    const second = await until(pixels, value => value.width !== first.width && drawn(value), "the triangle was drawn at the canvas's new size");
    check(second.width === Math.round(200 * await evaluate("devicePixelRatio")), `the swapchain followed the canvas (${second.width}x${second.height})`);
}

/** web-ui's: three panels of 80 by 80 in a row, 20 from the edges and one another, in a page of 320 by 240. */
async function anbuDocument() {
    check(/drawn by the GPU/.test(await evaluate(output)), "the GPU draws the document");
    const at = (x, y) => [x / 320, y / 240];
    const pixels = () => shown({
        ground: at(160, 200), plain: at(60, 60), corner: at(22, 22), edge: at(60, 22),
        start: at(122, 60), middle: at(160, 60), end: at(198, 60), faded: at(260, 60)
    });
    const drawn = value => near(value.ground, blue) && near(value.plain, orange);
    const first = await untilRead(pixels, drawn, "the document was drawn");
    check(true, `the first panel is orange, over blue (${first.width}x${first.height})`);
    check(near(first.corner, blue) && near(first.edge, orange), `its corners are round (${first.corner}; ${first.edge})`);
    check(first.start[0] > 230 && first.end[2] > 230 && first.middle[0] > 90 && first.middle[2] > 90, `the second is a gradient from red to blue (${first.start}; ${first.middle}; ${first.end})`);
    check(near(first.faded, [128, 128, 192, 255], 4), `the third is white, half seen through (${first.faded})`);

    const where = await evaluate(`(() => { const box = document.getElementById("canvas").getBoundingClientRect(); return { x: box.x + 60, y: box.y + 60 }; })()`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await page("Input.dispatchMouseEvent", { type, ...where, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    }

    await untilRead(pixels, value => near(value.plain, [0, 255, 0, 255]) && near(value.ground, blue), "the panel turned green as it was clicked");
    check(true, "the first panel is green once it is clicked");
}

// ── The run ──────────────────────────────────────────────────────────────────────────────────

await page("Runtime.enable");
await page("Page.enable");
await page("Page.navigate", { url: address });

const status = await until("window.webGpu?.status", value => value && value !== "loading", "the program loaded and main returned");
check(status === "running", `main returned 0 (${status})`);
const output = "window.webGpu.output";
const said = await until(output, text => /device: |no device: |failed: /.test(text), "the browser answered");
check(/device: /.test(said) && !/no device: /.test(said), `there is a device (${said.trim()})`);

await (example === "web-ui" ? anbuDocument() : triangle());

const end = await evaluate(output);
check(!/failed: |WebGPU: /.test(end), "nothing was logged against it");
check(!consoleLines.some(line => /web-gpu\]|exception/.test(line)), `nor in the console (${consoleLines.join("; ")})`);

console.log(`\n${passed} checks passed. The program printed:\n${end}`);
finish(0);
