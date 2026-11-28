
import fs from "node:fs";

import path from "node:path";

import { fileURLToPath } from "node:url";

const directory = path.dirname(
  fileURLToPath(import.meta.url)
);

/* Read compiled Rust */

const wasm = fs.readFileSync(
  path.join(
    directory,
    "pkg/krynt_core_bg.wasm"
  )
);

/* Read generated bindings */

const bindings = fs.readFileSync(
  path.join(
    directory,
    "pkg/krynt_core.js"
  ),
  "utf8"
);

/* Read Worker bridge */

const bridge = fs.readFileSync(
  path.join(directory, "bridge.js"),
  "utf8"
);

/* Embed WASM */

const source = [

  '"use strict";',

  "const WASM_BASE64 = " +
    JSON.stringify(wasm.toString("base64")) +
    ";",

  bindings,

  bridge

].join("\n\n");

/* Generate Cloudflare module */

const output =
  "export const CORE = " +
  JSON.stringify(source) +
  ";\n";

const destination = path.join(
  directory,
  "../wallet-core.js"
);

fs.writeFileSync(
  destination,
  output
);

console.log("KRYNT CORE R02.1");
console.log("WASM:", wasm.length, "bytes");
console.log("Output:", destination);
console.log("Bundle:", output.length, "bytes");
console.log("BUILD SUCCESS");
