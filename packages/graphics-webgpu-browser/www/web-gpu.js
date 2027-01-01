// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The browser half of graphics-webgpu-browser: `navigator.gpu`, for a program
// that cannot hold what it gives.
//
// Two jobs. A device's objects are kept in a table, at numbers the program
// chooses, because a WebGPU object cannot cross to WebAssembly and a number
// can. And calls arrive as bytes, any number of them one after another, and
// are made here.
//
// EVERY LAYOUT BELOW IS WRITTEN TWICE: here, in the `calls`, and in
// BrowserWebGpuBinding.sb, in the same order. A call says how many bytes its
// arguments are, and one that was read to another length throws, so that the
// two cannot differ in silence; tests/js/web-gpu.test.mjs runs the bytes that
// BrowserWebGpuBindingTests.sb holds the Sable to.
//
// `enums` turns the program's numbers, which are webgpu.h's, into the
// browser's strings. A number that stands for none (Undefined, 0) is in no
// table, and gives undefined, which to WebGPU is a member left out.
//
// Nothing here knows of WebAssembly: bytes are Uint8Arrays.
// browser-web-gpu-host.js is what stands between this and a program.

export const enums = {
    TextureFormat: {
        1: "r8unorm", 2: "r8snorm", 3: "r8uint", 4: "r8sint", 7: "r16uint", 8: "r16sint",
        9: "r16float", 10: "rg8unorm", 11: "rg8snorm", 12: "rg8uint", 13: "rg8sint", 14: "r32float", 15: "r32uint",
        16: "r32sint", 19: "rg16uint", 20: "rg16sint", 21: "rg16float", 22: "rgba8unorm", 23: "rgba8unorm-srgb",
        24: "rgba8snorm", 25: "rgba8uint", 26: "rgba8sint", 27: "bgra8unorm", 28: "bgra8unorm-srgb",
        29: "rgb10a2uint", 30: "rgb10a2unorm", 31: "rg11b10ufloat", 32: "rgb9e5ufloat", 33: "rg32float",
        34: "rg32uint", 35: "rg32sint", 38: "rgba16uint", 39: "rgba16sint", 40: "rgba16float", 41: "rgba32float",
        42: "rgba32uint", 43: "rgba32sint", 44: "stencil8", 45: "depth16unorm", 46: "depth24plus",
        47: "depth24plus-stencil8", 48: "depth32float", 49: "depth32float-stencil8", 50: "bc1-rgba-unorm",
        51: "bc1-rgba-unorm-srgb", 54: "bc3-rgba-unorm", 55: "bc3-rgba-unorm-srgb", 56: "bc4-r-unorm",
        58: "bc5-rg-unorm", 60: "bc6h-rgb-ufloat", 61: "bc6h-rgb-float", 62: "bc7-rgba-unorm",
        63: "bc7-rgba-unorm-srgb", 66: "etc2-rgb8a1unorm", 67: "etc2-rgb8a1unorm-srgb", 68: "etc2-rgba8unorm",
        69: "etc2-rgba8unorm-srgb", 74: "astc-4x4-unorm", 75: "astc-4x4-unorm-srgb", 88: "astc-8x8-unorm",
        89: "astc-8x8-unorm-srgb"
    },
    FeatureName: {
        2: "depth-clip-control", 3: "depth32float-stencil8", 4: "texture-compression-bc", 5: "texture-compression-bc-sliced-3d",
        6: "texture-compression-etc2", 7: "texture-compression-astc", 8: "texture-compression-astc-sliced-3d", 9: "timestamp-query",
        10: "indirect-first-instance", 11: "shader-f16", 12: "rg11b10ufloat-renderable", 13: "bgra8unorm-storage",
        14: "float32-filterable", 18: "subgroups"
    },
    VertexFormat: {
        3: "uint8x4", 6: "sint8x4", 9: "unorm8x4", 12: "snorm8x4", 14: "uint16x2", 15: "uint16x4",
        17: "sint16x2", 18: "sint16x4", 20: "unorm16x2", 21: "unorm16x4", 23: "snorm16x2", 24: "snorm16x4", 26: "float16x2", 27: "float16x4", 28: "float32",
        29: "float32x2", 30: "float32x3", 31: "float32x4", 32: "uint32", 33: "uint32x2", 34: "uint32x3",
        35: "uint32x4", 36: "sint32", 37: "sint32x2", 38: "sint32x3", 39: "sint32x4",
        40: "unorm10-10-10-2"
    },
    TextureDimension: { 1: "1d", 2: "2d", 3: "3d" },
    TextureViewDimension: { 1: "1d", 2: "2d", 3: "2d-array", 4: "cube", 5: "cube-array", 6: "3d" },
    TextureAspect: { 1: "all", 2: "stencil-only", 3: "depth-only" },
    AddressMode: { 1: "clamp-to-edge", 2: "repeat", 3: "mirror-repeat" },
    FilterMode: { 1: "nearest", 2: "linear" },
    MipmapFilterMode: { 1: "nearest", 2: "linear" },
    CompareFunction: {
        1: "never", 2: "less", 3: "equal", 4: "less-equal", 5: "greater", 6: "not-equal",
        7: "greater-equal", 8: "always"
    },
    BufferBindingType: { 2: "uniform", 3: "storage", 4: "read-only-storage" },
    SamplerBindingType: { 2: "filtering", 3: "non-filtering", 4: "comparison" },
    TextureSampleType: { 2: "float", 3: "unfilterable-float", 4: "depth", 5: "sint", 6: "uint" },
    StorageTextureAccess: { 2: "write-only", 3: "read-only", 4: "read-write" },
    PrimitiveTopology: { 1: "point-list", 2: "line-list", 3: "line-strip", 4: "triangle-list", 5: "triangle-strip" },
    IndexFormat: { 1: "uint16", 2: "uint32" },
    FrontFace: { 1: "ccw", 2: "cw" },
    CullMode: { 1: "none", 2: "front", 3: "back" },
    VertexStepMode: { 1: "vertex", 2: "instance" },
    BlendFactor: {
        1: "zero", 2: "one", 3: "src", 4: "one-minus-src", 5: "src-alpha", 6: "one-minus-src-alpha",
        7: "dst", 8: "one-minus-dst", 9: "dst-alpha", 10: "one-minus-dst-alpha", 11: "src-alpha-saturated",
        12: "constant", 13: "one-minus-constant"
    },
    BlendOperation: { 1: "add", 2: "subtract", 3: "reverse-subtract", 4: "min", 5: "max" },
    StencilOperation: {
        1: "keep", 2: "zero", 3: "replace", 4: "invert", 5: "increment-clamp", 6: "decrement-clamp",
        7: "increment-wrap", 8: "decrement-wrap"
    },
    LoadOp: { 1: "load", 2: "clear" },
    StoreOp: { 1: "store", 2: "discard" },
    PowerPreference: { 1: "low-power", 2: "high-performance" }
};

/** The WgpuTextureFormat of a format's name. */
const formatNumber = name => Number(Object.keys(enums.TextureFormat).find(value => enums.TextureFormat[value] === name) ?? 0);

/** WebGpuLimits' members, in the order it declares them. */
export const limitNames = [
    "maxTextureDimension2D", "maxTextureDimension3D", "maxTextureArrayLayers", "maxBindGroups",
    "maxUniformBufferBindingSize", "minUniformBufferOffsetAlignment", "minStorageBufferOffsetAlignment",
    "maxVertexBuffers", "maxBufferSize", "maxVertexAttributes", "maxColorAttachments",
    "maxDynamicUniformBuffersPerPipelineLayout", "maxComputeWorkgroupSizeX", "maxComputeWorkgroupSizeY",
    "maxComputeWorkgroupSizeZ", "maxStorageBufferBindingSize", "maxComputeWorkgroupsPerDimension"
];

/** How many errors are kept for the program to take; the console has them all. */
const keptErrors = 64;

/** Tells the console what went wrong, and keeps it for the program. */
function report(gpu, message) {
    console.error("[web-gpu]", message);

    if (gpu.errors.length < keptErrors) {
        gpu.errors.push(message);
    }
}

/** The device that configured a canvas's context last: it has one context, whoever draws to it. */
const configured = new WeakMap();

const devices = new Map();
let nextDevice = 1;

// ── The reader ──────────────────────────────────────────────────────────────────────────────

const decoder = new TextDecoder();

/** Walks a stream. Little-endian, which is WebAssembly's and not DataView's default. */
class Reader {
    constructor(bytes, objects) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.objects = objects;
        this.at = 0;
    }

    uint() {
        const value = this.view.getUint32(this.at, true);
        this.at += 4;
        return value;
    }

    int() {
        const value = this.view.getInt32(this.at, true);
        this.at += 4;
        return value;
    }

    bool() {
        return this.uint() !== 0;
    }

    float() {
        const value = this.view.getFloat32(this.at, true);
        this.at += 4;
        return value;
    }

    double() {
        const value = this.view.getFloat64(this.at, true);
        this.at += 8;
        return value;
    }

    /** The object at the number read; undefined for 0. */
    object() {
        return this.objects[this.uint()];
    }

    /** A value of one of the `enums`. */
    of(table) {
        return enums[table][this.uint()];
    }

    /** As many of what `read` reads as the count before them says. */
    list(read) {
        const all = [];

        for (let left = this.uint(); left > 0; left--) {
            all.push(read(this));
        }

        return all;
    }

    text() {
        const count = this.uint();
        // Copied: a decoder takes no memory that is shared.
        const text = decoder.decode(this.bytes.slice(this.at, this.at + count));
        this.at += count;
        return text;
    }
}

const formats = read => read.list(() => read.of("TextureFormat"));

function blend(read) {
    return { operation: read.of("BlendOperation"), srcFactor: read.of("BlendFactor"), dstFactor: read.of("BlendFactor") };
}

function face(read) {
    return {
        compare: read.of("CompareFunction"),
        failOp: read.of("StencilOperation"),
        depthFailOp: read.of("StencilOperation"),
        passOp: read.of("StencilOperation")
    };
}

function bufferPlace(read) {
    return { buffer: read.object(), offset: read.double(), bytesPerRow: read.uint(), rowsPerImage: read.uint() };
}

function texturePlace(read) {
    return {
        texture: read.object(),
        mipLevel: read.uint(),
        origin: { x: read.uint(), y: read.uint(), z: read.uint() },
        aspect: read.of("TextureAspect")
    };
}

function extent(read) {
    return { width: read.uint(), height: read.uint(), depthOrArrayLayers: read.uint() };
}

/** A bind group layout's entry. What it is, is which of the four members it has. */
function layoutEntry(read) {
    const entry = { binding: read.uint(), visibility: read.uint() };
    const bufferType = read.of("BufferBindingType");
    const hasDynamicOffset = read.bool();
    const samplerType = read.of("SamplerBindingType");
    const sampleType = read.of("TextureSampleType");
    const viewDimension = read.of("TextureViewDimension");
    const multisampled = read.bool();
    const access = read.of("StorageTextureAccess");
    const format = read.of("TextureFormat");

    if (bufferType) {
        entry.buffer = { type: bufferType, hasDynamicOffset };
    } else if (samplerType) {
        entry.sampler = { type: samplerType };
    } else if (access) {
        entry.storageTexture = { access, format, viewDimension };
    } else if (sampleType) {
        entry.texture = { sampleType, viewDimension, multisampled };
    }

    return entry;
}

function groupEntry(read) {
    const binding = read.uint();
    const buffer = read.object();
    const offset = read.double();
    const size = read.double();
    const sampler = read.object();
    const view = read.object();
    return { binding, resource: buffer ? { buffer, offset, size } : sampler ?? view };
}

function vertexBuffer(read) {
    const arrayStride = read.double();
    const stepMode = read.of("VertexStepMode");
    const attributes = read.list(() => ({ format: read.of("VertexFormat"), offset: read.double(), shaderLocation: read.uint() }));
    // A slot nothing is bound at.
    return stepMode ? { arrayStride, stepMode, attributes } : null;
}

function colorTarget(read) {
    const format = read.of("TextureFormat");
    const isBlended = read.bool();
    const color = blend(read);
    const alpha = blend(read);
    const writeMask = read.uint();
    return format ? { format, blend: isBlended ? { color, alpha } : undefined, writeMask } : null;
}

function colorAttachment(read) {
    const view = read.object();
    const resolveTarget = read.object();
    const loadOp = read.of("LoadOp");
    const storeOp = read.of("StoreOp");
    const clearValue = { r: read.double(), g: read.double(), b: read.double(), a: read.double() };
    const depthSlice = read.uint();
    return view ? { view, resolveTarget, loadOp, storeOp, clearValue, depthSlice: depthSlice === 0xffffffff ? undefined : depthSlice } : null;
}

/** Neither aspect has a load or a store operation where it is only read: with one it is refused. */
function depthAttachment(read) {
    const view = read.object();
    const depthLoadOp = read.of("LoadOp");
    const depthStoreOp = read.of("StoreOp");
    const depthClearValue = read.float();
    const depthReadOnly = read.bool();
    const stencilLoadOp = read.of("LoadOp");
    const stencilStoreOp = read.of("StoreOp");
    const stencilClearValue = read.uint();
    const stencilReadOnly = read.bool();
    return {
        view,
        depthClearValue,
        depthReadOnly,
        stencilClearValue,
        stencilReadOnly,
        ...(depthReadOnly ? {} : { depthLoadOp, depthStoreOp }),
        ...(stencilReadOnly ? {} : { stencilLoadOp, stencilStoreOp })
    };
}

// ── The calls ───────────────────────────────────────────────────────────────────────────────
//
// WebGpuOperation's names, in its order: the first is 1. Each is given the reader, at its
// arguments, and the device. A `create…` call and the like begin with the number the object is to
// have; an entry of the table is dropped to release what it holds, which JavaScript then does.

/** Puts what `make` gives at the number read first. */
const makes = make => (read, gpu) => {
    const number = read.uint();
    gpu.objects[number] = undefined;
    gpu.objects[number] = make(read, gpu);
};

export const calls = {
    CreateBuffer: makes((read, { device }) => device.createBuffer({ size: read.double(), usage: read.uint(), label: read.text() })),

    CreateTexture: makes((read, { device }) => device.createTexture({
        format: read.of("TextureFormat"),
        size: extent(read),
        mipLevelCount: read.uint(),
        sampleCount: read.uint(),
        dimension: read.of("TextureDimension"),
        usage: read.uint(),
        viewFormats: formats(read),
        label: read.text()
    })),

    CreateTextureView: makes(read => read.object().createView({
        format: read.of("TextureFormat"),
        dimension: read.of("TextureViewDimension"),
        baseMipLevel: read.uint(),
        mipLevelCount: read.uint(),
        baseArrayLayer: read.uint(),
        arrayLayerCount: read.uint(),
        aspect: read.of("TextureAspect"),
        // 0 is all of the texture's.
        usage: read.uint(),
        label: read.text()
    })),

    CreateSampler: makes((read, { device }) => device.createSampler({
        addressModeU: read.of("AddressMode"),
        addressModeV: read.of("AddressMode"),
        addressModeW: read.of("AddressMode"),
        magFilter: read.of("FilterMode"),
        minFilter: read.of("FilterMode"),
        mipmapFilter: read.of("MipmapFilterMode"),
        lodMinClamp: read.float(),
        lodMaxClamp: read.float(),
        compare: read.of("CompareFunction"),
        maxAnisotropy: read.uint(),
        label: read.text()
    })),

    CreateShaderModule: makes((read, { device }) => device.createShaderModule({ code: read.text(), label: read.text() })),

    CreateBindGroupLayout: makes((read, { device }) => device.createBindGroupLayout({ entries: read.list(layoutEntry), label: read.text() })),

    CreatePipelineLayout: makes((read, { device }) => device.createPipelineLayout({ bindGroupLayouts: read.list(() => read.object()), label: read.text() })),

    CreateBindGroup: makes((read, { device }) => device.createBindGroup({ layout: read.object(), entries: read.list(groupEntry), label: read.text() })),

    CreateRenderPipeline: makes((read, { device }) => {
        const layout = read.object();
        const vertex = { module: read.object(), entryPoint: read.text(), buffers: read.list(vertexBuffer) };
        const fragment = { module: read.object(), entryPoint: read.text(), targets: read.list(colorTarget) };
        const primitive = {
            topology: read.of("PrimitiveTopology"),
            stripIndexFormat: read.of("IndexFormat"),
            frontFace: read.of("FrontFace"),
            cullMode: read.of("CullMode"),
            unclippedDepth: read.bool()
        };
        const depthStencil = read.bool() ? {
            format: read.of("TextureFormat"),
            depthWriteEnabled: read.bool(),
            depthCompare: read.of("CompareFunction"),
            stencilFront: face(read),
            stencilBack: face(read),
            stencilReadMask: read.uint(),
            stencilWriteMask: read.uint(),
            depthBias: read.int(),
            depthBiasSlopeScale: read.float(),
            depthBiasClamp: read.float()
        } : undefined;
        const multisample = { count: read.uint(), alphaToCoverageEnabled: read.bool() };
        const label = read.text();
        return device.createRenderPipeline({ layout, vertex, fragment: fragment.module ? fragment : undefined, primitive, depthStencil, multisample, label });
    }),

    CreateComputePipeline: makes((read, { device }) => device.createComputePipeline({
        layout: read.object(),
        compute: { module: read.object(), entryPoint: read.text() },
        label: read.text()
    })),

    CreateCommandEncoder: makes((read, { device }) => device.createCommandEncoder({ label: read.text() })),

    Release: (read, { objects }) => {
        const number = read.uint();
        const object = objects[number];
        objects[number] = undefined;

        // Its memory given back now, and not whenever the collector runs.
        if (read.bool()) {
            object?.destroy();
        }
    },

    Submit: (read, { device }) => device.queue.submit(read.list(() => read.object())),

    FinishCommandEncoder: (read, { objects }) => {
        const encoder = read.uint();
        const target = read.uint();
        const finished = objects[encoder].finish({ label: read.text() });
        objects[encoder] = undefined;
        objects[target] = finished;
    },

    ClearBuffer: read => read.object().clearBuffer(read.object(), read.double(), read.double()),

    CopyBufferToBuffer: read => read.object().copyBufferToBuffer(read.object(), read.double(), read.object(), read.double(), read.double()),

    CopyBufferToTexture: read => read.object().copyBufferToTexture(bufferPlace(read), texturePlace(read), extent(read)),

    CopyTextureToBuffer: read => read.object().copyTextureToBuffer(texturePlace(read), bufferPlace(read), extent(read)),

    CopyTextureToTexture: read => read.object().copyTextureToTexture(texturePlace(read), texturePlace(read), extent(read)),

    PushDebugGroup: read => read.object().pushDebugGroup(read.text()),

    PopDebugGroup: read => read.object().popDebugGroup(),

    InsertDebugMarker: read => read.object().insertDebugMarker(read.text()),

    BeginRenderPass: (read, { objects }) => {
        const encoder = read.object();
        const number = read.uint();
        const colorAttachments = read.list(colorAttachment);
        const depthStencilAttachment = read.bool() ? depthAttachment(read) : undefined;
        objects[number] = encoder.beginRenderPass({ colorAttachments, depthStencilAttachment, label: read.text() });
    },

    BeginComputePass: (read, { objects }) => {
        const encoder = read.object();
        const number = read.uint();
        objects[number] = encoder.beginComputePass({ label: read.text() });
    },

    EndPass: (read, { objects }) => {
        const number = read.uint();
        const pass = objects[number];
        objects[number] = undefined;
        pass.end();
    },

    SetPipeline: read => read.object().setPipeline(read.object()),

    SetBindGroup: read => read.object().setBindGroup(read.uint(), read.object(), read.list(() => read.uint())),

    SetVertexBuffer: read => read.object().setVertexBuffer(read.uint(), read.object(), read.double(), read.double()),

    SetIndexBuffer: read => read.object().setIndexBuffer(read.object(), read.of("IndexFormat"), read.double(), read.double()),

    SetViewport: read => read.object().setViewport(read.float(), read.float(), read.float(), read.float(), read.float(), read.float()),

    SetScissorRect: read => read.object().setScissorRect(read.uint(), read.uint(), read.uint(), read.uint()),

    SetBlendConstant: read => read.object().setBlendConstant({ r: read.double(), g: read.double(), b: read.double(), a: read.double() }),

    SetStencilReference: read => read.object().setStencilReference(read.uint()),

    Draw: read => read.object().draw(read.uint(), read.uint(), read.uint(), read.uint()),

    DrawIndexed: read => read.object().drawIndexed(read.uint(), read.uint(), read.uint(), read.int(), read.uint()),

    DrawIndirect: read => read.object().drawIndirect(read.object(), read.double()),

    DrawIndexedIndirect: read => read.object().drawIndexedIndirect(read.object(), read.double()),

    Dispatch: read => read.object().dispatchWorkgroups(read.uint(), read.uint(), read.uint()),

    DispatchIndirect: read => read.object().dispatchWorkgroupsIndirect(read.object(), read.double()),

    ConfigureSurface: (read, gpu) => {
        const { context, device } = gpu;
        const format = read.of("TextureFormat");
        const usage = read.uint();
        const width = read.uint();
        const height = read.uint();
        // WgpuCompositeAlphaMode.Premultiplied; a canvas has no other but opaque.
        const alphaMode = read.uint() === 2 ? "premultiplied" : "opaque";
        const viewFormats = formats(read);
        const { canvas } = context;

        // The size drawn at is the size the program was told: setting either, even to what it is,
        // clears the canvas.
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }

        context.configure({ device, format, usage, alphaMode, viewFormats });
        configured.set(context, gpu);
    },

    AcquireSurfaceTexture: makes((read, { context }) => context.getCurrentTexture())
};

const callList = Object.entries(calls);

// ── The device ──────────────────────────────────────────────────────────────────────────────

const pages = () => globalThis.navigator?.gpu;

/** Whether the browser has WebGPU. */
export function isAvailable() {
    return !!pages();
}

/**
 * Asks for an adapter and a device, and the canvas's context where `canvas` names one: the handle
 * platform-web.js gave it. `isFallback` asks for the browser's CPU renderer alone. `features` are the WgpuFeatureNames the device is made with where the
 * adapter has them. `opened` is told the device's number, or 0 and why there is none: the canvas
 * then has no context by it, and another kind can be taken.
 */
export function open(canvas, powerPreference, isFallback, features, opened) {
    openDevice(canvas, enums.PowerPreference[powerPreference], isFallback, features).then(device => opened(device, ""), error => opened(0, error?.message ?? String(error)));
}

async function openDevice(canvas, powerPreference, isFallback, features) {
    const adapter = await pages().requestAdapter({ powerPreference, forceFallbackAdapter: isFallback });

    if (!adapter && isFallback) {
        throw new Error("navigator.gpu.requestAdapter found no fallback adapter, which was asked for: this browser has no WebGPU on the CPU.");
    }

    if (!adapter) {
        throw new Error("navigator.gpu.requestAdapter found no adapter: the browser has WebGPU, and none of this machine's GPUs, or not with this driver, for it.");
    }

    // All the adapter has. A device asked for with no limits has the least the specification
    // allows, whatever the hardware could do.
    const requiredLimits = {};

    for (const name in adapter.limits) {
        if (typeof adapter.limits[name] === "number") {
            requiredLimits[name] = adapter.limits[name];
        }
    }

    const requiredFeatures = features.map(feature => enums.FeatureName[feature]).filter(feature => adapter.features.has(feature));
    let element = null;

    if (canvas) {
        element = globalThis.document.querySelector(`[data-platform-canvas="${canvas}"]`);

        if (!element) {
            throw new Error(`the page has no canvas of the handle ${canvas}.`);
        }
    }

    const device = await adapter.requestDevice({ requiredFeatures, requiredLimits });

    // Only now: a canvas keeps the kind of context it was first asked for.
    const context = element?.getContext("webgpu") ?? null;

    if (element && !context) {
        device.destroy();
        throw new Error("the canvas gave no webgpu context: it has one of another kind already.");
    }

    const gpu = { adapter, device, context, objects: [], errors: [], loss: null };

    // WebGPU has no return codes: what went wrong arrives here, some time after the call.
    device.addEventListener("uncapturederror", ({ error }) => report(gpu, error.message));

    device.lost.then(({ reason, message }) => {
        gpu.loss = message || reason || "the browser did not say why";
    });

    const number = nextDevice++;
    devices.set(number, gpu);
    return number;
}

/** What the browser says the adapter is, which is little. */
export function adapterName(device) {
    const { info } = devices.get(device).adapter;
    return info?.description || [info?.vendor, info?.architecture].filter(part => part).join(" ") || "WebGPU adapter";
}

/** Whether the adapter is a CPU's. */
export function isFallbackAdapter(device) {
    const { adapter } = devices.get(device);
    return !!(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
}

/** Writes the device's limits into a Float64Array, as `limitNames`; 0 for one it does not report. */
export function limits(device, values) {
    const reported = devices.get(device).device.limits;
    limitNames.forEach((name, index) => {
        if (index < values.length) {
            values[index] = reported[name] ?? 0;
        }
    });
}

/** Whether the device has a WgpuFeatureName. */
export function hasFeature(device, feature) {
    const name = enums.FeatureName[feature];
    return !!name && devices.get(device).device.features.has(name);
}

/** The WgpuTextureFormat the browser likes a canvas in. */
export function canvasFormat() {
    return formatNumber(pages().getPreferredCanvasFormat());
}

/**
 * Makes the calls of a stream, all of them. Null, or what the first that threw said: its
 * operation, and the browser's words. The console has each, but for a create... call's, which is
 * the caller's to tell.
 */
export function run(device, stream) {
    const gpu = devices.get(device);
    const read = new Reader(stream, gpu.objects);
    let failure = null;

    while (read.at < stream.length) {
        const [name, call] = callList[read.uint() - 1];
        const length = read.uint();
        const end = read.at + length;

        try {
            call(read, gpu);

            if (read.at !== end) {
                throw new Error(`its arguments are ${length} bytes, and ${read.at - end + length} were read`);
            }
        } catch (error) {
            const said = `${name}: ${error?.message ?? error}`;
            failure ??= said;

            if (!name.startsWith("Create")) {
                console.error("[web-gpu]", said);
            }

            read.at = end;
        }
    }

    return failure;
}

/**
 * Whether the canvas's texture is the object of that number still. The browser expires it as it
 * draws the page, and gives another from then on.
 */
export function isCurrentTexture(device, texture) {
    const gpu = devices.get(device);

    try {
        return !!gpu.context && gpu.context.getCurrentTexture() === gpu.objects[texture];
    } catch {
        return false;
    }
}

/** Writes bytes into a buffer, which copies them before it returns. */
export function writeBuffer(device, buffer, offset, data) {
    const gpu = devices.get(device);

    try {
        gpu.device.queue.writeBuffer(gpu.objects[buffer], offset, data);
    } catch (error) {
        report(gpu, `writeBuffer: ${error?.message ?? error}`);
    }
}

/**
 * Maps a buffer, copies `count` bytes out of it from `offset`, and unmaps it. `mapped` is told
 * later: the bytes, or null and why.
 */
export function mapBuffer(device, buffer, offset, count, mapped) {
    const source = devices.get(device).objects[buffer];
    const read = async () => {
        await source.mapAsync(1, offset, count);
        const bytes = new Uint8Array(source.getMappedRange(offset, count)).slice();
        source.unmap();
        return bytes;
    };
    read().then(bytes => mapped(bytes, ""), error => mapped(null, error?.message ?? String(error)));
}

/** The oldest error not taken yet, or null. */
export function takeError(device) {
    return devices.get(device).errors.shift() ?? null;
}

/** Why the device is lost, or null. */
export function lossReason(device) {
    return devices.get(device).loss;
}

/** Lets go of the canvas, the device and all that was made on it. */
export function close(device) {
    const gpu = devices.get(device);

    if (gpu) {
        devices.delete(device);

        if (gpu.context && configured.get(gpu.context) === gpu) {
            gpu.context.unconfigure();
        }

        gpu.device.destroy();
    }
}
