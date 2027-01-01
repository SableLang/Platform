// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The browser half of audio-webaudio.
//
// The mix is made in software, so none of Web Audio's graph is used: no
// PannerNode, no ConvolverNode, no gain automation. What arrives here is
// finished interleaved frames, and the whole job is to get them to the
// speakers at the right time.
//
// The mechanism is a scheduled queue of AudioBufferSourceNodes, which works in
// every browser without SharedArrayBuffer, without cross-origin isolation
// headers and without threads. An AudioWorklet would be lower latency and
// would need all three, because the worklet runs on the audio thread and
// cannot call into a single-threaded program to ask for the next block. The
// microphone, which only hands over what it heard, has one.
//
// The cost is latency: a block cannot be scheduled later than "now", so the
// queue has to run ahead. Four blocks of 480 frames at 48 kHz is 40 ms.
//
// Time is counted in whole frames and not in seconds: a block starts on the
// frame the one before it ends on, where sums of seconds would drift off the
// frame and have the browser interpolate between samples.
//
// Nothing here knows of WebAssembly: samples are Float32Arrays, and the pump a
// function. browser-web-audio-host.js is what stands between this and a
// program.

const outputs = new Map();
let nextOutput = 1;

const contextConstructor = () => globalThis.AudioContext || globalThis.webkitAudioContext;

/** An AudioContext at `sampleRate` if the browser will, else at its own rate, else null. */
function openContext(sampleRate) {
    const Constructor = contextConstructor();

    if (!Constructor) {
        return null;
    }

    try {
        // Safari refuses rates it does not like rather than resampling, so a
        // rate is a request: the fallback is whatever the hardware runs at,
        // which the caller reads back through sampleRate().
        return new Constructor({ sampleRate });
    } catch {
        // Below, without one.
    }

    try {
        return new Constructor();
    } catch {
        // A browser makes only so many of them.
        return null;
    }
}

/**
 * Lets a promise of the context's go. What it would say is what the context's
 * state says (a resume the browser did not allow, a close of one closed), and
 * a rejection nobody takes is an error in the page's console. An old WebKit
 * returns no promise.
 */
function letGo(promise) {
    Promise.resolve(promise).catch(() => { });
}

/**
 * Rests a context nothing plays through or listens to: a running one goes on
 * rendering silence. A start right after may find it not yet at rest, and its
 * resume may be over first, so one that is wanted again is resumed once it is.
 */
function rest(context, isWanted) {
    Promise.resolve(context.suspend()).then(() => {
        if (isWanted()) {
            letGo(context.resume());
        }
    }, () => { });
}

/** Whether this browser has Web Audio at all. */
export function isAvailable() {
    return !!contextConstructor();
}

/** Rests an output's context while it has no timer. */
function restOutput(state) {
    // One that is still waking is one that was rested.
    state.rested ||= state.context.state === "running" || performance.now() < state.wakingUntil;
    rest(state.context, () => state.timer !== null);
}

/**
 * Has an output take up to `channels`, and says how many it does. A context's
 * has two until it is told of more, which it takes up to what the system's has.
 * Of those the layouts that Web Audio names alone: four, and six.
 */
function widen(destination, channels) {
    const most = Math.min(channels, destination.maxChannelCount ?? 2);
    const granted = [6, 4].find(count => count <= most);

    if (!granted) {
        return Math.min(channels, 2);
    }

    try {
        destination.channelCount = granted;
        return granted;
    } catch {
        return 2;
    }
}

/**
 * Opens an AudioContext, stopped. Returns a handle, or 0 if the browser opened
 * none. How many channels its blocks are to have is what channels() says.
 */
export function create(sampleRate, channels, blockFrames, blockCount) {
    const context = openContext(sampleRate);

    if (!context) {
        return 0;
    }

    const handle = nextOutput++;
    const state = {
        context,
        channels: widen(context.destination, channels),
        blockFrames,
        blockCount,
        // The frame the next block starts on, in the context's time.
        nextFrame: 0,
        // Whether anything was queued since the start: before that a queue
        // behind the speaker is not one that ran dry.
        primed: false,
        // While the browser allows no sound: when, by the page's clock, the
        // next silent block begins; null while it does.
        silentFrom: null,
        // Until when, by the page's clock, a running context that was rested is
        // given to wake, with nothing rendered to be thrown away meanwhile.
        wakingUntil: 0,
        rested: false,
        underruns: 0,
        timer: null,
        scheduled: []
    };

    outputs.set(handle, state);
    restOutput(state);
    return handle;
}

export function sampleRate(handle) {
    const state = outputs.get(handle);
    return state ? Math.round(state.context.sampleRate) : 0;
}

export function channels(handle) {
    return outputs.get(handle)?.channels ?? 0;
}

export function isRunning(handle) {
    const state = outputs.get(handle);
    return !!state && state.context.state === "running";
}

export function underruns(handle) {
    const state = outputs.get(handle);
    return state ? state.underruns : 0;
}

/**
 * Resumes the context. A browser starts it suspended until a user gesture. One
 * that is stopped is resumed too, as Safari lets it sound from then on, and
 * rested again.
 */
export function resume(handle) {
    const state = outputs.get(handle);

    if (state) {
        Promise.resolve(state.context.resume()).then(() => {
            if (state.timer === null && state.context.state !== "closed") {
                restOutput(state);
            }
        }, () => { });
    }
}

/**
 * Starts the timer. `pump(count)` renders `count` blocks and calls enqueue()
 * with each of them.
 */
export function start(handle, pump) {
    const state = outputs.get(handle);

    if (!state || state.timer !== null) {
        return;
    }

    letGo(state.context.resume());
    state.nextFrame = 0;
    state.primed = false;
    state.silentFrom = performance.now();
    state.wakingUntil = state.rested ? state.silentFrom + 1000 : 0;
    state.rested = false;

    // Half a block, so the timer fires at least twice inside every block it has
    // to fill. A background tab's is throttled hard, which is when an underrun
    // does not matter, and the queue catches up on the next tick.
    const period = Math.max(4, (state.blockFrames * 500) / state.context.sampleRate);

    state.timer = setInterval(() => {
        try {
            if (!isRunning(handle) && performance.now() < state.wakingUntil) {
                state.silentFrom = null;
                return;
            }

            const due = isRunning(handle) ? dueToSound(state) : dueInSilence(state);

            if (due > 0) {
                pump(due);
            }
        } catch (error) {
            // A program that stopped cannot be asked again: say so once, not
            // at every tick.
            stop(handle);
            throw error;
        }
    }, period);
}

/** How many blocks bring the queue back to its length. */
function dueToSound(state) {
    const now = Math.round(state.context.currentTime * state.context.sampleRate);
    state.silentFrom = null;

    if (state.nextFrame <= now) {
        // Nothing is queued. Unless that is because nothing was yet, the
        // speakers ran dry.
        if (state.primed) {
            state.underruns++;
        }

        // A block ahead of now, not at it: the audio thread is past `now` by
        // the time it hears of a node, plays a late one whole, and so would
        // play its end over the next one's beginning.
        state.nextFrame = now + state.blockFrames;
    }

    state.primed = true;
    return Math.ceil((now + state.blockFrames * state.blockCount - state.nextFrame) / state.blockFrames);
}

/**
 * How many blocks would have been played, by the page's clock, since the last
 * tick. A suspended context's own clock stands still, and a source nobody asks
 * would stand still with it: a sound that was started before the first click
 * would never finish. So the blocks are rendered when they are due, and
 * enqueue() throws them away.
 */
function dueInSilence(state) {
    const now = performance.now();
    const block = (state.blockFrames * 1000) / state.context.sampleRate;

    // The page may have been asleep: a second is caught up on, not the night.
    // Or a block, where that is longer, or none would ever be due.
    const owed = Math.min(now - (state.silentFrom ?? now), Math.max(1000, block));
    const due = Math.floor(owed / block);
    state.silentFrom = now - owed + due * block;
    return due;
}

/** Stops the timer, and what was scheduled, and rests the context. */
export function stop(handle) {
    const state = outputs.get(handle);

    if (!state) {
        return;
    }

    if (state.timer !== null) {
        clearInterval(state.timer);
        state.timer = null;
        restOutput(state);
    }

    for (const node of state.scheduled.splice(0)) {
        node.onended = null;
        node.stop();
        node.disconnect();
    }
}

/**
 * Takes one interleaved block and schedules it at the end of the queue.
 *
 * `samples` is a view of the program's memory, good for this call alone; it is
 * copied into the AudioBuffer before this returns.
 */
export function enqueue(handle, samples) {
    const state = outputs.get(handle);

    // Stopped, by what rendered this block perhaps; or silent, and the block
    // had its time.
    if (!state || state.timer === null || state.silentFrom !== null) {
        return;
    }

    const { context, channels } = state;
    const frames = Math.floor(samples.length / channels);
    const buffer = context.createBuffer(channels, frames, context.sampleRate);

    // Deinterleave: Web Audio is the one audio API here that wants planar.
    for (let channel = 0; channel < channels; channel++) {
        const target = buffer.getChannelData(channel);

        for (let frame = 0; frame < frames; frame++) {
            target[frame] = samples[frame * channels + channel];
        }
    }

    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    node.onended = () => {
        const index = state.scheduled.indexOf(node);

        if (index >= 0) {
            state.scheduled.splice(index, 1);
        }
    };

    node.start(state.nextFrame / context.sampleRate);
    state.scheduled.push(node);
    state.nextFrame += frames;
}

/** Stops, and closes the context. */
export function close(handle) {
    const state = outputs.get(handle);

    if (state) {
        stop(handle);
        outputs.delete(handle);
        letGo(state.context.close());
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Capture.
//
// getUserMedia is asynchronous and gated on a permission prompt, so
// captureStart returns before anything is running and captureIsRunning is what
// says whether it did. A caller that treats "no audio yet" as a failure will
// be wrong on exactly the platform where the delay is longest.
//
// An AudioWorklet copies what is heard and posts it to the page, a block at a
// time: messages wait while the page is busy, so a slow frame delays sound and
// loses none. It shares no memory and calls nothing, so it needs neither
// isolation headers nor threads. A browser that has none, or a page whose
// policy (CSP) runs no script from a blob, is read by a ScriptProcessorNode,
// which is deprecated and may drop what it cannot deliver while the page is busy,
// uncounted.

const captures = new Map();
let nextCapture = 1;

// How many frames the browser delivers at a time without a worklet, at most:
// about 43 ms at 48 kHz.
// Smaller buffers are permitted, and are where a ScriptProcessorNode starts
// glitching on a busy page's thread.
const captureFrames = 2048;

// How many the worklet posts at a time: 11 ms at 48 kHz, four of the blocks the
// browser gives it.
const workletFrames = 512;

// The worklet's own script, on the audio thread. It says nothing to the
// speakers: its output is left as it comes, silent.
const workletSource = `registerProcessor("platform-capture", class extends AudioWorkletProcessor {
    constructor(options) {
        super();
        this.channels = options.processorOptions.channels;
        this.size = options.processorOptions.frames * this.channels;
        this.block = new Float32Array(this.size);
        this.filled = 0;
        this.isEnded = false;

        // Asked to stop: what is no whole message yet is one too, and null
        // says that there is nothing after it.
        this.port.onmessage = () => {
            this.isEnded = true;

            if (this.filled > 0) {
                const rest = this.block.slice(0, this.filled);
                this.port.postMessage(rest, [rest.buffer]);
            }

            this.port.postMessage(null);
        };
    }

    process([input]) {
        if (this.isEnded) {
            return false;
        }

        const frames = input[0]?.length ?? 0;

        for (let frame = 0; frame < frames; frame++) {
            for (let channel = 0; channel < this.channels; channel++) {
                this.block[this.filled++] = input[channel][frame];
            }

            if (this.filled === this.size) {
                this.port.postMessage(this.block, [this.block.buffer]);
                this.block = new Float32Array(this.size);
                this.filled = 0;
            }
        }

        return true;
    }
});`;

/** Whether this browser lets this page ask for a microphone: a secure page's alone. */
export function captureIsAvailable() {
    return !!globalThis.navigator?.mediaDevices?.getUserMedia;
}

/** Opens a capture slot, stopped. Returns a handle, or 0 if the browser opened no context. */
export function captureCreate(sampleRate, channels, bufferedFrames) {
    const context = captureIsAvailable() ? openContext(sampleRate) : null;

    if (!context) {
        return 0;
    }

    const handle = nextCapture++;
    const state = {
        context,
        // What the program was granted. The context may come to run at another
        // rate (`listen`), and what it hears is resampled to this one.
        rate: context.sampleRate,
        resample: null,
        channels,
        // Interleaved, like everything else that crosses.
        ring: new Float32Array(bufferedFrames * channels),
        read: 0,
        written: 0,
        overruns: 0,
        // The question to the person that is open, if one is: an answer to any
        // other comes after a stop, and is not wanted.
        request: null,
        // Why there is no microphone, by the browser's name for it.
        failure: "",
        stream: null,
        source: null,
        processor: null,
        // The worklets asked to stop, whose last messages are on their way.
        ending: new Set(),
        // Whether the context has the worklet's script: a promise, once asked.
        worklet: null
    };

    captures.set(handle, state);
    restCapture(state);
    return handle;
}

export function captureSampleRate(handle) {
    const state = captures.get(handle);
    return state ? Math.round(state.rate) : 0;
}

export function captureIsRunning(handle) {
    const state = captures.get(handle);
    return !!state && state.processor !== null && state.context.state === "running";
}

export function captureFailure(handle) {
    return captures.get(handle)?.failure ?? "";
}

export function captureAvailable(handle) {
    const state = captures.get(handle);
    return state ? (state.written - state.read) / state.channels : 0;
}

export function captureOverruns(handle) {
    const state = captures.get(handle);
    return state ? state.overruns : 0;
}

/** Stops a stream's tracks, which is what puts the browser's microphone light out. */
function release(stream) {
    for (const track of stream.getTracks()) {
        track.stop();
    }
}

export function captureStart(handle) {
    const state = captures.get(handle);

    if (!state) {
        return;
    }

    letGo(state.context.resume());

    // Open already, or the person still being asked.
    if (state.stream || state.request) {
        return;
    }

    const request = {};
    state.request = request;
    state.failure = "";

    // Two channels are asked for without the processing a voice gets, which
    // the browsers do in one and copy to both.
    const audio = state.channels > 1
        ? { channelCount: state.channels, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : true;

    navigator.mediaDevices.getUserMedia({ audio, video: false }).then(stream => {
        // Stopped or closed while the person was deciding.
        if (state.request !== request) {
            release(stream);
            return;
        }

        state.request = null;
        state.stream = stream;

        const failed = error => {
            captureStop(handle);
            state.failure = error?.name || "Error";
        };

        for (const track of stream.getTracks()) {
            // Unplugged, or the permission withdrawn. A track we stop says nothing.
            track.onended = () => failed({ name: "Ended" });
        }

        try {
            listen(state);
        } catch (error) {
            // No context takes it. Let go of it, or the browser shows it in
            // use with nobody listening.
            failed(error);
            return;
        }

        const connect = hasWorklet => {
            // Stopped, or started again, while the script was loaded.
            if (state.stream !== stream) {
                return;
            }

            try {
                connectCapture(state, hasWorklet);
            } catch (error) {
                failed(error);
            }
        };

        if (state.context.audioWorklet && globalThis.AudioWorkletNode) {
            state.worklet ??= addWorklet(state.context);
            state.worklet.then(connect);
        } else {
            connect(false);
        }
    }, error => {
        // Refused, or no microphone: captureIsRunning stays false,
        // captureFailure says why, and another start asks again.
        if (state.request === request) {
            state.request = null;
            state.failure = error?.name || "Error";
            restCapture(state);
        }
    });
}

/**
 * Makes the stream a source of the context, or of another: Firefox connects no
 * microphone to a context of another rate than its own. The next is opened at
 * the rate the track says it has, and the last at the browser's own. Throws the
 * first refusal where none takes it. What is resampled is so from here on: of
 * the session before it holds nothing.
 */
function listen(state) {
    let refusal;

    const resample = context => {
        state.resample = context.sampleRate === state.rate ? null : resampler(context.sampleRate, state.rate, state.channels);
    };

    try {
        state.source = state.context.createMediaStreamSource(state.stream);
        resample(state.context);
        return;
    } catch (error) {
        refusal = error;
    }

    const own = state.stream.getTracks()[0]?.getSettings?.().sampleRate;

    for (const rate of own ? [own, undefined] : [undefined]) {
        let context = null;

        try {
            context = new (contextConstructor())(rate ? { sampleRate: rate } : undefined);
            state.source = context.createMediaStreamSource(state.stream);
        } catch {
            if (context) {
                letGo(context.close());
            }

            continue;
        }

        letGo(state.context.close());
        letGo(context.resume());
        state.context = context;
        state.worklet = null;
        resample(context);
        return;
    }

    throw refusal;
}

/**
 * Turns blocks of one rate into blocks of another, going on from one block to
 * the next. Up, a frame is on the line between the two it lies between; down, it
 * is the mean of those it stands for, so that what the lower rate cannot carry
 * does not come back as another tone.
 */
function resampler(from, to, channels) {
    const step = from / to;
    const last = new Float32Array(channels);
    const sum = new Float64Array(channels);
    let begun = false;
    // Up: where the next frame lies, from the block's first. Down: how much of
    // the next frame is still to be heard.
    let at = 0;
    let left = step;

    return (frames, sample) => {
        const heard = [];

        for (let frame = 0; frame < frames; frame++) {
            if (step < 1) {
                for (; begun && at <= frame; at += step) {
                    for (let channel = 0; channel < channels; channel++) {
                        heard.push(last[channel] + (sample(frame, channel) - last[channel]) * (at - frame + 1));
                    }
                }

                begun = true;

                for (let channel = 0; channel < channels; channel++) {
                    last[channel] = sample(frame, channel);
                }

                continue;
            }

            const taken = Math.min(1, left);
            left -= taken;

            for (let channel = 0; channel < channels; channel++) {
                sum[channel] += sample(frame, channel) * taken;
            }

            // Told by less than a rounding: a frame is whole.
            if (left > 1e-9) {
                continue;
            }

            left = step - (1 - taken);

            for (let channel = 0; channel < channels; channel++) {
                heard.push(sum[channel] / step);
                sum[channel] = sample(frame, channel) * (1 - taken);
            }
        }

        if (step < 1) {
            at -= frames;
        }

        return heard;
    };
}

/** Gives a context the worklet's script, and says whether it took it. */
function addWorklet(context) {
    const url = URL.createObjectURL(new Blob([workletSource], { type: "text/javascript" }));
    const given = () => URL.revokeObjectURL(url);

    return context.audioWorklet.addModule(url).then(() => { given(); return true; }, () => { given(); return false; });
}

/**
 * Puts frames of a block in the ring, what it has room for, resampled where the
 * session is; `sample` gives a frame's channel.
 */
function hear(state, resample, frames, sample) {
    const { ring, channels } = state;

    if (resample) {
        const heard = resample(frames, sample);
        frames = heard.length / channels;
        sample = (frame, channel) => heard[frame * channels + channel];
    }

    const room = (ring.length - (state.written - state.read)) / channels;
    const taking = Math.min(frames, room);
    state.overruns += frames - taking;

    for (let frame = 0; frame < taking; frame++) {
        for (let channel = 0; channel < channels; channel++) {
            ring[(state.written + frame * channels + channel) % ring.length] = sample(frame, channel);
        }
    }

    state.written += taking * channels;
}

function connectCapture(state, hasWorklet) {
    const { context, channels, resample } = state;

    if (hasWorklet) {
        const processor = new AudioWorkletNode(context, "platform-capture", {
            channelCount: channels,
            channelCountMode: "explicit",
            processorOptions: { channels, frames: workletFrames }
        });

        state.processor = processor;

        processor.port.onmessage = ({ data }) => {
            if (data) {
                hear(state, resample, data.length / channels, (frame, channel) => data[frame * channels + channel]);
                return;
            }

            // Stopped, and all it heard was taken.
            processor.port.onmessage = null;
            state.ending.delete(processor);
            restCapture(state);
        };

        state.source.connect(state.processor);
        state.processor.connect(context.destination);
        return;
    }

    // Two deliveries fit in the ring at least, and one resampled up is longer.
    const room = (state.ring.length / channels) * (context.sampleRate / state.rate);
    let frames = captureFrames;

    while (resample && frames > 256 && frames * 2 > room) {
        frames /= 2;
    }

    state.processor = context.createScriptProcessor(frames, channels, channels);

    state.processor.onaudioprocess = event => {
        const input = event.inputBuffer;
        const heard = Array.from({ length: channels }, (_, channel) => input.getChannelData(channel));
        hear(state, resample, input.length, (frame, channel) => heard[channel][frame]);
    };

    // Connected to the destination, as the worklet is, because one with no
    // consumer is not pulled by some browsers. It writes nothing to its output,
    // so what reaches the speakers is silence: this is not monitoring.
    state.source.connect(state.processor);
    state.processor.connect(context.destination);
}

/**
 * Copies whole frames, oldest first, into `samples`, as many as there are or as
 * it holds. Returns how many.
 */
export function captureRead(handle, samples) {
    const state = captures.get(handle);

    if (!state) {
        return 0;
    }

    const frames = Math.min(Math.floor(samples.length / state.channels), captureAvailable(handle));
    const count = frames * state.channels;

    for (let i = 0; i < count; i++) {
        samples[i] = state.ring[(state.read + i) % state.ring.length];
    }

    state.read += count;
    return frames;
}

/** Rests the context once nothing is heard by it, nor on its way from it. */
function restCapture(state) {
    const isWanted = () => state.request !== null || state.stream !== null || state.ending.size > 0;

    if (!isWanted()) {
        rest(state.context, isWanted);
    }
}

/**
 * Stops capturing and lets the microphone go. What was captured stays to be
 * read. The last of it is still on its way from the audio thread, and is there
 * once the page has taken its messages.
 */
export function captureStop(handle) {
    const state = captures.get(handle);

    if (!state) {
        return;
    }

    state.request = null;

    if (state.processor) {
        state.processor.onaudioprocess = null;

        if (state.processor.port) {
            state.ending.add(state.processor);
            state.processor.port.postMessage(null);
        }

        state.processor.disconnect();
        state.processor = null;
    }

    if (state.source) {
        state.source.disconnect();
        state.source = null;
    }

    if (state.stream) {
        release(state.stream);
        state.stream = null;
    }

    restCapture(state);
}

/** Stops, and closes the context. */
export function captureClose(handle) {
    const state = captures.get(handle);

    if (state) {
        captureStop(handle);

        for (const processor of state.ending) {
            processor.port.onmessage = null;
        }

        state.ending.clear();
        captures.delete(handle);
        letGo(state.context.close());
    }
}
