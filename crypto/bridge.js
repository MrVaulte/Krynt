
"use strict";

let engine = null;
let ready = null;
let busy = false;

function send(type, fields = {}) {
  self.postMessage({ type, ...fields });
}

async function initialize() {

  if (!ready) {

    const bytes = Uint8Array.from(
      atob(WASM_BASE64),
      c => c.charCodeAt(0)
    );

    ready = wasm_bindgen({
      module_or_path: bytes
    });
  }

  await ready;

  if (
    wasm_bindgen.core_version() !== "KRYNT-R02.1" ||
    wasm_bindgen.network_id() !== -239
  ) {
    throw new Error("Invalid core");
  }
}

function clearEngine() {
  engine?.free();
  engine = null;
}

function requireWallet() {

  if (!engine || !engine.is_complete()) {
    throw new Error("Wallet unavailable");
  }

  return engine;
}

function complete(restored) {

  send("complete", {
    address: engine.result_address(),
    wallet_id: engine.result_wallet_id(),
    restored
  });
}

async function create(suffix) {

  if (
    typeof suffix !== "string" ||
    !/^[A-Za-z0-9_-]{0,4}$/.test(suffix)
  ) {
    throw new Error("Invalid suffix");
  }

  clearEngine();

  engine = new wasm_bindgen.Engine(suffix);

  let batch = 128;
  let previousTime = performance.now();
  let previousAttempts = 0;

  while (true) {

    const started = performance.now();

    const state = JSON.parse(
      engine.step(batch)
    );

    const now = performance.now();

    const elapsed = Math.max(
      now - previousTime,
      1
    );

    if (
      elapsed >= 100 ||
      state.found ||
      state.exhausted
    ) {

      send("progress", {
        attempts: state.attempts,
        budget: state.budget,
        candidate: state.candidate,
        rate: (state.attempts - previousAttempts)
          / (elapsed / 1000)
      });

      previousAttempts = state.attempts;
      previousTime = now;
    }

    if (state.found) {
      complete(false);
      return;
    }

    if (state.exhausted) {

      clearEngine();
      send("exhausted");

      return;
    }

    batch = Math.max(
      16,
      Math.min(
        8192,
        Math.floor(
          batch * 25 /
          Math.max(now - started, 1)
        )
      )
    );

    await new Promise(
      resolve => setTimeout(resolve, 0)
    );
  }
}

function checkedId(id) {

  if (
    !Number.isInteger(id) ||
    id < -2147483648 ||
    id > 2147483647
  ) {
    throw new Error("Invalid wallet ID");
  }

  return id;
}

function restoreCandidate(data) {

  if (data.mode === "words") {

    return wasm_bindgen.Engine.restore_words(
      data.phrase,
      checkedId(data.wallet_id)
    );
  }

  if (data.mode === "file") {

    return wasm_bindgen.Engine.restore(
      data.contents,
      data.password
    );
  }

  throw new Error("Invalid recovery mode");
}

function verify(data) {

  const current = requireWallet();

  const restored = restoreCandidate(data);

  try {

    if (
      restored.result_address() !==
        current.result_address() ||

      restored.result_wallet_id() !==
        current.result_wallet_id()
    ) {
      throw new Error("Recovery mismatch");
    }

    send("verified", {
      address: restored.result_address()
    });

  } finally {

    restored.free();
  }
}

self.onmessage = async event => {

  if (busy) return;

  busy = true;

  const data = event.data;

  try {

    await initialize();

    switch (data?.type) {

      case "create":
        await create(data.suffix);
        break;


      case "preview-gram":

        send("transfer-preview", {
          preview: JSON.parse(
            requireWallet().preview_gram(
              data.recipient,
              data.amount,
              data.seqno,
              data.valid_until,
              data.deploy
            )
          )
        });

        break;

      case "reveal":

        send("words", {
          phrase: requireWallet().recovery_words()
        });

        break;

      case "backup":

        send("backup", {
          contents: requireWallet().backup(
            data.password
          ),
          address: engine.result_address()
        });

        break;

      case "restore": {

        const restored =
          restoreCandidate(data);

        clearEngine();

        engine = restored;

        complete(true);
        break;
      }

      case "verify":
        verify(data);
        break;

      case "lock":
        clearEngine();
        send("locked");
        break;

      default:
        throw new Error("Unknown operation");
    }

  } catch {

    if (data?.type === "create") {
      clearEngine();
    }

    send("error", {
      operation: data?.type || "unknown"
    });

  } finally {

    busy = false;
  }
};
