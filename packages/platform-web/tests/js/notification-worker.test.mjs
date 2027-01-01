// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// www/notification-worker.js, run under Node as a service worker's script with
// the pages played.
//
//     node packages/platform-web/tests/js/notification-worker.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const script = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../www/notification-worker.js"), "utf8");

// A page that says whether a notification is its own, and keeps what it is told.
const pageOf = token => ({
    told: [],
    focused: 0,
    focus() {
        this.focused++;
        return Promise.resolve();
    },
    postMessage(message, ports) {
        if (message.platformNotification === "whose") {
            ports[0].postMessage(message.page === token);
            ports[0].close();
        } else {
            this.told.push(message.text);
        }
    }
});

// The worker over those pages. A time that passes does so at once, where `isLate`.
const workerOver = (pages, isLate = false) => {
    const handlers = {};
    const opened = [];
    const self = {
        addEventListener: (kind, handler) => { handlers[kind] = handler; },
        clients: {
            matchAll: () => Promise.resolve(pages),
            openWindow: url => {
                opened.push(url);
                return Promise.resolve(null);
            }
        }
    };
    vm.runInNewContext(script, { self, MessageChannel, setTimeout: isLate ? run => setImmediate(run) : () => 0 });
    const press = (action = "", reply = undefined, data = { platformNotification: true, page: "a", url: "https://app.invalid/" }) => {
        const event = { action, reply, notification: { tag: "7", data, closed: false, close() { this.closed = true; } } };
        event.waitUntil = promise => { event.done = promise; };
        handlers.notificationclick(event);
        return event;
    };
    return { press, opened, say: (data, source) => handlers.message({ data, source }) };
};

test("a press goes to the page that posted it, and brings it forward where it says so", async () => {
    const [other, page] = [pageOf("b"), pageOf("a")];
    const worker = workerOver([other, page]);

    for (const [action, reply, text, focused] of [["", null, "7", 1], ["3", null, "7\n3", 1], ["3?", "On my\nway", "7\n3?\nOn my\nway", 1], ["4!", "no field", "7\n4!", 2]]) {
        const event = worker.press(action, reply);
        await event.done;
        assert.ok(event.notification.closed);
        assert.equal(page.told.at(-1), text);
        assert.equal(page.focused, focused);
    }

    assert.equal(other.told.length + other.focused + worker.opened.length, 0);
});

test("a page that is gone is opened again, and told once it is ready", async () => {
    const worker = workerOver([]);
    const event = worker.press("4!");
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(worker.opened, ["https://app.invalid/"]);
    const page = pageOf("c");
    worker.say({ platformNotification: "ready" }, page);
    await event.done;
    assert.deepEqual(page.told, ["7\n4!"]);

    // One that is not to bring it forward opens nothing.
    await worker.press("3").done;
    assert.equal(worker.opened.length, 1);
});

test("a page that never answers, or is never ready, keeps nothing waiting", async () => {
    const silent = { postMessage() {}, focus: () => assert.fail("it is not the one") };
    const worker = workerOver([silent], true);
    await worker.press("").done;
    const page = pageOf("c");
    worker.say({ platformNotification: "ready" }, page);
    assert.deepEqual([worker.opened.length, page.told.length], [1, 0]);
});

test("another's notification is left alone", () => {
    const event = workerOver([]).press("", undefined, null);
    assert.ok(!event.notification.closed && event.done === undefined);
});
