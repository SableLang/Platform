// SPDX-FileCopyrightText: Copyright (c) Rikarin
// SPDX-License-Identifier: Apache-2.0
//
// What `sable test --target wasm32-browser` gives the harness for the page's
// functions: the page's own, run by Node in a page's stead. A test may call
// what needs no document.

import { imports } from "../www/browser-web-audio-host.js";

export default program => imports(program);
