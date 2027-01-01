// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The page's half of BrowserWebGpuHost (www/browser-web-gpu-host.js), under
// Node:
//
//     node packages/graphics-webgpu-browser/tests/js/browser-web-gpu-host.test.mjs
//
// The names first, as audio-webaudio's test of its own: BrowserWebGpuHost
// imports one function for each of web-gpu.js's, with as many arguments, the
// script gives exactly those, and BrowserWebGpuHost answers every WebGpuHost
// member. Then what crosses, against a stand-in for the loader's Program: a
// WebAssembly memory of its own, and the export `open` answers by. Then where
// the scripts are imported from. What the exports do is web-gpu.test.mjs's. No
// GPU, no clock, no network, no dependencies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "../..");
const root = join(pkg, "../..");
const read = path => readFileSync(path, "utf8");

// The little of WebGPU the exports called here touch.
const written = [];
let buffer = null;
const device = {
    limits: { maxTextureDimension2D: 4096 },
    features: new Set(),
    lost: new Promise(() => { }),
    queue: { writeBuffer: (buffer, offset, data) => written.push([buffer, offset, ...data]) },
    createBuffer: ({ size }) => size === 1 ? buffer ?? { size } : (() => { throw new Error("é"); })(),
    addEventListener() { },
    destroy() { }
};
const adapter = { limits: {}, features: new Set(), info: { description: "Stub é" }, requestDevice: async () => device };
Object.defineProperty(globalThis, "navigator", { value: { gpu: { requestAdapter: async () => adapter } }, configurable: true });

const gpu = await import(pathToFileURL(join(pkg, "www/web-gpu.js")).href);
const { imports } = await import(pathToFileURL(join(pkg, "www/browser-web-gpu-host.js")).href);

const source = read(join(pkg, "src/BrowserWebGpuHost.sb"));
const declared = [...source.matchAll(/@extern\("js", "webGpu\.(\w+)"\)\r?\n(?:unsafe )?fn \w+\(([^)]*)\)/g)]
    .map(([, name, parameters]) => ({ name, count: parameters === "" ? 0 : parameters.split(",").length }));

const memory = new WebAssembly.Memory({ initial: 1 });
let answered;
const program = { memory, exports: { webGpuOpened: (...given) => answered(given) } };
const made = imports(program);
const host = made.webGpu;

const text = count => {
    host.received(4096);
    return new TextDecoder().decode(new Uint8Array(memory.buffer, 4096, count));
};

test("the Sable imports, the script and web-gpu.js name the same functions", () => {
    const names = declared.map(({ name }) => name).sort();
    assert.ok(names.length > 0, "BrowserWebGpuHost's imports were read");
    assert.equal(names.length, source.match(/@extern\("js"/g).length, "every one of them");
    assert.deepEqual(Object.keys(made), ["webGpu"]);
    assert.deepEqual(Object.keys(host).sort(), names);
    const functions = Object.keys(gpu).filter(name => typeof gpu[name] === "function");
    assert.deepEqual([...functions, "received"].sort(), names);
});

test("each takes as many arguments as the Sable gives", () => {
    for (const { name, count } of declared) {
        assert.equal(host[name].length, count, name);
    }
});

test("BrowserWebGpuHost answers every WebGpuHost member, and each is an export", () => {
    const members = [...read(join(pkg, "src/WebGpuHost.sb")).matchAll(/^ {4}fn (\w+)/gm)].map(match => match[1]);
    assert.deepEqual([...members, "received"].sort(), declared.map(({ name }) => name).sort());

    for (const member of members) {
        assert.match(source, new RegExp(`^ {4}public fn ${member}\\b`, "m"));
    }

    assert.ok(source.includes('@export("js", "webGpuOpened")'), "the module exports what `open` answers by");
    assert.ok(source.includes('@export("js", "webGpuMapped")'), "and what `mapBuffer` does");
});

test("what crosses is read and written in the memory as it is then", async () => {
    const opened = await new Promise(done => {
        answered = done;
        new Uint32Array(memory.buffer, 2048, 1)[0] = 10;
        host.open(5, 0, 0, 0, 2048, 1);
    });
    const [request, number, reason] = opened;
    assert.equal(request, 5);
    assert.ok(number > 0);
    assert.equal(reason, 0);

    // The program's memory grew, which replaces its buffer.
    memory.grow(1);
    assert.equal(text(host.adapterName(number)), "Stub é");
    host.limits(number, 1024, 2);
    assert.deepEqual([...new Float64Array(memory.buffer, 1024, 2)], [4096, 0]);
    assert.equal(host.takeError(number), -1);
    assert.equal(host.lossReason(number), -1);

    const create = size => {
        new Uint32Array(memory.buffer, 70000, 3).set([1, 20, 9]);
        new Float64Array(memory.buffer, 70016, 1)[0] = 0;
        const view = new DataView(memory.buffer, 70000, 28);
        view.setFloat64(12, size, true);
        view.setUint32(20, 0, true);
        view.setUint32(24, 0, true);
        return host.run(number, 70000, 28);
    };
    assert.equal(create(1), -1);
    assert.equal(text(create(2)), "CreateBuffer: é");

    new Uint8Array(memory.buffer, 80000, 3).set([7, 8, 9]);
    host.writeBuffer(number, 9, 4, 80000, 3);
    // CreateBuffer that threw left nothing at its number.
    assert.deepEqual(written, [[undefined, 4, 7, 8, 9]]);

    const map = async stub => {
        buffer = { size: 1, ...stub };
        assert.equal(create(1), -1);
        return new Promise(done => {
            program.exports.webGpuMapped = (...given) => done(given);
            host.mapBuffer(3, number, 9, 8, 2);
        });
    };
    const [asked, isMapped, count] = await map({ mapAsync: async () => { }, getMappedRange: () => Uint8Array.of(0xc3, 0xa9).buffer, unmap() { } });
    assert.deepEqual([asked, isMapped, text(count)], [3, 1, "é"]);
    const [, refused, reason2] = await map({ mapAsync: async () => { throw new Error("é, no"); } });
    assert.deepEqual([refused, text(reason2)], [0, "é, no"]);
    host.close(number);
});

// ── Where the scripts are imported from ──────────────────────────────────────────────────────

/** The URLs a script's import declarations name. */
const importsOf = text => [...text.matchAll(/^\s*import [^;]*? from "([^"]+)";/gm)].map(match => match[1]);

test("each script the example's page loads is shipped, and served where it asks", () => {
    assert.deepEqual(importsOf(read(join(pkg, "www/browser-web-gpu-host.js"))), ["./web-gpu.js"]);
    const page = read(join(root, "examples/web-gpu/index.html"));
    assert.deepEqual(importsOf(page), ["./sable.mjs", "./browser-web-host.js", "./browser-web-gpu-host.js"]);
    assert.deepEqual(importsOf(source.replaceAll("/// ", "")), importsOf(page), "as BrowserWebGpuHost's doc comment shows");

    const served = read(join(here, "browser-gpu-page.mjs"));

    for (const url of [...importsOf(page), "./web-gpu.js"]) {
        const path = new URL(url, "https://platform.invalid/index.html").pathname;
        assert.ok(served.includes(`"${path}": join(`), `browser-gpu-page.mjs serves ${path}`);

        // sable.mjs is the build's own, written beside the program.
        if (url !== "./sable.mjs") {
            assert.ok([pkg, join(root, "packages/platform-web")].some(from => existsSync(join(from, "www", path))), `${path} is in a www/`);
        }
    }
});
