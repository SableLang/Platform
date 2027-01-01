// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The page's half of BrowserWebGpuHost
// (packages/graphics-webgpu-browser/src/BrowserWebGpuHost.sb): the functions a
// program built for the browser imports from `webGpu`, each web-gpu.js's
// export of the same name, given what the export takes.
//
//     import { load } from "./sable.mjs";
//     import { imports as platformImports } from "./browser-web-host.js";
//     import { imports as gpuImports } from "./browser-web-gpu-host.js";
//
//     const program = await load("game.wasm", {
//         imports: program => ({ ...platformImports(program), ...gpuImports(program) }),
//     });
//     program.main();
//
// Only numbers cross between a WebAssembly module and its page. Bytes cross
// as their address and count, read in the program's memory for the call
// alone; a string for the program is held here, and its count given, until
// the program copies it (`received`); the answer to `open` is the module's
// export `webGpuOpened`, and that to `mapBuffer` `webGpuMapped`.
//
// Nothing else is here: what an export does is web-gpu.js's, and tested
// there. tests/js/browser-web-gpu-host.test.mjs holds the names here, the
// exports and BrowserWebGpuHost.sb's imports equal.

import * as gpu from "./web-gpu.js";

const encoder = new TextEncoder();

/**
 * The imports of a program built with BrowserWebGpuHost, by module and name:
 * `{ webGpu: { … } }`, for the loader's `imports`. `program` is the loader's
 * Program: its memory and exports are read when a call is made. Spread it into
 * an object with the page's other imports to give them all.
 */
export function imports(program) {
    let held = new Uint8Array(0);

    const bytes = (address, count) => new Uint8Array(program.memory.buffer, address >>> 0, count);

    // A string for the program: held until `received` copies it.
    const hold = value => {
        if (value === null || value === undefined) {
            held = new Uint8Array(0);
            return -1;
        }

        held = encoder.encode(value);
        return held.length;
    };

    return {
        webGpu: {
            isAvailable: () => gpu.isAvailable(),
            open: (request, canvas, powerPreference, isFallback, address, count) =>
                gpu.open(canvas, powerPreference, isFallback !== 0, Array.from(new Uint32Array(program.memory.buffer, address >>> 0, count)), (device, reason) => program.exports.webGpuOpened(request, device, hold(reason))),
            adapterName: device => hold(gpu.adapterName(device)),
            isFallbackAdapter: device => gpu.isFallbackAdapter(device),
            limits: (device, address, count) => gpu.limits(device, new Float64Array(program.memory.buffer, address >>> 0, count)),
            hasFeature: (device, feature) => gpu.hasFeature(device, feature),
            canvasFormat: device => gpu.canvasFormat(device),
            run: (device, address, count) => hold(gpu.run(device, bytes(address, count))),
            isCurrentTexture: (device, texture) => gpu.isCurrentTexture(device, texture),
            writeBuffer: (device, buffer, offset, address, count) => gpu.writeBuffer(device, buffer, offset, bytes(address, count)),
            mapBuffer: (request, device, buffer, offset, count) =>
                gpu.mapBuffer(device, buffer, offset, count, (found, reason) => {
                    held = found ?? encoder.encode(reason);
                    program.exports.webGpuMapped(request, found ? 1 : 0, held.length);
                }),
            takeError: device => hold(gpu.takeError(device)),
            lossReason: device => hold(gpu.lossReason(device)),
            close: device => gpu.close(device),
            received: address => {
                bytes(address, held.length).set(held);
            }
        }
    };
}
