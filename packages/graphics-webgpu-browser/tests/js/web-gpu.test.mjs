// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// web-gpu.js, under Node against a stub of WebGPU:
//
//     node packages/graphics-webgpu-browser/tests/js/web-gpu.test.mjs
//
// A call's layout is written twice, in BrowserWebGpuBinding.sb and in
// web-gpu.js, and what holds the two together is here: the bytes that
// BrowserWebGpuBindingTests.sb has the Sable write are read out of it, run,
// and compared with what the browser must then have been asked for. So are the
// operations' names and order, and that the enums' tables name what the Sable's
// enums do.
//
// The stub answers every method, and records it. No GPU, no clock, no network,
// no dependencies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = path => readFileSync(path, "utf8");

// ── A browser with WebGPU ────────────────────────────────────────────────────────────────────

let asked = [];
let throwing = null;
const names = new WeakMap();

/** What a call was given, with the stub's objects by name and without the members left out. */
function plain(value) {
    if (value === null || typeof value !== "object") {
        return value;
    }

    if (names.has(value)) {
        return names.get(value);
    }

    if (Array.isArray(value)) {
        return value.map(plain);
    }

    return Object.fromEntries(Object.entries(value).filter(([, member]) => member !== undefined).map(([key, member]) => [key, plain(member)]));
}

/** An object of WebGPU's: its methods record themselves, and give another. */
function thing(name, members = {}) {
    const proxy = new Proxy(members, {
        get(target, key) {
            if (key in target || typeof key !== "string" || key === "then") {
                return target[key];
            }

            return (...given) => {
                if (throwing === key) {
                    throwing = null;
                    throw new TypeError("the browser's words");
                }

                asked.push([name, key, ...given.map(plain)]);

                if (made && key === "createBuffer") {
                    const given = made;
                    made = null;
                    return given;
                }

                return thing(given[0]?.label || `${name}.${key}`);
            };
        }
    });
    names.set(proxy, name);
    return proxy;
}

let lose;
let made = null;
let shown;
let onError;
const canvas = { width: 300, height: 150 };

function browser({ adapter = true, refusal = null, features = ["indirect-first-instance", "something-new"], context = true } = {}) {
    const limits = { maxTextureDimension2D: 8192, maxBindGroups: 4, minUniformBufferOffsetAlignment: 256, maxBufferSize: 4294967296, maxStorageBufferBindingSize: 2147483644, maxComputeWorkgroupsPerDimension: 65535 };
    const device = thing("device", {
        limits,
        features: new Set(features),
        queue: thing("queue"),
        lost: new Promise(done => { lose = done; }),
        addEventListener: (event, listener) => { onError = listener; }
    });
    const found = thing("adapter", {
        limits,
        features: new Set(features),
        info: { vendor: "acme", architecture: "gen-3", description: "", isFallbackAdapter: true },
        requestDevice: async wanted => {
            asked.push(["adapter", "requestDevice", plain(wanted)]);

            if (refusal) {
                throw new Error(refusal);
            }

            return device;
        }
    });
    const gpu = { requestAdapter: async wanted => { asked.push(["gpu", "requestAdapter", plain(wanted)]); return adapter ? found : null; }, getPreferredCanvasFormat: () => "bgra8unorm" };
    Object.defineProperty(globalThis, "navigator", { value: { gpu }, configurable: true });
    canvas.getContext = kind => {
        asked.push(["canvas", "getContext", kind]);
        return kind === "webgpu" && context ? thing("context", shown = { canvas }) : null;
    };
    globalThis.document = { querySelector: selector => selector === '[data-platform-canvas="3"]' ? canvas : null };
}

const web = await import(pathToFileURL(join(pkg, "www/web-gpu.js")).href);
let logged = [];
console.error = (...said) => logged.push(said.join(" "));

const open = (surface = 3, preference = 2, features = [4, 10], isFallback = false) => new Promise(done => web.open(surface, preference, isFallback, features, (device, reason) => done({ device, reason })));

const words = (...values) => new Uint8Array(new Uint32Array(values).buffer);
const joined = (...parts) => Uint8Array.from(parts.flatMap(part => [...part]));
const operations = Object.keys(web.calls);
const operation = name => operations.indexOf(name) + 1;

/** A CreateBuffer of no size at `number`, whose object the stub calls `#number`. */
function filler(number) {
    const label = new TextEncoder().encode(`#${number}`);
    const given = joined(words(number, 0, 0, 0, label.length), label);
    return joined(words(operation("CreateBuffer"), given.length), given);
}

/** A device whose objects 20 to 37 are there. */
async function filled() {
    browser();
    const { device } = await open();

    for (let number = 20; number <= 37; number++) {
        assert.equal(web.run(device, filler(number)), null);
    }

    asked = [];
    return device;
}

// ── The two halves ───────────────────────────────────────────────────────────────────────────

const written = new Map([...read(join(pkg, "tests/BrowserWebGpuBindingTests.sb")).matchAll(/^ {4}\(\.(\w+), "([0-9a-f]+)"\),$/gm)]
    .map(([, name, hex]) => [name, Uint8Array.from(hex.match(/../g), byte => parseInt(byte, 16))]));

test("the operations are WebGpuOperation's, in its order", () => {
    const declared = [...read(join(pkg, "src/WebGpuOperation.sb")).matchAll(/^ {4}(\w+) = (\d+)$/gm)];
    assert.deepEqual(declared.map(([, name]) => name), operations);
    assert.deepEqual(declared.map(([, , number]) => Number(number)), operations.map(operation));
    assert.deepEqual([...written.keys()], operations, "and the Sable's test writes each");
});

test("an enum's table has the numbers of the Sable's enum", () => {
    for (const [name, table] of Object.entries(web.enums)) {
        const path = join(pkg, `../graphics-webgpu/src/Wgpu${name}.sb`);
        assert.ok(existsSync(path), name);
        const declared = [...read(path).matchAll(/^ {4}(\w+) = (\d+)$/gm)].filter(([, member]) => member !== "Undefined" && member !== "BindingNotUsed");
        assert.deepEqual(Object.keys(table), declared.map(([, , number]) => number), name);

        // The same words, but for how the browser spells some.
        const bare = text => text.toLowerCase().replace(/-|^dimension/g, "").replace("3d", "d3").replace("2d", "d2").replace("1d", "d1");

        for (const [, member, number] of declared) {
            assert.equal(bare(table[number]), bare(member), `${name}.${member}`);
        }
    }
});

const texels = { texture: "#21", mipLevel: 1, origin: { x: 4, y: 5, z: 6 }, aspect: "depth-only" };
const linear = { buffer: "#20", offset: 256, bytesPerRow: 512, rowsPerImage: 3 };
const box = { width: 7, height: 8, depthOrArrayLayers: 9 };
const blended = { operation: "reverse-subtract", srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" };

/** What each call the Sable's tests write asks the browser for. */
const expected = {
    CreateBuffer: ["device", "createBuffer", { size: 5000000000, usage: 40, label: "vertices é" }],
    CreateTexture: ["device", "createTexture", {
        format: "rgba8unorm", size: { width: 64, height: 32, depthOrArrayLayers: 6 }, mipLevelCount: 4, sampleCount: 1,
        dimension: "2d", usage: 6, viewFormats: ["rgba8unorm-srgb"], label: "albedo"
    }],
    CreateTextureView: ["#21", "createView", {
        format: "bc6h-rgb-ufloat", dimension: "cube-array", baseMipLevel: 1, mipLevelCount: 2, baseArrayLayer: 6,
        arrayLayerCount: 12, aspect: "all", usage: 4, label: "sky"
    }],
    CreateSampler: ["device", "createSampler", {
        addressModeU: "clamp-to-edge", addressModeV: "repeat", addressModeW: "mirror-repeat", magFilter: "linear", minFilter: "nearest",
        mipmapFilter: "linear", lodMinClamp: 0.5, lodMaxClamp: 32, compare: "less-equal", maxAnisotropy: 4, label: "shadow"
    }],
    CreateShaderModule: ["device", "createShaderModule", { code: "fn main() { }", label: "shader" }],
    CreateBindGroupLayout: ["device", "createBindGroupLayout", {
        entries: [
            { binding: 0, visibility: 3, buffer: { type: "uniform", hasDynamicOffset: true } },
            { binding: 1, visibility: 2, sampler: { type: "comparison" } },
            { binding: 2, visibility: 2, texture: { sampleType: "depth", viewDimension: "2d-array", multisampled: true } },
            { binding: 3, visibility: 4, storageTexture: { access: "write-only", format: "rgba16float", viewDimension: "2d" } }
        ],
        label: "layout"
    }],
    CreatePipelineLayout: ["device", "createPipelineLayout", { bindGroupLayouts: ["#22", "#23"], label: "groups" }],
    CreateBindGroup: ["device", "createBindGroup", {
        layout: "#22",
        entries: [{ binding: 0, resource: { buffer: "#20", offset: 256, size: 64 } }, { binding: 1, resource: "#24" }, { binding: 2, resource: "#25" }],
        label: "group"
    }],
    CreateRenderPipeline: ["device", "createRenderPipeline", {
        layout: "#26",
        vertex: {
            module: "#27",
            entryPoint: "vs",
            buffers: [
                {
                    arrayStride: 32,
                    stepMode: "vertex",
                    attributes: [{ format: "float32x3", offset: 0, shaderLocation: 0 }, { format: "unorm8x4", offset: 12, shaderLocation: 5 }]
                },
                null,
                { arrayStride: 64, stepMode: "instance", attributes: [] }
            ]
        },
        fragment: {
            module: "#28",
            entryPoint: "fs",
            targets: [
                { format: "bgra8unorm", blend: { color: blended, alpha: { operation: "add", srcFactor: "one", dstFactor: "zero" } }, writeMask: 15 },
                { format: "r32uint", writeMask: 1 }
            ]
        },
        primitive: { topology: "triangle-strip", stripIndexFormat: "uint16", frontFace: "cw", cullMode: "back", unclippedDepth: false },
        depthStencil: {
            format: "depth24plus-stencil8",
            depthWriteEnabled: true,
            depthCompare: "greater-equal",
            stencilFront: { compare: "always", failOp: "keep", depthFailOp: "zero", passOp: "increment-wrap" },
            stencilBack: { compare: "never", failOp: "replace", depthFailOp: "invert", passOp: "decrement-clamp" },
            stencilReadMask: 255,
            stencilWriteMask: 4294967295,
            depthBias: -2,
            depthBiasSlopeScale: 1.5,
            depthBiasClamp: 0.25
        },
        multisample: { count: 4, alphaToCoverageEnabled: true },
        label: "scene"
    }],
    CreateComputePipeline: ["device", "createComputePipeline", { layout: "#26", compute: { module: "#27", entryPoint: "main" }, label: "blur" }],
    CreateCommandEncoder: ["device", "createCommandEncoder", { label: "frame" }],
    Release: ["#20", "destroy"],
    Submit: ["queue", "submit", ["#30", "#31"]],
    FinishCommandEncoder: ["#29", "finish", { label: "frame" }],
    ClearBuffer: ["#29", "clearBuffer", "#20", 16, 32],
    CopyBufferToBuffer: ["#29", "copyBufferToBuffer", "#20", 4, "#28", 8, 12],
    CopyBufferToTexture: ["#29", "copyBufferToTexture", linear, texels, box],
    CopyTextureToBuffer: ["#29", "copyTextureToBuffer", texels, linear, box],
    CopyTextureToTexture: ["#29", "copyTextureToTexture", texels, texels, box],
    PushDebugGroup: ["#29", "pushDebugGroup", "group"],
    PopDebugGroup: ["#32", "popDebugGroup"],
    InsertDebugMarker: ["#32", "insertDebugMarker", "marker"],
    BeginRenderPass: ["#29", "beginRenderPass", {
        colorAttachments: [
            { view: "#25", resolveTarget: "#33", loadOp: "clear", storeOp: "store", clearValue: { r: 0.25, g: 0.5, b: 0.75, a: 1 } },
            { view: "#34", loadOp: "load", storeOp: "discard", clearValue: { r: 0, g: 0, b: 0, a: 0 }, depthSlice: 2 }
        ],
        // The stencil is only read: no operations, which the browser would refuse it for.
        depthStencilAttachment: {
            view: "#35", depthClearValue: 0.5, depthReadOnly: false, stencilClearValue: 7, stencilReadOnly: true, depthLoadOp: "clear", depthStoreOp: "store"
        },
        label: "scene"
    }],
    BeginComputePass: ["#29", "beginComputePass", { label: "blur" }],
    EndPass: ["#32", "end"],
    SetPipeline: ["#32", "setPipeline", "#36"],
    SetBindGroup: ["#32", "setBindGroup", 1, "#37", [256, 512]],
    SetVertexBuffer: ["#32", "setVertexBuffer", 2, "#20", 16, 48],
    SetIndexBuffer: ["#32", "setIndexBuffer", "#20", "uint32", 16, 48],
    SetViewport: ["#32", "setViewport", 1, 2, 3.5, 4, 0.25, 1],
    SetScissorRect: ["#32", "setScissorRect", 1, 2, 3, 4],
    SetBlendConstant: ["#32", "setBlendConstant", { r: 0.25, g: 0.5, b: 0.75, a: 1 }],
    SetStencilReference: ["#32", "setStencilReference", 4294967295],
    Draw: ["#32", "draw", 3, 2, 1, 4],
    DrawIndexed: ["#32", "drawIndexed", 6, 2, 1, -3, 4],
    DrawIndirect: ["#32", "drawIndirect", "#20", 16],
    DrawIndexedIndirect: ["#32", "drawIndexedIndirect", "#20", 20],
    Dispatch: ["#32", "dispatchWorkgroups", 1, 2, 3],
    DispatchIndirect: ["#32", "dispatchWorkgroupsIndirect", "#20", 12],
    ConfigureSurface: ["context", "configure", {
        device: "device", format: "bgra8unorm", usage: 17, alphaMode: "premultiplied", viewFormats: ["bgra8unorm-srgb"]
    }],
    AcquireSurfaceTexture: ["context", "getCurrentTexture"]
};

for (const name of operations) {
    test(`${name}: the Sable's bytes are the browser's call`, async () => {
        const device = await filled();
        assert.equal(web.run(device, written.get(name)), null);
        assert.deepEqual(asked, expected[name] ? [expected[name]] : []);
    });
}

test("configuring sizes the canvas, and only where it differs", async () => {
    const device = await filled();
    web.run(device, written.get("ConfigureSurface"));
    assert.deepEqual([canvas.width, canvas.height], [640, 480]);
    let set = 0;
    const watched = value => ({ get: () => value, set: () => { set++; }, configurable: true });
    Object.defineProperties(canvas, { width: watched(640), height: watched(480) });
    web.run(device, written.get("ConfigureSurface"));
    assert.equal(set, 0);
    Object.defineProperties(canvas, { width: { value: 640, writable: true }, height: { value: 480, writable: true } });
});

// ── A stream ─────────────────────────────────────────────────────────────────────────────────

test("the canvas's texture is the current one until the page is drawn", async () => {
    const device = await filled();
    const acquire = written.get("AcquireSurfaceTexture");
    const number = new DataView(acquire.buffer, acquire.byteOffset).getUint32(8, true);
    let texture = {};
    shown.getCurrentTexture = () => texture;
    web.run(device, acquire);
    assert.equal(web.isCurrentTexture(device, number), true);
    texture = {};
    assert.equal(web.isCurrentTexture(device, number), false);
    web.run(device, acquire);
    assert.equal(web.isCurrentTexture(device, number), true);
});

test("an object made is there for the calls after it, and gone once released", async () => {
    const device = await filled();
    const draw = [
        written.get("CreateCommandEncoder"),
        joined(words(operation("BeginComputePass"), 12), words(1, 2, 0)),
        joined(words(operation("EndPass"), 4), words(2)),
        joined(words(operation("FinishCommandEncoder"), 12), words(1, 2, 0)),
        joined(words(operation("Submit"), 8), words(1, 2)),
        joined(words(operation("Release"), 8), words(2, 0))
    ];
    assert.equal(web.run(device, joined(...draw)), null);
    assert.deepEqual(asked.map(([, call]) => call), ["createCommandEncoder", "beginComputePass", "end", "finish", "submit"]);
    assert.match(web.run(device, joined(words(operation("PopDebugGroup"), 4), words(2))), /^PopDebugGroup: /);
});

test("a call that throws is said, the first of them, and the rest are made", async () => {
    const device = await filled();
    throwing = "createSampler";
    const failure = web.run(device, joined(written.get("CreateSampler"), written.get("PopDebugGroup"), joined(words(operation("EndPass"), 4), words(99))));
    assert.equal(failure, "CreateSampler: the browser's words");
    assert.deepEqual(asked, [["#32", "popDebugGroup"]]);
});

test("a layout the two halves differ in is said, and the next call read where it is", async () => {
    const device = await filled();
    const long = joined(words(operation("PopDebugGroup"), 8), words(32, 0));
    assert.match(web.run(device, joined(long, written.get("EndPass"))), /^PopDebugGroup: its arguments are 8 bytes, and 4 were read$/);
    assert.deepEqual(asked.map(([, call]) => call), ["popDebugGroup", "end"]);
});

// ── The device ───────────────────────────────────────────────────────────────────────────────

test("a device is asked for with all the adapter's limits, and the features wanted that it has", async () => {
    browser({ features: ["indirect-first-instance", "shader-f16", "something-new"] });
    asked = [];
    const { device, reason } = await open();
    assert.equal(reason, "");
    assert.deepEqual(asked[0], ["gpu", "requestAdapter", { powerPreference: "high-performance", forceFallbackAdapter: false }]);
    assert.deepEqual(asked[1][2].requiredFeatures, ["indirect-first-instance"]);
    assert.equal(asked[1][2].requiredLimits.maxTextureDimension2D, 8192);
    assert.equal(web.adapterName(device), "acme gen-3");
    assert.equal(web.isFallbackAdapter(device), true);
    assert.equal(web.canvasFormat(device), 27);
    assert.equal(web.hasFeature(device, 10), true);
    assert.equal(web.hasFeature(device, 4), false);
    assert.equal(web.hasFeature(device, 9999), false);
    const values = new Float64Array(17);
    web.limits(device, values);
    assert.deepEqual([...values], [8192, 0, 0, 4, 0, 256, 0, 0, 4294967296, 0, 0, 0, 0, 0, 0, 2147483644, 65535]);
});

test("the limits are WebGpuLimits', in the order BrowserWebGpuBinding reads them", () => {
    const [, source] = read(join(pkg, "src/BrowserWebGpuBinding.sb")).match(/return WebGpuLimits\(([\s\S]*?)\)\)/);
    assert.deepEqual([...source.matchAll(/(\w+): at\((\d+)/g)].map(([, name, index]) => [name, Number(index)]), web.limitNames.map((name, index) => [name, index]));
});

test("where there is no device it says why", async () => {
    browser({ adapter: false });
    assert.match((await open()).reason, /no adapter/);
    browser();
    assert.match((await open(9)).reason, /no canvas of the handle 9/);
    browser({ context: false });
    assert.match((await open()).reason, /no webgpu context/);
    assert.equal((await open(0)).reason, "", "with no canvas asked for, none is needed");
    assert.equal(web.isAvailable(), true);
    Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
    assert.equal(web.isAvailable(), false);
});

test("a device that is refused leaves the canvas to another kind of context", async () => {
    browser({ refusal: "the driver refused" });
    asked = [];
    assert.equal((await open()).reason, "the driver refused");
    assert.deepEqual(asked.map(([, key]) => key), ["requestAdapter", "requestDevice"]);
    browser({ context: false });
    asked = [];
    assert.match((await open()).reason, /no webgpu context/);
    assert.deepEqual(asked.at(-1), ["device", "destroy"], "a device nobody has is let go of");
});

test("the fallback adapter is asked for, and one that is not there is said to be that", async () => {
    browser();
    asked = [];
    await open(3, 2, [], true);
    assert.deepEqual(asked[0][2], { powerPreference: "high-performance", forceFallbackAdapter: true });
    browser({ adapter: false });
    assert.match((await open(3, 2, [], true)).reason, /no fallback adapter/);
});

test("what the browser finds later is kept for the program, up to a number", async () => {
    const device = await filled();
    assert.equal(web.takeError(device), null);

    for (let index = 0; index < 100; index++) {
        onError({ error: new Error(`error ${index}`) });
    }

    const taken = [];

    for (let error = web.takeError(device); error !== null; error = web.takeError(device)) {
        taken.push(error);
    }

    assert.equal(taken.length, 64);
    assert.equal(taken[0], "error 0");
});

test("a loss is said, and why", async () => {
    const device = await filled();
    assert.equal(web.lossReason(device), null);
    lose({ reason: "unknown", message: "the driver was reset" });
    await new Promise(done => setImmediate(done));
    assert.equal(web.lossReason(device), "the driver was reset");
});

test("bytes are written, and a write refused is an error to take", async () => {
    const device = await filled();
    web.writeBuffer(device, 20, 8, Uint8Array.of(1, 2, 3, 4));
    assert.deepEqual(asked[0].slice(0, 4), ["queue", "writeBuffer", "#20", 8]);
    throwing = "writeBuffer";
    web.writeBuffer(device, 20, 3, Uint8Array.of(1));
    assert.equal(web.takeError(device), "writeBuffer: the browser's words");
});

test("closing lets go of the canvas and the device, once", async () => {
    const device = await filled();
    web.run(device, written.get("ConfigureSurface"));
    asked = [];
    web.close(device);
    web.close(device);
    assert.deepEqual(asked, [["context", "unconfigure"], ["device", "destroy"]]);
});

test("closing an older device leaves the canvas to the one that configured it last", async () => {
    browser();
    const context = thing("context", { canvas });
    canvas.getContext = () => context;
    const { device: older } = await open();
    const { device: newer } = await open();
    web.run(older, written.get("ConfigureSurface"));
    web.run(newer, written.get("ConfigureSurface"));
    asked = [];
    web.close(older);
    assert.deepEqual(asked, [["device", "destroy"]]);
    web.close(newer);
    assert.deepEqual(asked.slice(1), [["context", "unconfigure"], ["device", "destroy"]]);
});

test("only what has memory is destroyed as it is let go of", async () => {
    const device = await filled();
    const release = (number, destroys) => joined(words(operation("Release"), 8), words(number, destroys));
    assert.equal(web.run(device, joined(release(20, 1), release(21, 0), release(99, 1))), null);
    assert.deepEqual(asked, [["#20", "destroy"]]);
});

test("the console has what the browser throws, and the program 64 of it", async () => {
    const device = await filled();
    logged = [];
    throwing = "beginComputePass";
    web.run(device, joined(words(operation("BeginComputePass"), 12), words(29, 40, 0)));
    assert.deepEqual(logged, ["[web-gpu] BeginComputePass: the browser's words"]);
    throwing = "createSampler";
    web.run(device, written.get("CreateSampler"));
    assert.equal(logged.length, 1, "a create... call's caller has it");

    for (let index = 0; index < 1000; index++) {
        throwing = "writeBuffer";
        web.writeBuffer(device, 20, 3, Uint8Array.of(1));
    }

    assert.equal(logged.length, 1001);
    let kept = 0;

    while (web.takeError(device) !== null) {
        kept++;
    }

    assert.equal(kept, 64);
});

test("a buffer is mapped, copied and unmapped, or it says why not", async () => {
    const device = await filled();
    const memory = Uint8Array.of(1, 2, 3, 4);
    const source = thing("source", { mapAsync: async (...given) => { asked.push(given); }, getMappedRange: (offset, count) => { asked.push([offset, count]); return memory.buffer; } });
    made = source;
    web.run(device, filler(40));
    asked = [];
    const mapped = () => new Promise(done => web.mapBuffer(device, 40, 8, 4, (bytes, reason) => done({ bytes, reason })));
    const { bytes, reason } = await mapped();
    memory.fill(0);
    assert.deepEqual([...bytes], [1, 2, 3, 4], "a copy");
    assert.equal(reason, "");
    assert.deepEqual(asked, [[1, 8, 4], [8, 4], ["source", "unmap"]]);
    source.mapAsync = async () => { throw new Error("the device was lost"); };
    assert.deepEqual(await mapped(), { bytes: null, reason: "the device was lost" });
});
