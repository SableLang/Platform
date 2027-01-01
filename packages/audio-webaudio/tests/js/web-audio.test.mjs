// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The browser half of audio-webaudio (www/web-audio.js), under Node against a
// stub of Web Audio: the block's deinterleaving, the microphone's ring, the
// queue, the silence before a gesture, the rate the browser grants, and
// letting go.
//
//     node packages/audio-webaudio/tests/js/web-audio.test.mjs
//
// The stub's clocks (the context's, the page's) and its timer move only when a
// test moves them. What a real browser does with it is browser-audio-page.mjs's.
// No network, no dependencies.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// ── The stub ─────────────────────────────────────────────────────────────────────────────────

let contexts = [];
let timers = new Map();
let nextTimer = 1;
let clock = 0;

/** What a browser's settings decide: changed by a test, put back before each. */
let browser;

class AudioBuffer {
    constructor(channels, frames, sampleRate) {
        this.length = frames;
        this.sampleRate = sampleRate;
        this.planes = Array.from({ length: channels }, () => new Float32Array(frames));
    }

    getChannelData(channel) {
        return this.planes[channel];
    }
}

class Node {
    constructor(kind) {
        this.kind = kind;
        this.outputs = [];
    }

    connect(target) { this.outputs.push(target); }
    disconnect() { this.outputs = []; }
}

class AudioContext {
    constructor(options) {
        if (options?.sampleRate && browser.refusesRates) {
            throw new Error("NotSupportedError");
        }

        if (browser.contextsLeft === 0) {
            throw new Error("too many contexts");
        }

        browser.contextsLeft--;
        this.sampleRate = options?.sampleRate ?? browser.hardwareRate;
        this.currentTime = 0;
        this.state = browser.allowsSound ? "running" : "suspended";
        this.destination = Object.assign(new Node("destination"), { channelCount: 2, maxChannelCount: browser.maxChannels });
        this.nodes = [];
        contexts.push(this);
    }

    /** The audio thread plays `frames` frames, and the nodes that are over say so. */
    play(frames) {
        if (this.state !== "running") {
            return;
        }

        this.frame = (this.frame ?? 0) + frames;
        this.currentTime = this.frame / this.sampleRate;

        for (const node of this.nodes.filter(node => !node.over && node.when + node.buffer.length / this.sampleRate <= this.currentTime)) {
            node.over = true;
            node.onended?.();
        }
    }

    createBuffer(channels, frames, sampleRate) {
        return new AudioBuffer(channels, frames, sampleRate);
    }

    createBufferSource() {
        const node = new Node("source");
        node.start = when => { node.when = when; this.nodes.push(node); };
        node.stop = () => { node.stopped = true; };
        return node;
    }

    createMediaStreamSource(stream) {
        if (browser.refusesMicrophoneRate || (browser.microphoneRate && browser.microphoneRate !== this.sampleRate)) {
            throw new Error("NotSupportedError");
        }

        this.microphone = new Node("microphone");
        this.microphone.stream = stream;
        return this.microphone;
    }

    createScriptProcessor(frames, inputs, outputs) {
        this.processor = Object.assign(new Node("processor"), { frames, heard: inputs, said: outputs, onaudioprocess: null });
        return this.processor;
    }

    resume() {
        if (browser.allowsSound) {
            this.state = "running";
            return Promise.resolve();
        }

        return Promise.reject(new Error("NotAllowedError"));
    }

    /** At once, or once a test says so (`browser.restsLate`). */
    suspend() {
        if (this.state === "closed") {
            return Promise.reject(new Error("InvalidStateError"));
        }

        if (!browser.restsLate) {
            this.state = "suspended";
            return Promise.resolve();
        }

        return new Promise(resolve => {
            this.rest = () => { this.state = "suspended"; resolve(); };
        });
    }

    close() {
        this.state = "closed";
        return browser.closes ? Promise.resolve() : undefined;
    }
}

/** The questions getUserMedia put to the person, with the answers a test gives. */
let questions = [];

function stream() {
    const track = { stopped: false, onended: null, stop() { this.stopped = true; } };
    return { track, getTracks: () => [track] };
}

Object.defineProperty(globalThis, "navigator", {
    value: {
        mediaDevices: {
            getUserMedia: constraints => new Promise((allow, refuse) => questions.push({ constraints, allow, refuse }))
        }
    },
    configurable: true,
    writable: true
});

globalThis.AudioContext = AudioContext;
Object.defineProperty(performance, "now", { value: () => clock, configurable: true });
globalThis.setInterval = (callback, period) => { timers.set(nextTimer, { callback, period }); return nextTimer++; };
globalThis.clearInterval = timer => timers.delete(timer);

/** Every timer that is set fires once. */
const tick = () => [...timers.values()].forEach(timer => timer.callback());

/** The promises that are settled are heard of. */
const settled = () => new Promise(done => setImmediate(done));

const here = dirname(fileURLToPath(import.meta.url));
const audio = await import(pathToFileURL(join(here, "../../www/web-audio.js")).href);

const rejections = [];
process.on("unhandledRejection", error => rejections.push(error));

beforeEach(() => {
    browser = { allowsSound: true, refusesRates: false, hardwareRate: 44100, contextsLeft: 100, refusesMicrophoneRate: false, microphoneRate: 0, closes: true, maxChannels: 2 };
    contexts = [];
    timers = new Map();
    questions = [];
    clock = 0;
});

/** An output of `blocks` blocks of `frames` mono frames, started: the samples count up. */
function started({ rate = 48000, frames = 4, blocks = 4 } = {}) {
    const handle = audio.create(rate, 1, frames, blocks);
    const output = { handle, context: contexts.at(-1), asked: [], next: 0 };

    audio.start(handle, count => {
        output.asked.push(count);

        for (let i = 0; i < count; i++) {
            audio.enqueue(handle, Float32Array.from({ length: frames }, () => output.next++));
        }
    });

    return output;
}

/** The frame each block was started at: whole, but for what dividing by the rate and back loses. */
const startFrames = context => context.nodes.map(node => {
    const frame = node.when * context.sampleRate;
    assert.ok(Math.abs(frame - Math.round(frame)) < 1e-6, `a block starts at frame ${frame}`);
    return Math.round(frame);
});

// ── The output ───────────────────────────────────────────────────────────────────────────────

test("a browser with no Web Audio says so, and opens nothing", () => {
    assert.equal(audio.isAvailable(), true);
    delete globalThis.AudioContext;

    try {
        assert.equal(audio.isAvailable(), false);
        assert.equal(audio.create(48000, 2, 480, 4), 0);
        assert.equal(audio.captureCreate(48000, 1, 4096), 0);

        // An old WebKit's name for it, whose resume and close return no promise.
        globalThis.webkitAudioContext = AudioContext;
        browser.closes = false;
        assert.equal(audio.isAvailable(), true);
        const handle = audio.create(48000, 2, 480, 4);
        assert.ok(handle > 0);
        audio.close(handle);
    } finally {
        globalThis.AudioContext = AudioContext;
        delete globalThis.webkitAudioContext;
    }
});

test("the rate asked for is granted, or the hardware's is, and said", () => {
    assert.equal(audio.sampleRate(audio.create(48000, 2, 480, 4)), 48000);
    browser.refusesRates = true;
    assert.equal(audio.sampleRate(audio.create(48000, 2, 480, 4)), 44100);
    assert.equal(audio.captureSampleRate(audio.captureCreate(48000, 1, 4096)), 44100);
});

test("a browser that makes no more contexts opens nothing", () => {
    browser.contextsLeft = 0;
    assert.equal(audio.create(48000, 2, 480, 4), 0);
    assert.equal(audio.captureCreate(48000, 1, 4096), 0);
});

test("a block is deinterleaved, and copied", () => {
    const handle = audio.create(48000, 2, 4, 2);
    const block = new Float32Array([1, -1, 2, -2, 3, -3, 4, -4]);
    let given = false;
    audio.start(handle, () => {
        if (!given) {
            given = true;
            audio.enqueue(handle, block);
            block.fill(9);
        }
    });
    tick();

    const [node] = contexts[0].nodes;
    assert.deepEqual([...node.buffer.getChannelData(0)], [1, 2, 3, 4]);
    assert.deepEqual([...node.buffer.getChannelData(1)], [-1, -2, -3, -4]);
    assert.equal(node.buffer.sampleRate, 48000);
    assert.deepEqual(node.outputs, [contexts[0].destination]);
});

test("an output that has them is given the channels of a surround, in their order", () => {
    browser.maxChannels = 6;
    const output = audio.create(48000, 6, 2, 2);
    const context = contexts.at(-1);
    assert.equal(audio.channels(output), 6);
    assert.equal(context.destination.channelCount, 6);
    audio.start(output, () => audio.enqueue(output, Float32Array.of(1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 15, 16)));
    tick();
    assert.deepEqual(context.nodes[0].buffer.planes.map(plane => [...plane]), [[1, 11], [2, 12], [3, 13], [4, 14], [5, 15], [6, 16]]);
});

test("more channels than it has, or than a layout is named for, are those of one that fits", () => {
    for (const [asked, most, granted] of [[1, 6, 1], [2, 6, 2], [6, 2, 2], [6, 4, 4], [5, 8, 4], [8, 8, 6], [3, 8, 2], [6, undefined, 2]]) {
        browser.maxChannels = most;
        const output = audio.create(48000, asked, 2, 2);
        assert.equal(audio.channels(output), granted, `${asked} of ${most}`);
        assert.equal(contexts.at(-1).destination.channelCount, Math.max(granted, 2));
    }

    assert.equal(audio.channels(99), 0);
});

test("the queue is filled a block ahead of now, each block where the last ends", () => {
    const output = started();
    assert.deepEqual(output.asked, [], "start returns before the pump is called");
    tick();
    assert.deepEqual(output.asked, [3]);
    assert.deepEqual(startFrames(output.context), [4, 8, 12]);
    tick();
    assert.deepEqual(output.asked, [3], "a full queue asks for nothing");
});

test("the queue is refilled as it plays, with no gap, no overlap and no underrun", () => {
    const output = started({ rate: 44100, frames: 441 });

    for (let i = 0; i < 1000; i++) {
        tick();
        output.context.play(220);
    }

    const at = startFrames(output.context);
    assert.ok(at.length > 490, `${at.length} blocks were scheduled`);
    at.forEach((frame, index) => assert.equal(frame, (index + 1) * 441));
    assert.equal(audio.underruns(output.handle), 0);

    // What was played is let go of, or a page that plays for hours holds them all: the four
    // queued, and the one the speaker is in the middle of.
    const held = output.context.nodes.filter(node => !node.over).length;
    assert.ok(held <= 5, `${held} blocks are held`);
    audio.stop(output.handle);
    assert.equal(output.context.nodes.filter(node => node.stopped).length, held);
});

test("a queue that ran dry is counted once, and begun again ahead of now", () => {
    const output = started();
    tick();
    output.context.play(100);
    tick();
    assert.equal(audio.underruns(output.handle), 1);
    assert.deepEqual(startFrames(output.context).slice(3), [104, 108, 112]);
    tick();
    assert.equal(audio.underruns(output.handle), 1);
});

test("starting is no underrun, however late the first tick is", () => {
    const handle = audio.create(48000, 1, 4, 4);
    audio.resume(handle);
    contexts[0].play(100);
    audio.start(handle, () => { });
    contexts[0].play(100);
    tick();
    assert.equal(audio.underruns(handle), 0);
});

test("the timer fires twice a block, and no faster than 4 ms", () => {
    started({ frames: 480 });
    assert.equal([...timers.values()][0].period, 5);
    timers.clear();
    started({ frames: 64 });
    assert.equal([...timers.values()][0].period, 4);
});

// ── The browser's leave to sound ─────────────────────────────────────────────────────────────

test("until a gesture the blocks are rendered when they are due, and thrown away", async () => {
    browser.allowsSound = false;
    const output = started({ frames: 480 });
    assert.equal(audio.isRunning(output.handle), false);
    tick();
    assert.deepEqual(output.asked, [], "no time has gone by");
    clock = 25;
    tick();
    assert.deepEqual(output.asked, [2]);
    clock = 30;
    tick();
    assert.deepEqual(output.asked, [2, 1], "the half block it owed is kept");
    assert.equal(output.context.nodes.length, 0, "nothing is scheduled");

    // The person clicks, and the program resumes.
    browser.allowsSound = true;
    audio.resume(output.handle);
    assert.equal(audio.isRunning(output.handle), true);
    tick();
    assert.deepEqual(output.asked, [2, 1, 3]);
    assert.equal(output.context.nodes[0].buffer.getChannelData(0)[0], 3 * 480, "the source goes on from where it was");
    assert.equal(audio.underruns(output.handle), 0);

    await settled();
    assert.deepEqual(rejections, [], "a resume the browser refused is no error in the console");
});

test("a context suspended as it plays keeps its queue, and goes on from it", () => {
    const output = started({ frames: 480 });
    tick();
    output.context.play(240);
    output.context.state = "interrupted";
    clock = 1000;
    tick();
    assert.deepEqual(output.asked, [3], "silence is counted from when it was first seen");
    clock = 1010;
    tick();
    assert.deepEqual(output.asked, [3, 1]);
    assert.equal(output.context.nodes.length, 3);

    audio.resume(output.handle);
    tick();
    assert.equal(audio.underruns(output.handle), 0);
    assert.deepEqual(startFrames(output.context), [480, 960, 1440, 1920]);
});

test("a page that slept is caught up by a second and no more", () => {
    browser.allowsSound = false;
    const output = started({ frames: 480 });
    clock = 3600000;
    tick();
    assert.deepEqual(output.asked, [100]);
    tick();
    assert.deepEqual(output.asked, [100]);
});

// ── Stopping, and letting go ─────────────────────────────────────────────────────────────────

test("a block longer than a second is rendered in silence when it is due", () => {
    browser.allowsSound = false;
    const output = started({ frames: 96000 });
    clock = 1500;
    tick();
    assert.deepEqual(output.asked, [], "none is due before its two seconds are by");
    clock = 2000;
    tick();
    assert.deepEqual(output.asked, [1]);
    clock = 3000;
    tick();
    clock = 4500;
    tick();
    assert.deepEqual(output.asked, [1, 1], "and the next two seconds later");
    clock = 60000;
    tick();
    assert.deepEqual(output.asked, [1, 1, 1], "a page that slept is caught up by a block and no more");
});

test("stop silences what is queued, and start begins afresh", () => {
    const output = started();
    tick();
    audio.stop(output.handle);
    assert.equal(timers.size, 0);
    assert.ok(output.context.nodes.every(node => node.stopped && node.outputs.length === 0));
    audio.enqueue(output.handle, new Float32Array(4));
    assert.equal(output.context.nodes.length, 3, "a block after the stop is not played");

    output.context.play(1000);
    let asked = 0;
    audio.start(output.handle, count => { asked += count; });
    tick();
    assert.equal(asked, 3);
    assert.equal(audio.underruns(output.handle), 0);
});

test("a second start does nothing", () => {
    const output = started();
    audio.start(output.handle, () => assert.fail("the second pump is not called"));
    assert.equal(timers.size, 1);
    tick();
    assert.deepEqual(output.asked, [3]);
});

test("a source that stops the output as it renders is asked no more", () => {
    const handle = audio.create(48000, 1, 4, 4);
    audio.start(handle, count => {
        audio.enqueue(handle, new Float32Array(4));
        audio.stop(handle);
        audio.enqueue(handle, new Float32Array(4));
    });
    tick();
    assert.equal(contexts[0].nodes.length, 1);
    assert.equal(contexts[0].nodes[0].stopped, true);
    assert.equal(timers.size, 0);
});

test("a program that stopped is not asked again", () => {
    const handle = audio.create(48000, 1, 4, 4);
    audio.start(handle, () => { throw new Error("unreachable executed"); });
    assert.throws(tick, /unreachable/);
    assert.equal(timers.size, 0);
});

test("close stops, closes the context, and forgets the handle", async () => {
    const output = started();
    tick();
    audio.close(output.handle);
    assert.equal(output.context.state, "closed");
    assert.equal(timers.size, 0);
    assert.ok(output.context.nodes.every(node => node.stopped));

    audio.close(output.handle);
    audio.resume(output.handle);
    audio.stop(output.handle);
    audio.start(output.handle, () => { });
    audio.enqueue(output.handle, new Float32Array(4));
    assert.equal(timers.size, 0);
    assert.equal(audio.isRunning(output.handle), false);
    assert.equal(audio.sampleRate(output.handle), 0);
    assert.equal(audio.underruns(output.handle), 0);
    await settled();
    assert.deepEqual(rejections, []);
});

// ── The microphone ───────────────────────────────────────────────────────────────────────────

/** A microphone, asked for and allowed. */
async function capturing({ channels = 1, buffered = 16, rate = 48000 } = {}) {
    const handle = audio.captureCreate(rate, channels, buffered);
    audio.captureStart(handle);
    const allowed = stream();
    questions.at(-1).allow(allowed);
    await settled();
    return { handle, context: contexts.at(-1), track: allowed.track };
}

/** The browser delivers `frames` frames: channel 0 counts up from `first`, channel 1 down. */
function deliver(context, frames, first = 1) {
    const inputBuffer = new AudioBuffer(2, frames);

    for (let frame = 0; frame < frames; frame++) {
        inputBuffer.planes[0][frame] = first + frame;
        inputBuffer.planes[1][frame] = -(first + frame);
    }

    context.processor.onaudioprocess({ inputBuffer });
}

test("a page that is not secure has no microphone", () => {
    const { mediaDevices } = navigator;
    delete navigator.mediaDevices;

    try {
        assert.equal(audio.captureIsAvailable(), false);
        assert.equal(audio.captureCreate(48000, 1, 4096), 0);
        assert.equal(contexts.length, 0, "no context is opened for nothing");
    } finally {
        navigator.mediaDevices = mediaDevices;
    }

    assert.equal(audio.captureIsAvailable(), true);
});

test("one channel is asked for as a voice", () => {
    audio.captureStart(audio.captureCreate(48000, 1, 64));
    assert.deepEqual(questions[0].constraints, { audio: true, video: false });
});

test("it runs once the person allows it, and not before", async () => {
    const handle = audio.captureCreate(48000, 2, 64);
    audio.captureStart(handle);
    audio.captureStart(handle);
    assert.equal(questions.length, 1, "asked once, while the answer is open");
    assert.deepEqual(questions[0].constraints, {
        audio: { channelCount: 2, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false
    });
    assert.equal(audio.captureIsRunning(handle), false);

    questions[0].allow(stream());
    await settled();
    assert.equal(audio.captureIsRunning(handle), true);
    audio.captureStart(handle);
    assert.equal(questions.length, 1, "nor again while it runs");

    const { microphone, processor, destination } = contexts[0];
    assert.deepEqual([processor.frames, processor.heard, processor.said], [2048, 2, 2]);
    assert.deepEqual(microphone.outputs, [processor]);
    assert.deepEqual(processor.outputs, [destination]);
});

test("what is delivered is read, interleaved, oldest first", async () => {
    const { handle, context } = await capturing({ channels: 2, buffered: 8 });
    assert.equal(audio.captureAvailable(handle), 0);
    deliver(context, 6);
    assert.equal(audio.captureAvailable(handle), 6);

    const some = new Float32Array(9);
    assert.equal(audio.captureRead(handle, some), 4, "whole frames alone");
    assert.deepEqual([...some], [1, -1, 2, -2, 3, -3, 4, -4, 0]);

    // Past the ring's end and round to its beginning.
    deliver(context, 6, 7);
    const rest = new Float32Array(32);
    assert.equal(audio.captureRead(handle, rest), 8);
    assert.deepEqual([...rest.subarray(0, 16)], [5, -5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10, 11, -11, 12, -12]);
    assert.equal(audio.captureRead(handle, rest), 0);
    assert.equal(audio.captureOverruns(handle), 0);
});

test("a reader that is late loses the newest, and is told how much", async () => {
    const { handle, context } = await capturing({ buffered: 8 });
    deliver(context, 6);
    deliver(context, 6, 7);
    assert.equal(audio.captureOverruns(handle), 4);
    const heard = new Float32Array(8);
    assert.equal(audio.captureRead(handle, heard), 8);
    assert.deepEqual([...heard], [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("refused, it is not running, and may be asked for again", async () => {
    const handle = audio.captureCreate(48000, 1, 16);
    audio.captureStart(handle);
    questions[0].refuse(new Error("NotAllowedError"));
    await settled();
    assert.equal(audio.captureIsRunning(handle), false);
    audio.captureStart(handle);
    assert.equal(questions.length, 2);
    assert.deepEqual(rejections, []);
});

test("stop lets the microphone go, and keeps what it heard", async () => {
    const { handle, context, track } = await capturing();
    deliver(context, 3);
    const { microphone, processor } = context;
    audio.captureStop(handle);
    assert.equal(track.stopped, true);
    assert.equal(audio.captureIsRunning(handle), false);
    assert.equal(processor.onaudioprocess, null);
    assert.equal(microphone.outputs.length, 0);
    assert.equal(audio.captureRead(handle, new Float32Array(16)), 3);
    audio.captureStart(handle);
    assert.equal(questions.length, 2, "and may be started again");
});

test("an answer that comes after a stop opens no microphone", async () => {
    const handle = audio.captureCreate(48000, 1, 16);
    audio.captureStart(handle);
    audio.captureStop(handle);
    audio.captureStart(handle);
    const [late, wanted] = [stream(), stream()];
    questions[0].allow(late);
    await settled();
    assert.equal(late.track.stopped, true);
    assert.equal(audio.captureIsRunning(handle), false);
    questions[1].allow(wanted);
    await settled();
    assert.equal(wanted.track.stopped, false);
    assert.equal(audio.captureIsRunning(handle), true);

    // A refusal says why, until the next start asks again.
    const denied = audio.captureCreate(48000, 1, 16);
    audio.captureStart(denied);
    assert.equal(audio.captureFailure(denied), "");
    questions[2].refuse(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    await settled();
    assert.equal(audio.captureFailure(denied), "NotAllowedError");
    audio.captureStart(denied);
    assert.equal(audio.captureFailure(denied), "");
    audio.captureClose(denied);
    assert.equal(audio.captureFailure(denied), "");

    // A refusal late the same way leaves the open question open.
    const other = audio.captureCreate(48000, 1, 16);
    audio.captureStart(other);
    audio.captureStop(other);
    audio.captureStart(other);
    questions[4].refuse(new Error("NotAllowedError"));
    await settled();
    assert.equal(audio.captureFailure(other), "");
    audio.captureStart(other);
    assert.equal(questions.length, 6);
});

test("a microphone that is unplugged stops, and one no context takes is let go", async () => {
    const { handle, track } = await capturing();
    assert.equal(audio.captureFailure(handle), "");
    track.onended();
    assert.equal(audio.captureIsRunning(handle), false);
    assert.equal(audio.captureFailure(handle), "Ended");

    browser.refusesMicrophoneRate = true;
    const refused = await capturing();
    assert.equal(audio.captureIsRunning(refused.handle), false);
    assert.equal(refused.track.stopped, true);
    assert.notEqual(audio.captureFailure(refused.handle), "");
    assert.deepEqual(rejections, []);
});

test("a microphone of another rate is heard through a context of its own, resampled", async () => {
    // Known by the track, or only by the browser's own rate.
    for (const says of [true, false]) {
        contexts = [];
        questions = [];
        browser.microphoneRate = browser.hardwareRate = 24000;
        const handle = audio.captureCreate(48000, 2, 64);
        audio.captureStart(handle);
        const allowed = stream();
        allowed.track.getSettings = () => (says ? { sampleRate: 24000 } : {});
        questions[0].allow(allowed);
        await settled();

        assert.deepEqual(contexts.map(context => [context.sampleRate, context.state]), [[48000, "closed"], [24000, "running"]]);
        assert.equal(audio.captureIsRunning(handle), true);
        assert.equal(audio.captureFailure(handle), "");
        assert.equal(audio.captureSampleRate(handle), 48000, "the format is what was granted");

        // Twice the frames, on the line between those heard, over two blocks.
        deliver(contexts[1], 2);
        deliver(contexts[1], 2, 3);
        assert.equal(audio.captureAvailable(handle), 7);
        const heard = new Float32Array(14);
        audio.captureRead(handle, heard);
        assert.deepEqual([...heard], [1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3, 3.5, -3.5, 4, -4]);

        // The same context the next time.
        audio.captureStop(handle);
        audio.captureStart(handle);
        questions[1].allow(stream());
        await settled();
        assert.equal(contexts.length, 2);
        assert.equal(audio.captureIsRunning(handle), true);
        audio.captureClose(handle);
    }
});

test("a microphone of a higher rate is averaged down, and no frame is lost between blocks", async () => {
    browser.microphoneRate = browser.hardwareRate = 40000;
    const { handle } = await capturing({ channels: 2, rate: 16000 });
    deliver(contexts.at(-1), 4);
    deliver(contexts.at(-1), 1, 5);
    assert.equal(audio.captureAvailable(handle), 2);
    const heard = new Float32Array(4);
    audio.captureRead(handle, heard);
    // Of 1 to 5, two and a half each.
    assert.ok(Math.abs(heard[0] - 1.8) < 1e-6 && Math.abs(heard[2] - 4.2) < 1e-6, String(heard));
});

test("a suspended microphone is not running, and starting it resumes it", async () => {
    const { handle, context } = await capturing();
    context.state = "suspended";
    assert.equal(audio.captureIsRunning(handle), false);
    audio.captureStart(handle);
    assert.equal(audio.captureIsRunning(handle), true);
    assert.equal(questions.length, 1);
});

test("close lets the microphone and its context go, an open question too", async () => {
    const { handle, context, track } = await capturing();
    audio.captureClose(handle);
    assert.equal(track.stopped, true);
    assert.equal(context.state, "closed");

    const asking = audio.captureCreate(48000, 1, 16);
    audio.captureStart(asking);
    audio.captureClose(asking);
    const late = stream();
    questions.at(-1).allow(late);
    await settled();
    assert.equal(late.track.stopped, true);

    audio.captureClose(handle);
    audio.captureStart(handle);
    audio.captureStop(handle);
    assert.equal(audio.captureIsRunning(handle), false);
    assert.equal(audio.captureAvailable(handle), 0);
    assert.equal(audio.captureOverruns(handle), 0);
    assert.equal(audio.captureSampleRate(handle), 0);
    assert.equal(audio.captureRead(handle, new Float32Array(4)), 0);
});

test("a stop rests the context, and a start wakes it", async () => {
    const output = started({ frames: 480 });
    audio.stop(output.handle);
    assert.equal(output.context.state, "suspended");
    audio.start(output.handle, () => { });
    await settled();
    assert.equal(output.context.state, "running");

    const { handle, context } = await capturing();
    audio.captureStop(handle);
    assert.equal(context.state, "suspended");
    audio.captureStart(handle);
    assert.equal(context.state, "running");
    assert.deepEqual(rejections, []);
});

test("a start right after a stop ends up running, whichever is over first", async () => {
    browser.restsLate = true;
    const output = started({ frames: 480 });
    audio.stop(output.handle);
    audio.start(output.handle, () => { });
    output.context.rest();
    await settled();
    assert.equal(output.context.state, "running");

    const { handle, context } = await capturing();
    audio.captureStop(handle);
    audio.captureStart(handle);
    context.rest();
    await settled();
    assert.equal(context.state, "running");
    browser.restsLate = false;
});

test("nothing is thrown away while a rested context wakes", () => {
    const output = started({ frames: 480 });
    audio.stop(output.handle);
    let asked = 0;
    audio.start(output.handle, count => { asked += count; });
    output.context.state = "suspended";
    clock += 100;
    tick();
    assert.equal(asked, 0);
    clock += 1000;
    tick();
    clock += 10;
    tick();
    assert.equal(asked, 1, "one that does not wake is a browser that allows no sound");
});

test("nothing is thrown away where it is stopped again before it woke", () => {
    const output = started({ frames: 480 });
    let asked = 0;

    for (let turn = 0; turn < 2; turn++) {
        audio.stop(output.handle);
        audio.start(output.handle, count => { asked += count; });
        output.context.state = "suspended";
    }

    clock += 100;
    tick();
    assert.equal(asked, 0);
    clock += 1000;
    tick();
    clock += 10;
    tick();
    assert.equal(asked, 1);
});

// ── The microphone through a worklet ─────────────────────────────────────────────────────────

/** The audio thread: the script it was given, run with the little of its scope the script names. */
class AudioThread {
    constructor() { this.processors = {}; }

    async addModule(url) {
        if (this.refuses) {
            throw new Error("AbortError");
        }

        const source = await (await fetch(url)).text();
        new Function("registerProcessor", "AudioWorkletProcessor", source)(
            (name, processor) => { this.processors[name] = processor; },
            class { constructor() { this.port = { postMessage: (block, given) => { this.said.push({ block, given }); } }; this.said = []; } });
    }
}

/** A microphone whose context has a worklet, once its script is loaded. */
async function hearing({ channels = 1, buffered = 4096, refuses = false } = {}) {
    globalThis.AudioWorkletNode = class extends Node {
        constructor(context, name, options) {
            super("worklet");
            this.options = options;
            this.port = { onmessage: null, postMessage: data => this.thread.port.onmessage({ data }) };
            this.thread = new context.audioWorklet.processors[name](options);
            context.processor = this;
        }

        /** The browser hears blocks of 128 frames, and the page gets the messages when it is free. */
        hear(blocks, first = 1) {
            for (let block = 0; block < blocks; block++) {
                const planes = Array.from({ length: this.options.channelCount }, (_, channel) =>
                    Float32Array.from({ length: 128 }, (_, frame) => (channel ? -1 : 1) * (first + block * 128 + frame)));
                assert.equal(this.thread.process([planes]), true);
            }

            return this.said();
        }

        /** What the audio thread posted, which the page gets once it is free. */
        said() {
            const waiting = this.thread.said.splice(0);
            return () => waiting.forEach(({ block }) => this.port.onmessage?.({ data: block }));
        }
    };

    const handle = audio.captureCreate(48000, channels, buffered);
    const context = contexts.at(-1);
    context.audioWorklet = Object.assign(new AudioThread(), { refuses });
    audio.captureStart(handle);
    const allowed = stream();
    questions.at(-1).allow(allowed);

    for (let turn = 0; turn < 20 && !context.processor; turn++) {
        await new Promise(resolve => setImmediate(resolve));
    }

    return { handle, context, track: allowed.track };
}

test("what is heard while the page is busy comes when it is free", async () => {
    const { handle, context } = await hearing();
    assert.equal(audio.captureIsRunning(handle), true);

    // 200 ms: 75 blocks, of which the last three make no whole message yet.
    const free = context.processor.hear(75);
    assert.equal(audio.captureAvailable(handle), 0);
    free();
    assert.equal(audio.captureOverruns(handle), 9216 - 4096, "what the ring has no room for is counted");
    const samples = new Float32Array(4096);
    assert.equal(audio.captureRead(handle, samples), 4096);
    assert.deepEqual([samples[0], samples[4095]], [1, 4096]);
    context.processor.hear(1, 9601)();
    assert.deepEqual([audio.captureRead(handle, samples), samples[0], samples[511]], [512, 9217, 9728], "…and none of a block is lost between messages");
    audio.captureClose(handle);
});

test("two channels are interleaved on the way, and their blocks given and not copied", async () => {
    const { handle, context } = await hearing({ channels: 2 });
    const { thread } = context.processor;
    const free = context.processor.hear(4);
    free();
    const samples = new Float32Array(4);
    audio.captureRead(handle, samples);
    assert.deepEqual([...samples], [1, -1, 2, -2]);
    thread.process([[new Float32Array(512), new Float32Array(512)]]);
    assert.equal(thread.said[0].given[0], thread.said[0].block.buffer);
    assert.equal(thread.process([[]]), true, "nothing plugged in is heard as nothing");
    audio.captureClose(handle);
});

test("what was heard before a stop is read after it", async () => {
    const { handle, context } = await hearing();
    const { processor } = context;
    const samples = new Float32Array(4096);

    // Three blocks make no whole message.
    processor.hear(3)();
    assert.equal(audio.captureAvailable(handle), 0);
    audio.captureStop(handle);
    assert.equal(audio.captureIsRunning(handle), false);
    assert.equal(processor.thread.process([[new Float32Array(128)]]), false, "the audio thread is done with it");
    processor.said()();
    assert.deepEqual([audio.captureRead(handle, samples), samples[0], samples[383]], [384, 1, 384]);
    assert.equal(processor.port.onmessage, null);
    audio.captureClose(handle);
});

test("messages that waited as it was stopped are taken, and none once it is closed", async () => {
    const { handle, context } = await hearing();
    const { processor } = context;
    const waiting = processor.hear(5);
    audio.captureStop(handle);
    waiting();
    processor.said()();
    assert.equal(audio.captureAvailable(handle), 640);
    assert.equal(audio.captureOverruns(handle), 0);
    audio.captureClose(handle);

    const closed = await hearing();
    const late = closed.context.processor.hear(5);
    const { port } = closed.context.processor;
    audio.captureClose(closed.handle);
    late();
    assert.equal(port.onmessage, null);
});

test("a page that may not load the worklet's script has the old node", async () => {
    const { handle, context } = await hearing({ refuses: true });
    assert.equal(context.processor.kind ?? "processor", "processor");
    deliver(context, 4);
    assert.equal(audio.captureAvailable(handle), 4);
    audio.captureClose(handle);
    delete globalThis.AudioWorkletNode;
});

// ── At rest, and heard whole ─────────────────────────────────────────────────────────────────

test("a context rests while nothing uses it", async () => {
    const handle = audio.create(48000, 1, 480, 4);
    const [output] = contexts;
    assert.equal(output.state, "suspended", "opened");
    audio.resume(handle);
    assert.equal(output.state, "running", "a click reaches the browser");
    await settled();
    assert.equal(output.state, "suspended", "and it rests again");
    audio.start(handle, () => { });
    audio.stop(handle);
    audio.resume(handle);
    await settled();
    assert.equal(output.state, "suspended", "stopped");
    audio.resume(handle);
    audio.start(handle, () => { });
    await settled();
    assert.equal(output.state, "running", "started right after a click");
    audio.resume(handle);
    audio.close(handle);
    await settled();
    assert.equal(output.state, "closed");

    const microphone = audio.captureCreate(48000, 1, 64);
    const heard = contexts.at(-1);
    assert.equal(heard.state, "suspended", "a microphone opened");
    audio.captureStart(microphone);
    questions.at(-1).refuse(new Error("NotAllowedError"));
    await settled();
    assert.equal(heard.state, "suspended", "and refused");
    assert.deepEqual(rejections, []);
});

test("the shortest queue that is granted does not run dry", () => {
    // As WebAudioBackend grants them at 48 kHz, played 128 frames at a time.
    for (const [frames, blocks] of [[64, 8], [128, 4], [256, 3], [480, 2]]) {
        timers.clear();
        const output = started({ frames, blocks });
        const { period } = [...timers.values()][0];
        let played = 0;

        for (let turn = 1; turn <= 2500; turn++) {
            tick();
            const now = Math.floor((turn * period * 48) / 128) * 128;
            output.context.play(now - played);
            played = now;
        }

        assert.equal(audio.underruns(output.handle), 0, `${blocks} of ${frames}`);
    }
});

test("a delivery resampled up is half of the ring at most", async () => {
    for (const [rate, frames] of [[48000, 2048], [16000, 512], [8000, 256]]) {
        browser.microphoneRate = browser.hardwareRate = rate;
        const { handle, context } = await capturing({ buffered: 4096 });
        assert.equal(context.processor.frames, frames);
        const samples = new Float32Array(4096);

        for (let turn = 0; turn < 10; turn++) {
            deliver(context, frames);
            deliver(context, frames);
            audio.captureRead(handle, samples);
        }

        assert.equal(audio.captureOverruns(handle), 0, `at ${rate} Hz`);
        audio.captureClose(handle);
    }
});

test("a microphone started again hears nothing of the session before", async () => {
    for (const [heard, granted] of [[24000, 48000], [16000, 48000], [48000, 16000], [44100, 16000], [48000, 48000]]) {
        browser.microphoneRate = browser.hardwareRate = heard;
        const { handle, context } = await capturing({ buffered: 64, rate: granted });
        const session = value => {
            const inputBuffer = new AudioBuffer(1, 10);
            inputBuffer.planes[0].fill(value);
            context.processor.onaudioprocess({ inputBuffer });
            const samples = new Float32Array(64);
            return samples.subarray(0, audio.captureRead(handle, samples));
        };

        assert.ok(session(1).every(sample => Math.abs(sample - 1) < 1e-6));
        audio.captureStop(handle);
        audio.captureStart(handle);
        questions.at(-1).allow(stream());
        await settled();
        const second = session(-1);
        assert.ok(second.length > 0 && second.every(sample => Math.abs(sample + 1) < 1e-6), `${heard} to ${granted}: ${second}`);
        audio.captureClose(handle);
    }
});
