// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The page's half of BrowserWebAudioHost (www/browser-web-audio-host.js),
// under Node:
//
//     node packages/audio-webaudio/tests/js/browser-web-audio-host.test.mjs
//
// The names first. A program built with BrowserWebAudioHost imports one
// function for each of web-audio.js's exports, the script gives exactly those,
// and BrowserWebAudioHost answers every WebAudioHost member. Each list is
// written twice, in Sable and here, and nothing across the language boundary
// can derive one from the other, so the Sable is read and the lists compared.
// So are the arguments' counts, which a page would leave undefined in silence.
//
// Then what crosses, against a stand-in for the loader's Program: a
// WebAssembly memory of its own, and the export the timer calls. Then where
// the scripts are imported from. What the exports themselves do is
// web-audio.test.mjs's. No clock, no network, no dependencies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "../..");
const root = join(pkg, "../..");
const read = path => readFileSync(path, "utf8");

// The little of a browser the exports called here touch.
let context = null;
let timer = null;
const started = [];
globalThis.setInterval = callback => { timer = callback; return 1; };
globalThis.clearInterval = () => { timer = null; };
globalThis.AudioContext = class {
    constructor({ sampleRate }) {
        Object.assign(this, { sampleRate, currentTime: 0, state: "running", destination: {} });
        context = this;
    }

    createBuffer(channels, frames) {
        const planes = Array.from({ length: channels }, () => new Float32Array(frames));
        return { getChannelData: channel => planes[channel] };
    }

    createBufferSource() {
        const node = { connect() { }, disconnect() { }, stop() { }, start: () => started.push(node.buffer) };
        return node;
    }

    createMediaStreamSource() { return { connect() { }, disconnect() { } }; }
    createScriptProcessor() { return this.processor = { connect() { }, disconnect() { } }; }
    resume() { }
    suspend() { }
    close() { }
};
Object.defineProperty(globalThis, "navigator", {
    value: { mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [] }) } },
    configurable: true
});

const audio = await import(pathToFileURL(join(pkg, "www/web-audio.js")).href);
const { imports } = await import(pathToFileURL(join(pkg, "www/browser-web-audio-host.js")).href);

const source = read(join(pkg, "src/BrowserWebAudioHost.sb"));
const declared = [...source.matchAll(/@extern\("js", "webAudio\.(\w+)"\)\r?\n(?:unsafe )?fn \w+\(([^)]*)\)/g)]
    .map(([, name, parameters]) => ({ name, count: parameters === "" ? 0 : parameters.split(",").length }));

const memory = new WebAssembly.Memory({ initial: 1 });
const pumped = [];
const program = { memory, exports: { webAudioPump: (output, blocks) => pumped.push([output, blocks]) } };
const made = imports(program);
const host = made.webAudio;

test("the Sable imports, the script and web-audio.js name the same functions", () => {
    const names = declared.map(({ name }) => name).sort();
    assert.ok(names.length > 0, "BrowserWebAudioHost's imports were read");
    assert.equal(names.length, source.match(/@extern\("js"/g).length, "every one of them");
    assert.deepEqual(Object.keys(made), ["webAudio"]);
    assert.deepEqual(Object.keys(host).sort(), names);
    assert.deepEqual(Object.keys(audio).sort(), names);
});

test("each takes as many arguments as the Sable gives", () => {
    for (const { name, count } of declared) {
        assert.equal(host[name].length, count, name);
    }
});

test("BrowserWebAudioHost answers every WebAudioHost member, and each is an export", () => {
    const members = [...read(join(pkg, "src/WebAudioHost.sb")).matchAll(/^ {4}fn (\w+)/gm)].map(match => match[1]);
    // `unavailableReason` is a property, which asks this one.
    assert.deepEqual([...members, "isAvailable"].sort(), Object.keys(audio).sort());
    assert.match(source, /^ {4}public var unavailableReason: String\? => jsIsAvailable\(\)/m);

    for (const member of members) {
        assert.match(source, new RegExp(`^ {4}public fn ${member}\\b`, "m"));
    }

    assert.ok(source.includes('@export("js", "webAudioPump")'), "the module exports the pump the script calls");
});

test("both lists of the microphone's failures are the same, and say what a browser names", () => {
    const list = text => [...text.match(/failures(?:: String\[\])? = \[([^\]]*)\]/)[1].matchAll(/"(\w*)"/g)].map(match => match[1]);
    const names = list(source);
    assert.deepEqual(list(read(join(pkg, "www/browser-web-audio-host.js"))), names);

    for (const name of ["NotAllowedError", "NotFoundError", "NotReadableError", "OverconstrainedError", "SecurityError", "AbortError"]) {
        assert.ok(names.includes(name), name);
    }
});

test("a block crosses as its address and count, from the memory as it is then", () => {
    const output = host.create(48000, 2, 2, 2);
    assert.equal(host.sampleRate(output), 48000);
    host.start(output);
    timer();
    assert.deepEqual(pumped, [[output, 1]], "the timer calls the module's webAudioPump with the output and the blocks due");

    // The program's memory grew, which replaces its buffer.
    memory.grow(1);
    new Float32Array(memory.buffer, 70000, 4).set([1, -1, 2, -2]);
    host.enqueue(output, 70000, 4);
    assert.deepEqual([...started[0].getChannelData(0)], [1, 2]);
    assert.deepEqual([...started[0].getChannelData(1)], [-1, -2]);
    host.stop(output);
    assert.equal(timer, null);
    host.close(output);
});

test("what was captured is written where the program made room, and no further", async () => {
    const microphone = host.captureCreate(48000, 1, 16);
    host.captureStart(microphone);
    await Promise.resolve();
    const heard = Float32Array.of(0.5, 0.25, 0.125);
    context.processor.onaudioprocess({ inputBuffer: { length: 3, getChannelData: () => heard } });

    const room = new Float32Array(memory.buffer, 1024, 4).fill(7);
    assert.equal(host.captureRead(microphone, 1024, 2), 2);
    assert.deepEqual([...room], [0.5, 0.25, 7, 7]);
    assert.equal(host.captureAvailable(microphone), 1);
    host.captureClose(microphone);
});

// ── Where the scripts are imported from ──────────────────────────────────────────────────────

/** The URLs a script's import declarations name. */
const importsOf = text => [...text.matchAll(/^\s*import [^;]*? from "([^"]+)";/gm)].map(match => match[1]);

test("each script the example's page loads is shipped, and served where it asks", () => {
    assert.deepEqual(importsOf(read(join(pkg, "www/browser-web-audio-host.js"))), ["./web-audio.js"]);
    const page = read(join(root, "examples/web-audio/index.html"));
    assert.deepEqual(importsOf(page), ["./sable.mjs", "./browser-web-audio-host.js"]);
    assert.deepEqual(importsOf(source.replaceAll("/// ", "")), importsOf(page), "as BrowserWebAudioHost's doc comment shows");

    const served = read(join(here, "browser-audio-page.mjs"));

    for (const url of [...importsOf(page), "./web-audio.js"]) {
        const path = new URL(url, "https://platform.invalid/index.html").pathname;
        assert.ok(served.includes(`"${path}": join(`), `browser-audio-page.mjs serves ${path}`);

        // sable.mjs is the build's own, written beside the program.
        if (url !== "./sable.mjs") {
            assert.ok(existsSync(join(pkg, "www", path)), `${path} is in www/`);
        }
    }
});
