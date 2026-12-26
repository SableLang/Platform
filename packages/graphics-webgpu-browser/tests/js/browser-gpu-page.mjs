// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// examples/web-gpu, built for the browser, run in headless Chromium: the
// browser gives a device, a triangle is drawn on the page's canvas through
// GraphicsDevice, and drawn again at the size the canvas then has.
//
//     cd examples/web-gpu && sable build --target wasm32-browser
//     node packages/graphics-webgpu-browser/tests/js/browser-gpu-page.mjs <the directory of web-gpu.wasm>
//
// Served, driven and waited for as platform-web's browser-page.mjs has it,
// --serve and CHROME too; on Linux the adapter is SwiftShader.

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
    console.error("usage: node browser-gpu-page.mjs [--serve] <the directory of web-gpu.wasm>");
    process.exit(2);
}

// ── The page, and what it loads ──────────────────────────────────────────────────────────────

const files = {
    "/": join(root, "examples/web-gpu/index.html"),
    "/index.html": join(root, "examples/web-gpu/index.html"),
    "/web-gpu.wasm": join(resolve(build), "web-gpu.wasm"),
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
    console.log(`web-gpu at ${address} (Ctrl-C stops it)`);
    await new Promise(() => { });
}

for (const [path, file] of Object.entries(files)) {
    try {
        await readFile(file);
    } catch {
        fail(`${file}, served as ${path}, is not there: was web-gpu built for wasm32-browser into ${build}?`);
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

// A runner has no GPU: SwiftShader, which Chrome brings, is the adapter, and the canvas is put on
// the page through it too. CHROME_GPU_FLAGS names other flags to do it by.
const software = process.env.CHROME_GPU_FLAGS?.split(" ").filter(flag => flag)
    ?? ["--headless=new", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-angle=swiftshader", "--disable-vulkan-surface"];

profile = await mkdtemp(join(tmpdir(), "web-gpu-chrome-"));
browser = spawn(chrome(), [
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=800,600",
    // Ubuntu 24.04 keeps unprivileged user namespaces from Chrome's sandbox; the page is our own.
    ...(process.platform === "linux"
        ? ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", ...software]
        : ["--headless=new"]),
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
    const deadline = Date.now() + 30000;
    let value;

    while (Date.now() < deadline) {
        value = await evaluate(expression);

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
// one asked for between frames runs after it.
const pixels = `new Promise(done => requestAnimationFrame(() => {
    const canvas = document.getElementById("canvas");
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
    copy.drawImage(canvas, 0, 0);
    const at = (x, y) => [...copy.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data];
    done({ width: canvas.width, height: canvas.height, center: at(0.5, 0.5), corner: at(0.05, 0.05), left: at(0.1, 0.5) });
}))`;

const near = (color, expected) => expected.every((channel, index) => Math.abs(color[index] - channel) <= 2);
const orange = [255, 128, 0, 255];
const blue = [0, 0, 128, 255];
const drawn = value => near(value.center, orange) && near(value.corner, blue) && near(value.left, blue);

// ── The run ──────────────────────────────────────────────────────────────────────────────────

await page("Runtime.enable");
await page("Page.enable");
await page("Page.navigate", { url: address });

const status = await until("window.webGpu?.status", value => value && value !== "loading", "the program loaded and main returned");
check(status === "running", `main returned 0 (${status})`);
const output = "window.webGpu.output";
const said = await until(output, text => /device: |no device: |failed: /.test(text), "the browser answered");
check(/device: /.test(said) && !/no device: /.test(said), `there is a device (${said.trim()})`);

const first = await until(pixels, drawn, "the triangle was drawn");
check(true, `the triangle is orange in the middle, over blue (${first.width}x${first.height})`);
check(first.width === Math.round(320 * await evaluate("devicePixelRatio")), "at the canvas's size in pixels");

await evaluate(`document.getElementById("canvas").style.width = "200px"`);
const second = await until(pixels, value => value.width !== first.width && drawn(value), "the triangle was drawn at the canvas's new size");
check(second.width === Math.round(200 * await evaluate("devicePixelRatio")), `the swapchain followed the canvas (${second.width}x${second.height})`);

const end = await evaluate(output);
check(!/failed: |WebGPU: /.test(end), "nothing was logged against it");
check(!consoleLines.some(line => /web-gpu\]|exception/.test(line)), `nor in the console (${consoleLines.join("; ")})`);

console.log(`\n${passed} checks passed. The program printed:\n${end}`);
finish(0);
