// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// A service worker for notifications with buttons, which a browser has for one
// of a service worker alone. The page registers it, and gives the registration
// to platform-web.js:
//
//     import { useNotificationWorker } from "./platform-web.js";
//
//     await navigator.serviceWorker.register("./notification-worker.js");
//     useNotificationWorker(await navigator.serviceWorker.ready);
//
// A page with a worker of its own has it take this one in, with
// importScripts("./notification-worker.js"). Other notifications are left alone.
//
// A press goes to the page that posted the notification. Where that page is
// gone, one that is to bring it forward opens its URL again, and the page there
// is told once it has called useNotificationWorker; another is dropped.

(() => {
    "use strict";

    // How long a page has to say whether a notification is its own, and one that is opened to be ready.
    const ANSWER = 500;
    const READY = 20000;

    // Presses for a page that is being opened: each a function that takes the page.
    let waiting = [];

    const asked = (client, page) => new Promise(resolve => {
        const { port1, port2 } = new MessageChannel();
        const answer = isOwner => {
            port1.close();
            resolve(isOwner);
        };
        port1.onmessage = event => answer(event.data === true);
        setTimeout(() => answer(false), ANSWER);
        client.postMessage({ platformNotification: "whose", page }, [port2]);
    });

    const ownerOf = async page => {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const answers = await Promise.all(clients.map(client => asked(client, page)));
        return clients[answers.indexOf(true)];
    };

    const opened = url => new Promise((resolve, reject) => {
        const take = client => resolve(client);
        waiting.push(take);
        setTimeout(() => {
            waiting = waiting.filter(other => other !== take);
            resolve(undefined);
        }, READY);
        self.clients.openWindow(url).catch(reject);
    });

    const pressed = async (data, tag, action, reply) => {
        const bringsForward = !action || action.endsWith("!");
        let owner = await ownerOf(data.page);

        if (owner && bringsForward) {
            await owner.focus().catch(() => {});
        } else if (!owner && bringsForward) {
            owner = await opened(data.url);
        }

        // The tag, the action and the reply, a line each; the last may be of more.
        const parts = [tag];

        if (action) {
            parts.push(action);

            if (action.includes("?") && typeof reply === "string") {
                parts.push(reply);
            }
        }

        owner?.postMessage({ platformNotification: "pressed", text: parts.join("\n") });
    };

    self.addEventListener("notificationclick", event => {
        const { data, tag } = event.notification;

        if (data?.platformNotification) {
            event.notification.close();
            event.waitUntil(pressed(data, tag, event.action, event.reply));
        }
    });

    self.addEventListener("message", event => {
        if (event.data?.platformNotification === "ready") {
            const due = waiting;
            waiting = [];
            due.forEach(take => take(event.source));
        }
    });
})();
