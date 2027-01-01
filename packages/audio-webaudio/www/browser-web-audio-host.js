// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The page's half of BrowserWebAudioHost
// (packages/audio-webaudio/src/BrowserWebAudioHost.sb): the functions a
// program built for the browser imports from `webAudio`, each web-audio.js's
// export of the same name, given what the export takes.
//
//     import { load } from "./sable.mjs";
//     import { imports } from "./browser-web-audio-host.js";
//
//     const program = await load("game.wasm", { imports: program => imports(program) });
//     program.main();
//
// Only numbers cross between a WebAssembly module and its page. Samples cross
// as their address and count, and the export reads or writes them through a
// Float32Array over the program's memory there, made for the call alone (the
// memory's buffer is replaced when it grows); the timer's pump is the module's
// export `webAudioPump`.
//
// Nothing else is here: what an export does is web-audio.js's, and tested
// there. tests/js/browser-web-audio-host.test.mjs holds the names here, the
// exports and BrowserWebAudioHost.sb's imports equal.

import * as audio from "./web-audio.js";

/**
 * The imports of a program built with BrowserWebAudioHost, by module and name:
 * `{ webAudio: { … } }`, for the loader's `imports`. `program` is the loader's
 * Program: its memory and exports are read when a call is made. Spread it into
 * an object with the page's other imports (platform-web's, its own `env`) to
 * give them all.
 */
export function imports(program) {
    const floats = (address, count) => new Float32Array(program.memory.buffer, address >>> 0, count);

    return {
        webAudio: {
            isAvailable: () => audio.isAvailable(),
            create: (sampleRate, channels, blockFrames, blockCount) => audio.create(sampleRate, channels, blockFrames, blockCount),
            sampleRate: output => audio.sampleRate(output),
            channels: output => audio.channels(output),
            isRunning: output => audio.isRunning(output),
            underruns: output => audio.underruns(output),
            resume: output => audio.resume(output),
            start: output => audio.start(output, blocks => program.exports.webAudioPump(output, blocks)),
            enqueue: (output, address, count) => audio.enqueue(output, floats(address, count)),
            stop: output => audio.stop(output),
            close: output => audio.close(output),
            captureIsAvailable: () => audio.captureIsAvailable(),
            captureCreate: (sampleRate, channels, bufferedFrames) => audio.captureCreate(sampleRate, channels, bufferedFrames),
            captureSampleRate: microphone => audio.captureSampleRate(microphone),
            captureIsRunning: microphone => audio.captureIsRunning(microphone),
            captureFailure: microphone => {
                // A number, as a string does not cross: its place in the list
                // BrowserWebAudioHost.failures, and after it for any other.
                const failures = ["", "NotAllowedError", "NotFoundError", "NotReadableError", "OverconstrainedError", "SecurityError", "AbortError", "Ended"];
                const at = failures.indexOf(audio.captureFailure(microphone));
                return at < 0 ? failures.length : at;
            },
            captureAvailable: microphone => audio.captureAvailable(microphone),
            captureOverruns: microphone => audio.captureOverruns(microphone),
            captureStart: microphone => audio.captureStart(microphone),
            captureRead: (microphone, address, count) => audio.captureRead(microphone, floats(address, count)),
            captureStop: microphone => audio.captureStop(microphone),
            captureClose: microphone => audio.captureClose(microphone)
        }
    };
}
