// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// Where a page's JavaScript is imported from, under Node: what Vixen's
// BrowserModuleUrlTests held.
//
//     node packages/platform-web/tests/js/module-url.test.mjs
//
// A relative import is resolved against the module that makes it. Vixen's
// was made by .NET's runtime, from its own directory, and so a URL that
// looked right named nothing for months. Here the page imports
// browser-web-host.js and that imports platform-web.js, so each import is
// resolved as a browser would and must name a file that exists; and
// browser-page.mjs must serve it, since a page is only as good as what is
// beside it. No clock, no network, no dependencies.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "../..");
const root = join(pkg, "../..");
const read = path => readFileSync(path, "utf8");

/** The URLs a script's import declarations name. */
const importsOf = source => [...source.matchAll(/^\s*import [^;]*? from "([^"]+)";/gm)].map(match => match[1]);

/** The path `url` names, imported by the module at `importer` on some site. */
const resolved = (url, importer) => new URL(url, `https://platform.invalid${importer}`).pathname;

// The page as platform-web says to serve it: its scripts beside it, with the loader the build writes.
const page = read(join(root, "examples/web-canvas/index.html"));
const served = read(join(here, "browser-page.mjs"));

test("a relative URL resolves against the module importing it", () => {
    // The instrument first: a resolution that ignored its base would pass everything below.
    assert.equal(resolved("./platform-web.js", "/scripts/browser-web-host.js"), "/scripts/platform-web.js");
    assert.equal(resolved("../platform-web.js", "/scripts/browser-web-host.js"), "/platform-web.js");
});

test("browser-web-host.js imports platform-web.js from beside itself, where it is shipped", () => {
    const urls = importsOf(read(join(pkg, "www/browser-web-host.js")));
    assert.deepEqual(urls, ["./platform-web.js"]);

    // Wherever the two are put, as long as it is together.
    for (const directory of ["/", "/scripts/"]) {
        assert.equal(resolved(urls[0], `${directory}browser-web-host.js`), `${directory}platform-web.js`);
    }

    assert.ok(existsSync(join(pkg, "www", resolved(urls[0], "/browser-web-host.js"))), "platform-web.js is in www/");
});

test("the example's page imports what is shipped, and each is served where it asks", () => {
    const urls = importsOf(page);
    assert.deepEqual(urls, ["./sable.mjs", "./browser-web-host.js"]);

    for (const url of [...urls, "./platform-web.js"]) {
        const path = resolved(url, "/index.html");
        assert.ok(served.includes(`"${path}": join(`), `browser-page.mjs serves ${path}`);

        // sable.mjs is the build's own, written beside the program.
        if (url !== "./sable.mjs") {
            assert.ok(existsSync(join(pkg, "www", path)), `${path} is in www/`);
        }
    }
});

test("the page BrowserWebHost's doc comment shows imports the same", () => {
    const shown = read(join(pkg, "src/BrowserWebHost.sb")).replaceAll("/// ", "");
    assert.deepEqual(importsOf(shown), importsOf(page));
});
