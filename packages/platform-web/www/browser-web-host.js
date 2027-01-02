// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// The page's half of BrowserWebHost (packages/platform-web/src/BrowserWebHost.sb):
// the functions a program built for the browser imports from `platformWeb`,
// each platform-web.js's export of the same name, given what the export takes.
//
//     import { load } from "./sable.mjs";
//     import { imports } from "./browser-web-host.js";
//
//     const program = await load("game.wasm", { imports: program => imports(program) });
//     program.main();
//
// Only numbers cross between a WebAssembly module and its page, so this is the
// one place their values are turned into what platform-web.js deals in, and
// back:
//
//  - a string the program gives is its UTF-8's address and byte count, read
//    with the loader's `program.string`; a count of -1 is no string (null);
//  - a buffer the program gives is its address and element count, and the
//    export writes into a typed array over the program's memory there, made
//    for the call alone (the memory's buffer is replaced when it grows);
//  - a string the program is given comes back in two calls: the export's
//    result is held here, encoded, and its byte count returned (-1 for null),
//    and `received` copies it to where the program made room for it;
//  - the frame loop's callback is the module's export `platformWebFrame`, and what a ring of the
//    program's waker calls is `platformWebWoken`.
//
// Nothing else is here: what an export does is platform-web.js's, and tested
// there. tests/js/browser-web-host.test.mjs holds the names here, the
// exports and BrowserWebHost.sb's imports equal.

import * as platform from "./platform-web.js";

const encoder = new TextEncoder();

// The program that the page runs, from its `initialize` to its `shutDown`: platform-web.js has one
// ring, one frame loop and one set of listeners, which are the page's.
let running = null;

function takePage(program) {
    if (running !== null && running !== program) {
        throw new Error("This page runs a Sable program already, and platform-web.js is one program's: put the other in an <iframe>, or shut the first down.");
    }

    running = program;
}

/**
 * The imports of a program built with BrowserWebHost, by module and name:
 * `{ platformWeb: { … } }`, for the loader's `imports`. `program` is the
 * loader's Program: its memory and exports are read when a call is made.
 * Spread it into an object of the page's own imports (`env`) to give both.
 *
 * A page has one program at a time: this throws while another runs, and so does the start of one
 * whose imports were made before the other started.
 */
export function imports(program) {
    if (running !== null) {
        takePage(program);
    }

    let held = new Uint8Array(0);

    const text = (address, count) => (count < 0 ? null : program.string(address, count));
    const doubles = (address, count) => new Float64Array(program.memory.buffer, address >>> 0, count);
    const bytes = (address, count) => program.bytes(address, count);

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
        platformWeb: {
            initialize: () => {
                takePage(program);
                platform.initialize();
            },
            shutDown: () => {
                running = null;
                platform.shutDown();
            },
            isPageHidden: () => platform.isPageHidden(),
            setAsksBeforeLeaving: asks => platform.setAsksBeforeLeaving(asks),
            drainEvents: (address, count) => platform.drainEvents(doubles(address, count)),
            droppedEvents: () => platform.droppedEvents(),
            now: () => platform.now(),
            colorScheme: () => platform.colorScheme(),
            accessibility: () => platform.accessibility(),
            pointers: () => platform.pointers(),
            isCrossOriginIsolated: () => platform.isCrossOriginIsolated(),
            isApple: () => platform.isApple(),
            modifiers: () => platform.modifiers(),
            takeString: handle => hold(platform.takeString(handle)),
            createCanvas: (address, count) => platform.createCanvas(text(address, count)),
            destroyCanvas: handle => platform.destroyCanvas(handle),
            setAcceptsDrops: (handle, accepts) => platform.setAcceptsDrops(handle, accepts !== 0),
            clientWidth: handle => platform.clientWidth(handle),
            clientHeight: handle => platform.clientHeight(handle),
            safeInset: (handle, side) => platform.safeInset(handle, side),
            pixelWidth: handle => platform.pixelWidth(handle),
            pixelHeight: handle => platform.pixelHeight(handle),
            dpiScale: handle => platform.dpiScale(handle),
            setClientSize: (handle, width, height) => platform.setClientSize(handle, width, height),
            setVisible: (handle, visible) => platform.setVisible(handle, visible !== 0),
            isVisible: handle => platform.isVisible(handle),
            setOpacity: (handle, opacity) => platform.setOpacity(handle, opacity),
            opacity: handle => platform.opacity(handle),
            focus: handle => platform.focus(handle),
            isFocused: handle => platform.isFocused(handle),
            setTitle: (address, count) => platform.setTitle(text(address, count)),
            requestFullscreen: handle => platform.requestFullscreen(handle),
            exitFullscreen: () => platform.exitFullscreen(),
            isFullscreen: handle => platform.isFullscreen(handle),
            setCursor: (handle, address, count) => platform.setCursor(handle, text(address, count)),
            requestPointerLock: handle => platform.requestPointerLock(handle),
            exitPointerLock: () => platform.exitPointerLock(),
            isPointerLocked: handle => platform.isPointerLocked(handle),
            startFrameLoop: () => platform.startFrameLoop(time => program.exports.platformWebFrame(time)),
            stopFrameLoop: () => platform.stopFrameLoop(),
            wakeSoon: () => platform.wakeSoon(() => program.exports.platformWebWoken()),
            refreshRate: () => platform.refreshRate(),
            hasClipboardText: () => platform.hasClipboardText(),
            clipboardText: () => hold(platform.clipboardText()),
            setClipboardText: (address, count) => platform.setClipboardText(text(address, count)),
            setClipboardImage: (address, count, width, height) => platform.setClipboardImage(bytes(address, count), width, height),
            setClipboardData: (address, count, format, length) => platform.setClipboardData(bytes(address, count), text(format, length)),
            clipboardImageWidth: () => platform.clipboardImageWidth(),
            clipboardImageHeight: () => platform.clipboardImageHeight(),
            readClipboardImage: (address, count) => platform.readClipboardImage(bytes(address, count)),
            clipboardFormats: () => hold(platform.clipboardFormats()),
            clipboardData: (address, count) => hold(platform.clipboardData(text(address, count))),
            clearClipboard: () => platform.clearClipboard(),
            activateTextInput: (handle, purpose, traits) => platform.activateTextInput(handle, purpose, traits),
            deactivateTextInput: () => platform.deactivateTextInput(),
            setCandidateArea: (handle, x, y, width, height) => platform.setCandidateArea(handle, x, y, width, height),
            hasOnScreenKeyboard: () => platform.hasOnScreenKeyboard(),
            onScreenKeyboardArea: (address, count) => platform.onScreenKeyboardArea(doubles(address, count)),
            isTextInputActive: () => platform.isTextInputActive(),
            pollGamepads: (address, count) => platform.pollGamepads(doubles(address, count)),
            gamepadName: index => hold(platform.gamepadName(index)),
            rumble: (index, low, high, milliseconds) => platform.rumble(index, low, high, milliseconds),
            stopRumble: index => platform.stopRumble(index),
            rumbleTriggers: (index, left, right, milliseconds) => platform.rumbleTriggers(index, left, right, milliseconds),
            hasTriggerRumble: index => platform.hasTriggerRumble(index),
            hasRumble: index => platform.hasRumble(index),
            screenWidth: () => platform.screenWidth(),
            screenHeight: () => platform.screenHeight(),
            screenAvailWidth: () => platform.screenAvailWidth(),
            screenAvailHeight: () => platform.screenAvailHeight(),
            screenAvailLeft: () => platform.screenAvailLeft(),
            screenAvailTop: () => platform.screenAvailTop(),
            isHdr: () => platform.isHdr(),
            hasBattery: () => platform.hasBattery(),
            batteryLevel: () => platform.batteryLevel(),
            batteryCharging: () => platform.batteryCharging(),
            batteryDischargingTime: () => platform.batteryDischargingTime(),
            disownChords: () => platform.disownChords(),
            ownChord: (key, modifiers) => platform.ownChord(key, modifiers),
            isDisplayAwake: () => platform.isDisplayAwake(),
            setDisplayAwake: awake => platform.setDisplayAwake(awake),
            openUrl: (address, count) => platform.openUrl(text(address, count)),
            notificationPermission: () => platform.notificationPermission(),
            requestNotificationPermission: () => platform.requestNotificationPermission(),
            showNotification: (tag, tagCount, title, titleCount, body, bodyCount, urgency, picture, pictureCount, actions, actionsCount) =>
                platform.showNotification(text(tag, tagCount), text(title, titleCount), text(body, bodyCount), urgency, bytes(picture, pictureCount), text(actions, actionsCount)),
            hasNotificationActions: () => platform.hasNotificationActions(),
            closeNotification: (tag, count) => platform.closeNotification(text(tag, count)),
            droppedFileCount: () => platform.droppedFileCount(),
            droppedFileName: index => hold(platform.droppedFileName(index)),
            droppedFileSize: index => platform.droppedFileSize(index),
            droppedFileType: index => hold(platform.droppedFileType(index)),
            readDroppedFile: index => platform.readDroppedFile(index),
            fileReadSize: id => platform.fileReadSize(id),
            takeDroppedFile: (id, address, count) => platform.takeDroppedFile(id, bytes(address, count)),
            clearDroppedFiles: count => platform.clearDroppedFiles(count),

            // Not an export of platform-web.js: the held string, to where the program made room.
            received: address => {
                bytes(address, held.length).set(held);
                held = new Uint8Array(0);
            }
        }
    };
}
