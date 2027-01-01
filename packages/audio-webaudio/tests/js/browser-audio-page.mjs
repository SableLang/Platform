// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// examples/web-audio, built for the browser, run in headless Chromium: the
// program renders in silence until a click, a click lets it sound, the tone
// it renders reaches the AudioContext whole and goes on reaching it, a
// suspended context is resumed by another click, the microphone is heard, and
// closing lets everything go. Then again in a browser that refuses the rate
// asked for, as Safari may, and with a person who refuses the microphone.
//
//     cd examples/web-audio && sable build --target wasm32-browser
//     node packages/audio-webaudio/tests/js/browser-audio-page.mjs <the directory of web-audio.wasm>
//
// The directory is the one the build wrote the module and its loader
// (sable.mjs) to. The page is served from here, over HTTP on the loopback
// (which is also what makes it a secure page, with a getUserMedia), with
// audio-webaudio's scripts beside it, and Chromium is driven over its DevTools
// protocol: Node's own WebSocket, no package. CHROME names the browser; by
// default google-chrome, chromium or chromium-browser on the path. The server
// and the driver are platform-web's browser-page.mjs's, copied: no package here
// depends on another's tests.
//
// What is heard is tapped in the page, before its own scripts run: what is
// connected to a context's destination is connected to an AnalyserNode for
// each channel too, and each block scheduled is kept. Chromium plays to a
// device of its own making (--disable-audio-output), so a runner needs no
// sound card and a person hears nothing; its microphone is made up too, and
// beeps. The autoplay policy is the one a person's browser has.
//
// With --serve it serves the page and prints its address, for a person to
// open, and runs no browser.
//
// Waiting is for what the page says, polled: a deadline bounds each wait so
// that a page that never gets there fails rather than hangs, and is not what
// is being tested. A runner too busy to fill the queue in time makes an
// underrun, which is not a failure either: what is checked is that each is
// counted, and that nothing else breaks the tone. Exits non-zero on the first
// failure.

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
    console.error("usage: node browser-audio-page.mjs [--serve] <the directory of web-audio.wasm>");
    process.exit(2);
}

// ── The page, and what it loads ──────────────────────────────────────────────────────────────

const files = {
    "/": join(root, "examples/web-audio/index.html"),
    "/index.html": join(root, "examples/web-audio/index.html"),
    "/web-audio.wasm": join(resolve(build), "web-audio.wasm"),
    "/sable.mjs": join(resolve(build), "sable.mjs"),
    "/web-audio.js": join(root, "packages/audio-webaudio/www/web-audio.js"),
    "/browser-web-audio-host.js": join(root, "packages/audio-webaudio/www/browser-web-audio-host.js")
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
    console.log(`web-audio at ${address} (Ctrl-C stops it)`);
    await new Promise(() => { });
}

for (const [path, file] of Object.entries(files)) {
    try {
        await readFile(file);
    } catch {
        fail(`${file}, served as ${path}, is not there: was web-audio built for wasm32-browser into ${build}?`);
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

profile = await mkdtemp(join(tmpdir(), "web-audio-chrome-"));
browser = spawn(chrome(), [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=800,600",
    // A person's browser's, said outright: no sound before a gesture.
    "--autoplay-policy=document-user-activation-required",
    "--disable-audio-output",
    // A microphone that beeps, and a person who always allows it.
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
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

    const state = await evaluate("JSON.stringify(window.webAudio ?? null)");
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

// ── The tap, in the page before its own scripts ──────────────────────────────────────────────

/**
 * Run in the page. `refusesRates`: an AudioContext takes no rate but its own, 44.1 kHz.
 * `refusesMicrophone`: the person says no, which a browser tells so.
 */
function tapAudio(refusesRates, refusesMicrophone) {
    const tap = window.tap = { contexts: [], blocks: [], tracks: [], analyzers: new Map() };
    const connect = AudioNode.prototype.connect;
    const start = AudioBufferSourceNode.prototype.start;

    window.AudioContext = class extends window.AudioContext {
        constructor(options) {
            if (refusesRates && options?.sampleRate) {
                throw new DOMException("this browser runs at its own rate", "NotSupportedError");
            }

            super(refusesRates ? { sampleRate: 44100 } : options);
            tap.contexts.push(this);

            // A channel each, as an analyzer mixes what it is given to one.
            const splitter = this.createChannelSplitter(2);
            const channels = [0, 1].map(channel => {
                const analyzer = this.createAnalyser();
                analyzer.fftSize = 2048;
                connect.call(splitter, analyzer, channel);
                return analyzer;
            });
            tap.analyzers.set(this, { splitter, channels });
        }
    };

    AudioNode.prototype.connect = function (target, ...rest) {
        if (target instanceof AudioDestinationNode) {
            connect.call(this, tap.analyzers.get(target.context).splitter);
        }

        return connect.call(this, target, ...rest);
    };

    AudioBufferSourceNode.prototype.start = function (when, ...rest) {
        const { sampleRate, currentTime } = this.context;
        tap.blocks.push({
            // How far its end is ahead of the speaker, in seconds, as it is scheduled.
            ahead: when + this.buffer.duration - currentTime,
            frame: Math.round(when * sampleRate),
            samples: [0, 1].map(channel => this.buffer.getChannelData(channel).slice())
        });
        return start.call(this, when, ...rest);
    };

    const { mediaDevices } = navigator;
    const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = async constraints => {
        if (refusesMicrophone) {
            throw new DOMException("Permission denied", "NotAllowedError");
        }

        const stream = await getUserMedia(constraints);
        tap.tracks.push(...stream.getTracks());
        return stream;
    };

    /**
     * What a channel's last 2,048 samples at the destination are, beside a sine
     * of `hertz`: its amplitude, and how far from it they are at the most.
     */
    tap.heard = (channel, hertz) => {
        const [context] = tap.contexts;
        const samples = new Float32Array(2048);
        tap.analyzers.get(context).channels[channel].getFloatTimeDomainData(samples);
        const turn = index => (2 * Math.PI * hertz * index) / context.sampleRate;

        // Least squares: the window is no whole number of periods.
        let [ss, cc, sc, ys, yc] = [0, 0, 0, 0, 0];
        samples.forEach((y, index) => {
            const [s, c] = [Math.sin(turn(index)), Math.cos(turn(index))];
            ss += s * s; cc += c * c; sc += s * c; ys += y * s; yc += y * c;
        });
        const determinant = ss * cc - sc * sc;
        const [a, b] = [(ys * cc - yc * sc) / determinant, (yc * ss - ys * sc) / determinant];
        let off = 0;
        samples.forEach((y, index) => {
            off = Math.max(off, Math.abs(y - a * Math.sin(turn(index)) - b * Math.cos(turn(index))));
        });
        return { amplitude: Math.hypot(a, b), off };
    };

    /**
     * The blocks scheduled, as one signal: how many, how many do not begin
     * where the last ended, and how far any sample is from the program's tone.
     * Where the tone was when the first was scheduled is not known (the program
     * rendered in silence before), so it is the phase that fits the first.
     *
     * Looking for it, and through every sample, holds the page's one thread for
     * longer than the queue is on a slow machine: the queue runs dry meanwhile,
     * as an underrun that is counted. So it is asked for once and not polled,
     * and says nothing of where the queue is now.
     */
    tap.scheduled = () => {
        const rate = tap.contexts[0].sampleRate;
        const tone = (channel, at) => channel === 0
            ? 0.5 * Math.sin((2 * Math.PI * (at * 440 % rate)) / rate)
            : 0.25 * Math.sin((2 * Math.PI * (at * 880 % rate)) / rate);
        const off = (block, at) => Math.max(...[0, 1].map(channel =>
            block.samples[channel].reduce((most, sample, index) => Math.max(most, Math.abs(sample - tone(channel, at + index))), 0)));

        const [first] = tap.blocks;
        let at = 0;

        while (at < rate && off(first, at) > 1e-3) {
            at++;
        }

        let [breaks, end, worst] = [0, first.frame, 0];

        for (const block of tap.blocks) {
            breaks += block.frame === end ? 0 : 1;
            end = block.frame + block.samples[0].length;
            worst = Math.max(worst, off(block, at));
            at += block.samples[0].length;
        }

        return { count: tap.blocks.length, breaks, worst };
    };
}

// ── The run ──────────────────────────────────────────────────────────────────────────────────

await page("Runtime.enable");
await page("Page.enable");

const program = name => `window.webAudio.program.${name}()`;

/** Loads the page, tapped, and waits for the program's main to have returned. */
async function open(refusesRates, refusesMicrophone = false) {
    const { identifier } = await page("Page.addScriptToEvaluateOnNewDocument", { source: `(${tapAudio})(${refusesRates}, ${refusesMicrophone})` });
    await page("Page.navigate", { url: address });
    const status = await until("window.webAudio?.status", value => value && value !== "loading", "the program loaded and main returned");
    await page("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    check(status === "running", `main returned 0 (${status})`);
}

/** A person's click on a button: what the browser counts as a gesture, which a click() is not. */
async function click(id) {
    const { x, y } = await evaluate(`(() => {
        const rect = document.getElementById("${id}").getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);

    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await page("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    }
}

/** Waits for the tone, clean, at the destination: both channels, each its own. */
async function hears(what) {
    const tone = ({ amplitude, off }, expected) => Math.abs(amplitude - expected) < 0.005 && off < 0.005;
    const heard = await until("[tap.heard(0, 440), tap.heard(1, 880)]",
        ([left, right]) => tone(left, 0.5) && tone(right, 0.25), what);
    check(true, `${what} (left ${heard[0].amplitude.toFixed(3)} at 440 Hz, right ${heard[1].amplitude.toFixed(3)} at 880 Hz)`);
}

/** Waits for `expression`, a count, to grow by `more`. */
async function grows(expression, more, what) {
    const before = await evaluate(expression);
    await until(expression, value => value >= before + more, what);
    check(true, what);
}

await open(false);
check((await evaluate("window.webAudio.output")).includes("WebAudio: Browser output, 48000 Hz × 2 ch, 4 blocks of 480"),
    "the output was opened at the rate asked for");

// Before a gesture.
check(await evaluate("tap.contexts[0].state") === "suspended", "the browser allows no sound before a gesture");
await grows(program("renderedFrames"), 9600, "the program renders all the same, in silence");
check(await evaluate(`!${program("isPlaying")} && tap.blocks.length === 0 && ${program("underruns")} === 0`),
    "nothing was scheduled, the device says it is not running, and nothing ran dry");

// A click.
await click("play");
await until(program("isPlaying"), value => !!value, "the click lets the page sound");
check(true, "the click's resume lets the page sound");
await hears("the program's tone reaches the destination");

// The queue, as it goes on.
await until("tap.blocks.length", value => value >= 200, "the queue is kept filled");
// The last 200, so past the first few of a page still starting. Each says it for when it was
// scheduled: a runner that keeps the page waiting afterwards takes nothing from it.
await until("Math.max(...tap.blocks.slice(-200).map(block => block.ahead))", value => value > 0, "the queue is ahead of the speaker");
const scheduled = await evaluate(`({ ...tap.scheduled(), underruns: ${program("underruns")} })`);
check(scheduled.worst < 1e-3, `${scheduled.count} blocks were scheduled, every sample of them the program's tone (off by ${scheduled.worst.toExponential(1)} at the most)`);
check(scheduled.breaks === scheduled.underruns, `each begins where the last ended, but after the ${scheduled.underruns} underruns counted`);

// The browser suspends it, and a click resumes it.
await evaluate("tap.contexts[0].suspend()");
await until(program("isPlaying"), value => !value, "the device says it is suspended");
const held = await evaluate("tap.blocks.length");
await grows(program("renderedFrames"), 9600, "suspended, the program renders on in silence");
check(await evaluate("tap.blocks.length") === held, "and nothing is scheduled");
await click("play");
await until(program("isPlaying"), value => !!value, "a click resumes it");
await grows("tap.blocks.length", 50, "resumed, the queue is filled again");
await hears("and the tone is heard again");

// The microphone, which Chromium makes up: a beep a second.
await click("microphone");
await until("window.webAudio.heard", value => value >= 48000, "the microphone's frames reach the program");
check(true, "the microphone's frames reach the program");
await until(program("microphonePeak"), value => value > 0.01, "and are its beeps, not silence");
check(await evaluate(`${program("microphonePeak")} <= 1`), "and are its beeps, not silence");
check((await evaluate("window.webAudio.output")).includes("microphone: Default microphone, 48000 Hz × 1 ch"), "the microphone was opened in mono");
check((await evaluate("window.webAudio.output")).includes("microphone: listening"), "and the page says it listens");

// Letting go.
check(await evaluate(`tap.contexts.length === 2 && tap.tracks.length === 1 && tap.tracks[0].readyState === "live"`), "two contexts are open, and a live track");
await click("close");
await until(`tap.contexts.map(context => context.state).join()`, value => value === "closed,closed", "closing closes both contexts");
check(await evaluate(`tap.tracks[0].readyState === "ended"`), "closing closes both contexts, and lets the microphone go");
const rendered = await evaluate(program("renderedFrames"));
await evaluate("new Promise(done => setTimeout(done, 100))");
check(await evaluate(program("renderedFrames")) === rendered && !(await evaluate(program("isPlaying"))), "and nothing is rendered any more");

// The microphone again, after the close: another is opened.
const before = await evaluate("window.webAudio.heard");
await click("microphone");
await until("window.webAudio.heard", value => value >= before + 4800, "the microphone is heard again after a close");
check(true, "the microphone is heard again after a close");

// A browser that runs at its own rate, whatever it is asked for.
const printed = await evaluate("window.webAudio.output");
await open(true);
check((await evaluate("window.webAudio.output")).includes("44100 Hz × 2 ch"), "refused 48 kHz, the device says the 44.1 kHz it was granted");
await click("play");
await hears("and the tone is the same, at that rate");
const other = await evaluate("tap.scheduled()");
check(other.worst < 1e-3, "its blocks rendered for that rate too");

// A person who refuses the microphone.
await open(false, true);
await click("microphone");
await until("window.webAudio.output", value => value.includes("microphone: The microphone was not allowed."), "a refused microphone is said to be that");
check(!(await evaluate("window.webAudio.output")).includes("microphone: listening") && await evaluate("window.webAudio.heard") === 0, "a refused microphone is said to be that, and not that it listens");

const complaints = consoleLines.filter(line => line.startsWith("exception:"));
check(complaints.length === 0, `no script threw (${complaints.join("; ")})`);

console.log(`\n${passed} checks passed. The program printed:\n${printed}`);
finish(0);
