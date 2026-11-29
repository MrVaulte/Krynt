
export const JS = String.raw`

"use strict";

const $ = id => document.getElementById(id);

const overlay = $("overlay");
const suffix = $("suffix");

const panels =
  document.querySelectorAll(".panel");

const nav =
  document.querySelectorAll("[data-action]");

const switches =
  document.querySelectorAll("[data-mode]");

const wordInputs = Array.from(
  document.querySelectorAll("[data-word]")
);

let worker = null;
let current = null;
let job = "";
let activePanel = "";
let resultMode = "words";
let recoveryMode = "words";
let recoveryPurpose = "restore";
let verified = false;
let wordsReady = false;
let downloadURL = null;
let hiddenBalance = false;
let previousFocus = null;

/* Validation */

function validAddress(value) {
  return typeof value === "string" &&
    /^UQ[A-Za-z0-9_-]{46}$/.test(value);
}

function validPassword(value) {
  return Array.from(value).length >= 16 &&
    new TextEncoder().encode(value).length <= 1024;
}

function validId(value) {

  if (!/^-?\d+$/.test(value)) {
    return false;
  }

  const id = Number(value);

  return Number.isInteger(id) &&
    id >= -2147483648 &&
    id <= 2147483647 &&
    (id < 0 || id === 2147483409);
}

function format(value) {
  return Number(value).toLocaleString("en-US");
}

/* Bottom Sheet */

function showPanel(id) {

  panels.forEach(panel => {
    panel.hidden = panel.id !== id;
  });

  nav.forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.action === id
    );
  });

  activePanel = id;
}

function openSheet(id) {

  if (id === "receive" && current && verified) {
    $("receiveAddress").textContent = current.address;
  }

  if (id === "send") {
    resetTransfer();
  }

  if (!overlay.classList.contains("open")) {
    previousFocus = document.activeElement;
  }

  showPanel(id);

  overlay.inert = false;

  overlay.setAttribute("aria-hidden", "false");

  overlay.classList.add("open");

  $("interface").inert = true;

  if (id === "personalisation") {
    suffix.focus({ preventScroll: true });
  } else {
    $("closeSheet").focus({
      preventScroll: true
    });
  }
}

function hideSheet() {

  resetTransfer();

  resetPinPads();

  overlay.classList.remove("open");

  overlay.inert = true;

  overlay.setAttribute("aria-hidden", "true");

  $("interface").inert = false;

  activePanel = "";

  nav.forEach(button => {
    button.classList.remove("active");
  });

  if (
    previousFocus &&
    previousFocus.getClientRects().length
  ) {
    previousFocus.focus({
      preventScroll: true
    });
  }
}

function closeSheet() {

  if (job && job !== "create") {
    return;
  }

  if (
    multiAdding &&
    !(activePanel === "recovery" &&
      recoveryPurpose === "verify" &&
      current)
  ) {

    if (
      current &&
      !confirm(
        "Return to your previous wallet? " +
        "The new wallet may not be saved locally."
      )
    ) return;

    returnToSavedWallet();

    return;
  }

  if (job === "create") {

    resetSession();
    resetSearch();

  } else if (
    activePanel === "recovery" &&
    recoveryPurpose === "verify" &&
    current
  ) {

    clearInputs();
    showResult(resultMode);

    return;

  } else if (activePanel === "result" && current) {

    if (!verified) {

      if (!confirm(
        "Recovery is not verified. " +
        "Discard this wallet?"
      )) return;

      resetSession();

    } else {

      showDashboard();
    }
  }

  clearInputs();
  clearWords();
  clearDownload();

  hideSheet();
}

$("closeSheet").onclick = closeSheet;

overlay.addEventListener("click", event => {
  if (event.target === overlay) closeSheet();
});

document.addEventListener("keydown", event => {

  if (!overlay.classList.contains("open")) {
    return;
  }

  if (event.key === "Escape") {
    closeSheet();
  }

  if (event.key === "Tab") {

    const controls = Array.from(
      overlay.querySelectorAll(
        "button:not(:disabled),input:not(:disabled),a[href]"
      )
    ).filter(element =>
      element.getClientRects().length
    );

    const first = controls[0];
    const last = controls[controls.length - 1];

    if (
      event.shiftKey &&
      document.activeElement === first
    ) {
      event.preventDefault();
      last?.focus();

    } else if (
      !event.shiftKey &&
      document.activeElement === last
    ) {
      event.preventDefault();
      first?.focus();
    }
  }
});

/* Secret cleanup */

function clearWords() {

  for (let i = 0; i < 24; i++) {
    $("word-" + i).textContent = "••••••";
  }

  wordsReady = false;
}

function clearInputs() {

  resetPinPads();

  ["newPin", "confirmPin", "unlockPin"]
    .forEach(id => { $(id).value = ""; });

  wordInputs.forEach(input => {
    input.value = "";
  });

  [
    "importWalletId",
    "importPassword",
    "backupPassword",
    "backupConfirm",
    "importFile"
  ].forEach(id => {
    $(id).value = "";
  });
}

function clearDownload() {

  if (downloadURL) {
    URL.revokeObjectURL(downloadURL);
  }

  downloadURL = null;

  $("download").hidden = true;
  $("download").removeAttribute("href");
}

function resetSession(keepVault = false) {

  sessionEpoch++;

  pendingUnlock = null;

  if (!keepVault) {
    sessionPassword = null;
    multiAdding = false;
    multiReturn = null;
  }

  resetTransfer();

  stopBalanceRefresh();

  localPending = null;

  worker?.terminate();

  worker = null;
  current = null;
  verified = false;
  job = "";

  clearWords();
  clearInputs();
  clearDownload();

  $("resultWalletId").textContent = "—";
  $("resultStatus").textContent = "";

  syncControls();
}

/* Button states */

function syncControls() {

  $("shortAddress").disabled = Boolean(job);

  $("openSettings").disabled = Boolean(job);

  nav.forEach(button => {
    button.disabled = Boolean(job);
  });

  document.querySelectorAll(".pin-key")
    .forEach(key => {
      key.disabled = Boolean(job);
    });

  $("savePin").disabled = Boolean(job);
  $("submitPin").disabled = Boolean(job);
  $("skipPin").disabled = Boolean(job);

  const busy = Boolean(job);

  switches.forEach(button => {
    button.disabled = busy;
  });

  $("generate").disabled =
    busy || !suffix.value.length;

  $("backup").disabled =
    busy || !current || !worker;

  $("verifyWords").disabled =
    busy || !wordsReady;

  $("copyWords").disabled =
    busy || !wordsReady;

  $("copyRecovery").disabled =
    busy || !wordsReady;


  $("verifyFile").disabled =
    busy || !downloadURL;

  $("restore").disabled = busy;

  $("backup").textContent =
    job === "backup"
      ? "Encrypting..."
      : "Save Recovery File";

  $("restore").textContent =
    job === "verify"
      ? "Verifying..."
      : job === "restore"
        ? "Restoring..."
        : recoveryPurpose === "verify"
          ? "Verify Recovery"
          : "Import Wallet";
}

/* Words / File switch */

function paintSwitch(group, mode) {

  switches.forEach(button => {

    if (button.dataset.group !== group) {
      return;
    }

    const active =
      button.dataset.mode === mode;

    button.classList.toggle(
      "active",
      active
    );

    button.setAttribute(
      "aria-pressed",
      String(active)
    );
  });
}

function setResultMode(mode) {

  if (job || !current) return;

  resultMode = mode;

  clearWords();
  clearInputs();
  clearDownload();

  paintSwitch("result", mode);

  $("resultWords").hidden =
    mode !== "words";

  $("resultFile").hidden =
    mode !== "file";

  $("resultStatus").textContent = "";

  if (mode === "words") {

    job = "reveal";

    $("resultStatus").textContent =
      "Preparing recovery words...";

    syncControls();

    worker.postMessage({
      type: "reveal"
    });
  }

  syncControls();
}

function setRecoveryMode(mode) {

  if (job) return;

  recoveryMode = mode;

  clearInputs();

  paintSwitch("recovery", mode);

  $("importWords").hidden =
    mode !== "words";

  $("importFileMode").hidden =
    mode !== "file";

  $("recoveryStatus").textContent = "";
}

switches.forEach(button => {

  button.onclick = () => {

    const mode = button.dataset.mode;

    if (button.dataset.group === "result") {

      setResultMode(mode);

    } else {

      setRecoveryMode(mode);
    }
  };
});

/* Creation */

$("createWallet").onclick = () => {
  openSheet("selection");
};

$("standard").onclick = () => {
  startWallet("");
};

$("custom").onclick = () => {

  suffix.value = "";

  resetSearch();

  openSheet("personalisation");
};

function renderSuffix(value) {

  $("characters").textContent =
    value.slice(-4).padStart(4, "*");
}

function updateSuffix() {

  if (job) return;

  suffix.value = suffix.value
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 4);

  renderSuffix(suffix.value);

  $("generateLabel").textContent =
    suffix.value.length

      ? "Create / " +
        format(64 ** suffix.value.length) +
        " att."

      : "Create";

  syncControls();
}

suffix.addEventListener("input", updateSuffix);

function resetSearch() {

  suffix.disabled = false;

  $("searchHeading").textContent =
    "Personalisation";

  $("searchSubtitle").textContent =
    "Select ending for your address";

  $("searchStatus").textContent = "";

  $("progress").hidden = true;
  $("progress").value = 0;

  $("cancelSearch").hidden = true;

  $("generate").classList.remove("running");

  updateSuffix();
}

function startWallet(ending) {

  if (!/^[A-Za-z0-9_-]{0,4}$/.test(ending)) {
    return;
  }

  resetSession(multiAdding);

  job = "create";

  if (ending.length) {

    showPanel("personalisation");

    suffix.blur();
    suffix.disabled = true;

    $("searchHeading").textContent =
      "0 att./sec";

    $("searchSubtitle").textContent =
      "Preparing keys";

    $("generateLabel").textContent = "0%";

    $("generate").classList.add("running");

    $("progress").hidden = false;
    $("progress").value = 0;

    $("cancelSearch").hidden = false;

  } else {

    showPanel("standardCreation");

    $("spinner").hidden = false;

    $("standardStatus").textContent =
      "Generating keys";
  }

  syncControls();

  try {

    makeWorker();

    worker.postMessage({
      type: "create",
      suffix: ending
    });

  } catch {

    fail("create");
  }
}

$("generate").onclick = () => {

  if (suffix.value.length && !job) {
    startWallet(suffix.value);
  }
};

$("cancelStandard").onclick = () => {

  resetSession(multiAdding);
  showPanel("selection");
};

$("cancelSearch").onclick = () => {

  resetSession(multiAdding);
  resetSearch();

  suffix.focus();
};

/* Search telemetry */

function renderProgress(data) {

  if (
    !Number.isFinite(data.rate) ||
    !Number.isFinite(data.attempts) ||
    !Number.isFinite(data.budget) ||
    data.budget <= 0 ||
    data.attempts < 0 ||
    data.rate < 0 ||
    !validAddress(data.candidate)
  ) {
    fail("create");
    return;
  }

  const percent = Math.min(
    100,
    Math.floor(
      data.attempts / data.budget * 100
    )
  );

  $("searchHeading").textContent =
    format(Math.round(data.rate)) +
    " att./sec";

  $("searchSubtitle").textContent =
    "Searching for your address";

  renderSuffix(data.candidate);

  $("progress").value = percent;

  $("generateLabel").textContent =
    percent + "%";
}


/* KRYNT R02.2 Clipboard */

const STANDARD_ID = "2147483409";

function clipboardStatus(message) {

  const target = activePanel === "result"
    ? $("resultStatus")
    : $("recoveryStatus");

  target.textContent = message;
}

/* Copy only after user interaction */

async function copySecret(value) {

  if (
    !value ||
    !wordsReady ||
    job ||
    activePanel !== "result" ||
    resultMode !== "words"
  ) return;

  try {

    await navigator.clipboard.writeText(value);

    if (activePanel === "result") {
      clipboardStatus("Copied to clipboard.");
    }

  } catch {

    clipboardStatus(
      "Clipboard unavailable in this browser."
    );
  }
}

/* Read displayed recovery words */

function displayedPhrase() {

  const words = Array.from(
    { length: 24 },
    (_, i) => $("word-" + i).textContent.trim()
  );

  if (!words.every(word => /^[a-z]+$/.test(word))) {
    return "";
  }

  return words.join(" ");
}

/* Copy controls */

const copyActions = document.createElement("div");

copyActions.className = "copy-actions";

const copyWords = document.createElement("button");

copyWords.type = "button";
copyWords.id = "copyWords";
copyWords.className = "glass";
copyWords.textContent = "Copy Words";

const copyRecovery = document.createElement("button");

copyRecovery.type = "button";
copyRecovery.id = "copyRecovery";
copyRecovery.className = "glass";
copyRecovery.textContent = "Copy Recovery";

copyActions.append(copyWords, copyRecovery);

$("verifyWords").before(copyActions);

const clipboardWarning = document.createElement("p");

clipboardWarning.className = "status";

clipboardWarning.textContent =
  "Clipboard is not private. " +
  "Never share your recovery words.";

copyActions.after(clipboardWarning);

copyWords.onclick = () => {

  const phrase = displayedPhrase();

  if (phrase) {
    copySecret(phrase);
  }
};

copyRecovery.onclick = () => {

  if (!current) return;

  const phrase = displayedPhrase();

  if (!phrase) return;

  copySecret(
    phrase +
    "\nKRYNT-WALLET-ID: " +
    current.walletId
  );
};

/* Tap an individual word to copy it */

for (let i = 0; i < 24; i++) {

  const word = $("word-" + i);
  const cell = word.parentElement;

  cell.classList.add("copyable-word");

  cell.tabIndex = 0;
  cell.setAttribute("role", "button");

  cell.setAttribute(
    "aria-label",
    "Copy recovery word " + (i + 1)
  );

  function copyWord() {

    const value = word.textContent.trim();

    if (/^[a-z]+$/.test(value)) {
      copySecret(value);
    }
  }

  cell.addEventListener("click", copyWord);

  cell.addEventListener("keydown", event => {

    if (
      event.key === "Enter" ||
      event.key === " "
    ) {

      event.preventDefault();

      copyWord();
    }
  });
}

/* Parse plain words or complete KRYNT recovery */

function parseRecoveryText(value) {

  let text = value.trim();

  if (!text || text.length > 4096) {
    return null;
  }

  let walletId = null;

  const marker = text.match(
    /\s+KRYNT-WALLET-ID:\s*(-?\d+)\s*$/i
  );

  if (marker) {

    if (!validId(marker[1])) {
      return null;
    }

    walletId = marker[1];

    text = text.slice(
      0,
      marker.index
    ).trim();
  }

  const words = text
    .toLowerCase()
    .split(/\s+/);

  if (
    words.length > 24 ||
    !words.every(
      word => /^[a-z]{1,32}$/.test(word)
    )
  ) {
    return null;
  }

  if (walletId !== null && words.length !== 24) {
    return null;
  }

  return {
    words,
    walletId
  };
}

/* Distribute pasted words */

function distributeWords(text, index) {

  const parsed = parseRecoveryText(text);

  if (!parsed) {

    clipboardStatus(
      "Invalid recovery text."
    );

    return false;
  }

  const { words, walletId } = parsed;

  const start = words.length === 24
    ? 0
    : index;

  if (start + words.length > 24) {

    clipboardStatus(
      "Not enough remaining word fields."
    );

    return false;
  }

  words.forEach((word, offset) => {

    wordInputs[start + offset].value = word;
  });

  if (walletId !== null) {

    $("importWalletId").value = walletId;

  } else if (words.length === 24) {

    // Do not accidentally reuse an old custom ID.

    $("importWalletId").value = "";

    if (
      recoveryPurpose === "verify" &&
      current &&
      String(current.walletId) === STANDARD_ID
    ) {

      $("importWalletId").value = STANDARD_ID;
    }
  }

  if (start + words.length < 24) {

    wordInputs[start + words.length].focus();

  } else if (!$("importWalletId").value) {

    $("importWalletId").focus();

  } else {

    $("restore").focus();
  }

  clipboardStatus(
    words.length === 24 &&
    !$("importWalletId").value

      ? "24 words entered. Select Standard ID " +
        "or enter your saved custom Wallet ID."

      : words.length + " word(s) entered."
  );

  words.fill("");

  return true;
}

/* Individual word fields */

wordInputs.forEach((input, index) => {

  input.removeAttribute("maxlength");

  input.addEventListener("input", () => {

    const value = input.value;

    if (/\s/.test(value.trim())) {

      if (!distributeWords(value, index)) {
        input.value = "";
      }

      return;
    }

    input.value = value
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .slice(0, 32);
  });

  input.addEventListener("keydown", event => {

    if (
      event.key === "Enter" ||
      event.key === " "
    ) {

      event.preventDefault();

      if (index < 23) {

        wordInputs[index + 1].focus();

      } else {

        $("importWalletId").focus();
      }
    }

    if (
      event.key === "Backspace" &&
      !input.value &&
      index > 0
    ) {

      wordInputs[index - 1].focus();
    }
  });

  input.addEventListener("paste", event => {

    if (!event.clipboardData) return;

    event.preventDefault();

    const text =
      event.clipboardData.getData("text");

    distributeWords(text, index);
  });
});

$("standardId").onclick = () => {

  $("importWalletId").value = STANDARD_ID;

  clipboardStatus(
    "Standard TON Wallet V5R1 ID selected."
  );
};

/* Recovery display */

function showResult(mode = "words") {

  $("resultWalletId").textContent =
    String(current.walletId);

  openSheet("result");

  setResultMode(mode);
}

function displayWords(phrase) {

  if (
    activePanel !== "result" ||
    resultMode !== "words"
  ) {
    return;
  }

  if (typeof phrase !== "string") {
    fail("reveal");
    return;
  }

  const words = phrase
    .trim()
    .split(/\s+/);

  if (
    words.length !== 24 ||
    !words.every(word => /^[a-z]+$/.test(word))
  ) {
    fail("reveal");
    return;
  }

  words.forEach((word, index) => {

    $("word-" + index).textContent =
      word;
  });

  words.fill("");

  wordsReady = true;

  $("resultStatus").textContent =
    "Write down the words and Wallet ID.";

  syncControls();
}

/* Encrypted recovery */

$("backup").onclick = () => {

  if (job || !current || !worker) return;

  const password =
    $("backupPassword").value;

  if (!validPassword(password)) {

    $("resultStatus").textContent =
      "Use a strong password of 16+ characters.";

    return;
  }

  if (
    password !== $("backupConfirm").value
  ) {

    $("resultStatus").textContent =
      "Passwords do not match.";

    return;
  }

  clearDownload();

  job = "backup";

  syncControls();

  $("resultStatus").textContent =
    "Encrypting recovery file...";

  worker.postMessage({
    type: "backup",
    password
  });

  $("backupPassword").value = "";
  $("backupConfirm").value = "";
};

function prepareDownload(contents) {

  clearDownload();

  const blob = new Blob(
    [contents],
    { type: "application/octet-stream" }
  );

  downloadURL = URL.createObjectURL(blob);

  $("download").href = downloadURL;

  $("download").download =
    "KRYNT-" +
    current.address.slice(-8) +
    ".krynt";

  $("download").hidden = false;

  $("resultStatus").textContent =
    "Download the file before verification.";

  syncControls();
}

/* Import / Verification */

function openRecovery(purpose, mode) {

  recoveryPurpose = purpose;

  clearWords();
  clearInputs();
  clearDownload();

  $("recoveryTitle").textContent =
    purpose === "verify"
      ? "Verify Recovery"
      : "Import Wallet";

  setRecoveryMode(mode);

  openSheet("recovery");

  syncControls();
}

$("importWallet").onclick = () => {

  resetSession();

  openRecovery("restore", "words");
};

$("verifyWords").onclick = () => {

  if (!wordsReady || job) return;

  openRecovery("verify", "words");
};

$("verifyFile").onclick = () => {

  if (!downloadURL || job) return;

  openRecovery("verify", "file");
};

async function recoveryData() {

  if (recoveryMode === "words") {

    const words = wordInputs.map(
      input => input.value.trim().toLowerCase()
    );

    if (
      words.length !== 24 ||
      !words.every(word => /^[a-z]+$/.test(word))
    ) {
      throw new Error("Enter all 24 words.");
    }

    const id = $("importWalletId").value.trim();

    if (!validId(id)) {
      throw new Error("Enter the saved Wallet ID.");
    }

    const phrase = words.join(" ");

    words.fill("");

    return {
      mode: "words",
      phrase,
      wallet_id: Number(id)
    };
  }

  const file = $("importFile").files?.[0];

  if (
    !file ||
    file.size === 0 ||
    file.size > 24000
  ) {
    throw new Error("Select a valid .krynt file.");
  }

  const password =
    $("importPassword").value;

  if (!validPassword(password)) {
    throw new Error("Enter the recovery password.");
  }

  return {
    mode: "file",
    contents: await file.text(),
    password
  };
}

$("restore").onclick = async () => {

  if (job) return;

  const operation = recoveryPurpose;
  const epoch = sessionEpoch;

  job = operation;

  syncControls();

  $("recoveryStatus").textContent =
    "Checking recovery...";

  try {

    const data = await recoveryData();

    if (
      epoch !== sessionEpoch ||
      job !== operation
    ) return;

    if (operation === "restore") {
      makeWorker();
    }

    worker.postMessage({
      type: operation,
      ...data
    });

    clearInputs();

  } catch {

    job = "";

    $("recoveryStatus").textContent =
      "Check all 24 words and Wallet ID, " +
      "or select your file and password.";

    syncControls();
  }
};

/* Web Worker */

function makeWorker() {

  worker?.terminate();

  const instance =
    new Worker("/wallet-core.js");

  worker = instance;

  instance.onerror = () => {

    if (worker !== instance) return;

    resetSession();

    showLaunch();

    hideSheet();

    alert(
      "Cryptographic session ended. " +
      "Restore your wallet from its recovery backup."
    );
  };

  instance.onmessage = event => {

    if (worker !== instance) return;

    const data = event.data;

    switch (data?.type) {

      case "transfer-preview":

        finishTransferPreview(data.preview);

        break;

      case "progress":

        if (
          job === "create" &&
          activePanel === "personalisation"
        ) {
          renderProgress(data);
        }

        break;

      case "complete": {

        if (job === "local-unlock") {
          finishLocalUnlock(data);
          break;
        }

        const operation = job;

        if (
          operation !== "create" &&
          operation !== "restore"
        ) return;

        if (
          !validAddress(data.address) ||
          !validId(String(data.wallet_id))
        ) {
          fail(operation);
          return;
        }

        if (
          operation === "create" &&
          activePanel === "personalisation" &&
          !data.address.endsWith(suffix.value)
        ) {
          fail(operation);
          return;
        }

        if (
          operation === "restore" &&
          data.restored !== true
        ) {
          fail(operation);
          return;
        }

        current = {
          address: data.address,
          walletId: data.wallet_id
        };

        job = "";

        verified = operation === "restore";

        if (verified) {

          clearInputs();
          if (multiAdding) {
            saveAdditionalWallet();
          } else {
            showDashboard();
            hideSheet();
            offerLocalSave();
          }

        } else {

          showResult("words");
        }

        syncControls();
        break;
      }

      case "words":

        if (job !== "reveal") return;

        job = "";

        displayWords(data.phrase);

        syncControls();
        break;

      case "backup":

        if (job === "local-save") {
          finishLocalSave(data);
          break;
        }

        if (
          job !== "backup" ||
          !current
        ) return;

        if (
          data.address !== current.address ||
          typeof data.contents !== "string"
        ) {
          fail("backup");
          return;
        }

        job = "";

        prepareDownload(data.contents);
        break;

      case "verified":

        if (job !== "verify") return;

        if (
          !current ||
          data.address !== current.address
        ) {
          fail("verify");
          return;
        }

        verified = true;
        job = "";

        clearWords();
        clearInputs();
        clearDownload();

        if (multiAdding) {
          saveAdditionalWallet();
        } else {
          showDashboard();
          hideSheet();
          offerLocalSave();
        }

        syncControls();
        break;

      case "exhausted":

        if (job !== "create") return;

        fail(
          "create",
          "Search exhausted. Try again."
        );

        break;

      case "error":

        if (job) fail(job);

        break;
    }
  };
}

/* Errors */

function fail(operation, message) {

  if (operation === "transfer-preview") {

    resetTransfer();

    job = "";

    $("transferStatus").textContent =
      "Unable to prepare transfer.";

    syncControls();

    return;
  }


  if (
    operation === "local-save" ||
    operation === "local-unlock"
  ) {

    failMulti(operation);

    return;
  }

  job = "";

  if (operation === "create") {

    resetSession(multiAdding);

    if (activePanel === "standardCreation") {

      $("spinner").hidden = true;

      $("standardStatus").textContent =
        message || "Wallet creation failed.";

    } else {

      resetSearch();

      $("searchStatus").textContent =
        message || "Wallet creation failed.";
    }

  } else if (
    operation === "verify" ||
    operation === "restore"
  ) {

    $("recoveryStatus").textContent =
      "Recovery failed. Check words, Wallet ID or file.";

  } else {

    $("resultStatus").textContent =
      "Recovery operation failed.";

  }

  syncControls();
}

/* Dashboard */

function showLaunch() {

  renderLocalLaunch();

  $("wallet").hidden = true;

  $("launch").hidden = false;
}

function showDashboard() {

  updateMultiHeader();

  refreshBalances();

  if (!verified || !current) return;

  $("launch").hidden = true;

  $("wallet").hidden = false;

  $("shortAddress").textContent =

    current.address.slice(0, 4) +

    "..." +

    current.address.slice(-4);
}

$("hideBalance").onclick = () => {

  hiddenBalance = !hiddenBalance;

  $("eyeOpen").hidden = hiddenBalance;

  $("eyeClosed").hidden = !hiddenBalance;

  $("hideBalance").setAttribute(
    "aria-pressed",
    String(hiddenBalance)
  );

  $("hideBalance").setAttribute(
    "aria-label",
    hiddenBalance ? "Show balance" : "Hide balance"
  );

  document.querySelectorAll("[data-private]")
    .forEach(element => {

      if (hiddenBalance) {

        element.dataset.original =
          element.textContent;

        element.textContent = "••••••";

      } else {

        element.textContent =
          element.dataset.original || "—";
      }
    });
};

nav.forEach(button => {

  button.onclick = () => {

    openSheet(button.dataset.action);
  };
});

$("shortAddress").onclick = cycleWallet;

$("openSettings").onclick = () => {

  openSheet("settings");
};

$("settingsBackup").onclick = () => {

  if (!current || !worker) return;

  showResult("words");
};

$("lockWallet").onclick = () => {

  if (!confirm(
    "Lock wallet? Use PIN or recovery to reopen."
  )) return;

  resetSession();

  showLaunch();

  hideSheet();
};

/* Remove displayed secrets on page exit */

window.addEventListener("pagehide", () => {

  resetSession();
  showLaunch();
  hideSheet();
});




/* KRYNT_MULTI_WALLET_R04 */

const DB_NAME = "krynt-local-vault";
const STORE_NAME = "wallets";
const RECORD_KEY = "mainnet-v5r1";

const MAX_WALLETS = 20;

let vaultGroup = null;
let localRecord = null;
let localPending = null;
let localStorageReady = false;
let localStorageError = false;

let sessionPassword = null;
let pendingUnlock = null;
let sessionEpoch = 0;

let multiAdding = false;
let multiReturn = null;

/* Storage */

function openVaultDB() {

  return new Promise((resolve, reject) => {

    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {

      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => reject(request.error);

    request.onblocked = () => reject(
      new Error("Database blocked")
    );
  });
}

function normalizeGroup(record) {

  if (!record) return null;

  let group;

  if (record.version === 1) {

    group = {

      version: 2,

      revision: "legacy:" + record.contents,

      key: record.key,

      pinLength: record.pinLength === 6 ? 6 : 8,

      home: record.address,

      wallets: [{

        address: record.address,

        walletId: record.walletId,

        contents: record.contents,

        name: "Wallet 01"
      }]
    };

  } else {

    group = record;
  }

  if (
    group.version !== 2 ||
    !group.key ||
    ![6, 8].includes(group.pinLength) ||
    typeof group.revision !== "string" ||
    !Array.isArray(group.wallets) ||
    group.wallets.length < 1 ||
    group.wallets.length > MAX_WALLETS
  ) {
    throw new Error("Invalid local vault");
  }

  const seen = new Set();

  for (const wallet of group.wallets) {

    if (
      !validAddress(wallet.address) ||
      !validId(String(wallet.walletId)) ||
      typeof wallet.contents !== "string" ||
      wallet.contents.length < 1 ||
      wallet.contents.length > 24000 ||
      typeof wallet.name !== "string" ||
      wallet.name.length > 32 ||
      seen.has(wallet.address)
    ) {
      throw new Error("Invalid wallet record");
    }

    seen.add(wallet.address);
  }

  if (!seen.has(group.home)) {
    throw new Error("Default wallet unavailable");
  }

  return group;
}

async function readGroup() {

  const db = await openVaultDB();

  try {

    return await new Promise((resolve, reject) => {

      const tx = db.transaction(
        STORE_NAME,
        "readonly"
      );

      const request = tx.objectStore(STORE_NAME)
        .get(RECORD_KEY);

      tx.oncomplete = () => {

        try {

          resolve(normalizeGroup(request.result));

        } catch (error) {

          reject(error);
        }
      };

      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });

  } finally {

    db.close();
  }
}

/*
 * Atomic compare-and-write.
 * Prevents silently overwriting another session.
 */

async function writeGroup(previous, next) {

  const db = await openVaultDB();

  try {

    await new Promise((resolve, reject) => {

      const tx = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store = tx.objectStore(STORE_NAME);

      const request = store.get(RECORD_KEY);

      request.onsuccess = () => {

        try {

          const existing =
            normalizeGroup(request.result);

          if (
            (existing?.revision || null) !==
            (previous?.revision || null)
          ) {

            tx.abort();

            return;
          }

          if (next) {

            store.put(next, RECORD_KEY);

          } else {

            store.delete(RECORD_KEY);
          }

        } catch {

          tx.abort();
        }
      };

      tx.oncomplete = () => resolve();

      tx.onabort = () => reject(
        new Error("Local vault changed or write failed")
      );

      tx.onerror = () => reject(
        tx.error || new Error("Storage error")
      );
    });

  } finally {

    db.close();
  }
}

function selectRecord(address) {

  const item = vaultGroup?.wallets.find(
    wallet => wallet.address === address
  );

  if (!item) return null;

  return {

    ...item,

    key: vaultGroup.key,

    pinLength: vaultGroup.pinLength
  };
}

async function refreshLocalWallet() {

  const epoch = sessionEpoch;

  localStorageReady = false;

  renderLocalLaunch();

  try {

    const loaded = await readGroup();

    if (epoch !== sessionEpoch) return;

    vaultGroup = loaded;

    localRecord = vaultGroup
      ? selectRecord(vaultGroup.home)
      : null;

    localStorageError = false;

  } catch {

    if (epoch !== sessionEpoch) return;

    localStorageError = true;

  } finally {

    if (epoch === sessionEpoch) {

      localStorageReady = true;

      renderLocalLaunch();
    }
  }
}

/* Existing PIN derivation, unchanged */

function validPin(pin) {

  return /^(?:[0-9]{6}|[0-9]{8})$/.test(pin);
}

async function newDeviceKey() {

  return crypto.subtle.generateKey(

    {name: "HMAC", hash: "SHA-256", length: 256},

    false,

    ["sign"]
  );
}

async function vaultPassword(pin, key) {

  if (!validPin(pin)) {
    throw new Error("Invalid PIN");
  }

  const result = new Uint8Array(

    await crypto.subtle.sign(

      "HMAC",

      key,

      new TextEncoder().encode(
        "KRYNT-LOCAL-PIN-R1:" + pin
      )
    )
  );

  const password = Array.from(
    result,
    byte => byte.toString(16).padStart(2, "0")
  ).join("");

  result.fill(0);

  return password;
}

/* Launch */

function renderLocalLaunch() {

  const saved = Boolean(vaultGroup);

  const unavailable =
    !localStorageReady || localStorageError;

  $("createWallet").hidden =
    saved || unavailable;

  $("importWallet").hidden =
    saved || unavailable;

  $("unlockWallet").hidden = !saved;

  $("unlockWallet").disabled =
    unavailable || Boolean(job);

  // Deletion is available after unlocking,
  // not directly from the lock screen.

  $("forgetWallet").hidden = true;

  $("localAddress").textContent =

    localStorageError

      ? "Local storage unavailable."

      : !localStorageReady

        ? "Checking local wallet..."

        : saved

          ? vaultGroup.wallets.length +
            (vaultGroup.wallets.length === 1
              ? " Wallet"
              : " Wallets")

          : "";

  $("saveLocalWallet").hidden = saved;

  const ready =
    saved && Boolean(sessionPassword);

  $("settingsCreate").disabled = !ready;
  $("settingsImport").disabled = !ready;
  $("settingsWallets").disabled = !ready;
}

function updateMultiHeader() {

  if (!current) return;

  const wallets = vaultGroup?.wallets || [];

  const index = wallets.findIndex(
    wallet => wallet.address === current.address
  );

  const caption =
    document.querySelector(".identity small");

  if (caption) {

    caption.textContent = index >= 0

      ? "Mainnet / " +
        (index + 1) + "/" + wallets.length

      : "Mainnet";
  }

  $("shortAddress").setAttribute(

    "aria-label",

    wallets.length > 1
      ? "Switch to next wallet"
      : "Manage wallet"
  );

  renderLocalLaunch();
}

/* Save the first wallet */

function offerLocalSave() {

  if (
    !current ||
    !verified ||
    vaultGroup ||
    !localStorageReady ||
    localStorageError ||
    job
  ) return;

  setupPad.reset();

  $("newPin").value = "";
  $("confirmPin").value = "";

  $("pinSetupStatus").textContent =
    "Choose your PIN.";

  openSheet("localSetup");
}

$("saveLocalWallet").onclick = offerLocalSave;

$("skipPin").onclick = () => {

  if (!job) closeSheet();
};

$("savePin").onclick = async () => {

  if (
    job || vaultGroup || !current ||
    !verified || !worker
  ) return;

  const pin = $("newPin").value;

  if (
    !/^[0-9]{6}$/.test(pin) ||
    pin !== $("confirmPin").value
  ) {

    $("pinSetupStatus").textContent =
      "Check your PIN.";

    return;
  }

  if (
    /^(\d)\1+$/.test(pin) ||
    "01234567890123456789".includes(pin) ||
    "98765432109876543210".includes(pin)
  ) {

    $("pinSetupStatus").textContent =
      "Choose a less predictable PIN.";

    return;
  }

  job = "local-save";

  syncControls();

  const session = worker;
  const epoch = sessionEpoch;

  $("pinSetupStatus").textContent =
    "Encrypting wallet...";

  try {

    const key = await newDeviceKey();

    const password = await vaultPassword(
      pin,
      key
    );

    if (
      epoch !== sessionEpoch ||
      worker !== session ||
      job !== "local-save"
    ) return;

    localPending = {

      key,
      password,
      session,
      epoch,

      previous: null,

      pinLength: 6,

      address: current.address,

      walletId: current.walletId
    };

    worker.postMessage({

      type: "backup",

      password
    });

  } catch {

    if (epoch === sessionEpoch) {
      failMulti("local-save");
    }
  }
};

/* Add another wallet with the existing PIN */

function beginAdditional(mode) {

  if (
    job ||
    !vaultGroup ||
    !sessionPassword ||
    !current ||
    !verified
  ) return;

  if (vaultGroup.wallets.length >= MAX_WALLETS) {

    alert("Maximum 20 wallets.");

    return;
  }

  multiReturn = current.address;

  multiAdding = true;

  resetSession(true);

  showLaunch();

  if (mode === "create") {

    openSheet("selection");

  } else {

    openRecovery("restore", "words");
  }
}

$("settingsCreate").onclick =
  () => beginAdditional("create");

$("settingsImport").onclick =
  () => beginAdditional("import");

function saveAdditionalWallet() {

  if (
    !multiAdding ||
    !vaultGroup ||
    !sessionPassword ||
    !current ||
    !verified ||
    !worker ||
    job
  ) return;

  const duplicate =
    selectRecord(current.address);

  if (duplicate) {

    multiAdding = false;
    multiReturn = null;

    switchWallet(duplicate.address);

    return;
  }

  if (vaultGroup.wallets.length >= MAX_WALLETS) {

    returnToSavedWallet();

    return;
  }

  job = "local-save";

  localPending = {

    key: vaultGroup.key,

    password: sessionPassword,

    session: worker,

    epoch: sessionEpoch,

    previous: vaultGroup,

    pinLength: vaultGroup.pinLength,

    address: current.address,

    walletId: current.walletId
  };

  openSheet("wallets");

  renderWalletManager();

  $("multiStatus").textContent =
    "Encrypting new wallet...";

  syncControls();

  try {

    worker.postMessage({

      type: "backup",

      password: sessionPassword
    });

  } catch {

    failMulti("local-save");
  }
}

$("retryWalletSave").onclick =
  saveAdditionalWallet;

async function finishLocalSave(data) {

  const pending = localPending;

  if (
    !pending ||
    !current ||
    pending.session !== worker ||
    pending.epoch !== sessionEpoch ||
    pending.address !== current.address ||
    data.address !== pending.address ||
    typeof data.contents !== "string" ||
    data.contents.length > 24000
  ) {

    failMulti("local-save");

    return;
  }

  const wallets = [
    ...(pending.previous?.wallets || [])
  ];

  let number = 1;

  while (wallets.some(
    wallet => wallet.name ===
      "Wallet " + String(number).padStart(2, "0")
  )) {
    number++;
  }

  wallets.push({

    address: pending.address,

    walletId: pending.walletId,

    contents: data.contents,

    name:
      "Wallet " + String(number).padStart(2, "0")
  });

  const next = {

    version: 2,

    revision: crypto.randomUUID(),

    key: pending.key,

    pinLength: pending.pinLength,

    home: pending.address,

    wallets
  };

  try {

    await writeGroup(pending.previous, next);

    if (
      pending.epoch !== sessionEpoch ||
      pending.session !== worker ||
      job !== "local-save"
    ) return;

    vaultGroup = next;

    sessionPassword = pending.password;

    localRecord = selectRecord(pending.address);

    localPending = null;

    multiAdding = false;
    multiReturn = null;

    job = "";

    renderLocalLaunch();

    syncControls();

    hideSheet();

    showDashboard();

  } catch {

    if (pending.epoch === sessionEpoch) {
      failMulti("local-save");
    }
  }
}

/* Unlock and switching */

$("unlockWallet").onclick = () => {

  if (!vaultGroup || job || localStorageError) {
    return;
  }

  localRecord = selectRecord(vaultGroup.home);

  $("lockedAddress").textContent =
    $("localAddress").textContent;

  $("pinUnlockStatus").textContent = "";

  openSheet("localUnlock");

  unlockPad.reset();
};

$("submitPin").onclick = async () => {

  if (job || !localRecord) return;

  const pin = $("unlockPin").value;

  if (
    !validPin(pin) ||
    pin.length !== localRecord.pinLength
  ) return;

  job = "local-unlock";

  const epoch = sessionEpoch;

  $("pinUnlockStatus").textContent =
    "Unlocking...";

  syncControls();

  try {

    const password = await vaultPassword(
      pin,
      localRecord.key
    );

    if (
      epoch !== sessionEpoch ||
      job !== "local-unlock"
    ) return;

    restoreSavedWallet(localRecord, password);

  } catch {

    if (epoch === sessionEpoch) {
      failMulti("local-unlock");
    }
  }
};

function restoreSavedWallet(record, password) {

  if (!record || !password) return;

  job = "local-unlock";

  localRecord = record;

  syncControls();

  try {

    makeWorker();

    pendingUnlock = {

      record,

      password,

      session: worker,

      epoch: sessionEpoch
    };

    worker.postMessage({

      type: "restore",

      mode: "file",

      contents: record.contents,

      password
    });

  } catch {

    failMulti("local-unlock");
  }
}

function finishLocalUnlock(data) {

  const pending = pendingUnlock;

  if (
    !pending ||
    pending.session !== worker ||
    pending.epoch !== sessionEpoch ||
    data.restored !== true ||
    data.address !== pending.record.address ||
    data.wallet_id !== pending.record.walletId
  ) {

    failMulti("local-unlock");

    return;
  }

  current = {

    address: data.address,

    walletId: data.wallet_id
  };

  sessionPassword = pending.password;

  pendingUnlock = null;

  verified = true;

  job = "";

  clearInputs();

  syncControls();

  hideSheet();

  showDashboard();
}

function switchWallet(address) {

  if (
    job ||
    !sessionPassword ||
    !vaultGroup
  ) return;

  const record = selectRecord(address);

  if (!record) return;

  const password = sessionPassword;

  resetSession(true);

  multiAdding = false;
  multiReturn = null;

  restoreSavedWallet(record, password);
}

function cycleWallet() {

  if (job || !current || !verified) return;

  if (!vaultGroup || !sessionPassword) {

    offerLocalSave();

    return;
  }

  const wallets = vaultGroup.wallets;

  if (wallets.length === 1) {

    openWalletManager();

    return;
  }

  const index = wallets.findIndex(
    wallet => wallet.address === current.address
  );

  const next =
    wallets[(index + 1) % wallets.length];

  switchWallet(next.address);
}

function returnToSavedWallet() {

  const address =
    multiReturn || vaultGroup?.home;

  const password = sessionPassword;

  resetSession(true);

  multiAdding = false;
  multiReturn = null;

  hideSheet();

  const record = selectRecord(address);

  if (!record || !password) {

    resetSession();

    showLaunch();

    return;
  }

  restoreSavedWallet(record, password);
}

/* Wallet management */

function openWalletManager() {

  if (
    job ||
    !vaultGroup ||
    !sessionPassword ||
    !current
  ) return;

  $("multiStatus").textContent = "";

  renderWalletManager();

  openSheet("wallets");
}

$("settingsWallets").onclick =
  openWalletManager;

function renderWalletManager() {

  const wallets = vaultGroup?.wallets || [];

  const list = $("walletList");

  list.replaceChildren();

  $("walletCount").textContent =
    wallets.length + " / " + MAX_WALLETS;

  wallets.forEach(wallet => {

    const button =
      document.createElement("button");

    button.type = "button";

    button.className = "wallet-item";

    const selected =
      wallet.address === current?.address;

    button.classList.toggle(
      "selected",
      selected
    );

    button.disabled =
      Boolean(job) || multiAdding;

    const name =
      document.createElement("strong");

    name.textContent = wallet.name;

    const address =
      document.createElement("small");

    address.textContent =

      wallet.address.slice(0, 8) +

      "..." +

      wallet.address.slice(-6);

    button.append(name, address);

    button.onclick = () => {

      if (!job && !multiAdding) {

        switchWallet(wallet.address);
      }
    };

    list.append(button);
  });

  const index = wallets.findIndex(
    wallet => wallet.address === current?.address
  );

  const disabled =
    Boolean(job) || multiAdding || index < 0;

  $("walletLabel").value =
    wallets[index]?.name || "";

  $("walletLabel").disabled = disabled;

  $("renameWallet").disabled = disabled;

  $("walletUp").disabled =
    disabled || index <= 0;

  $("walletDown").disabled =
    disabled || index >= wallets.length - 1;

  $("removeWallet").disabled = disabled;

  $("retryWalletSave").hidden =
    !multiAdding || !current || Boolean(job);
}

async function editWallets(action) {

  if (
    job || multiAdding || !current ||
    !vaultGroup || !sessionPassword
  ) return;

  const previous = vaultGroup;

  const wallets = previous.wallets.map(
    wallet => ({...wallet})
  );

  const index = wallets.findIndex(
    wallet => wallet.address === current.address
  );

  if (index < 0) return;

  if (action === "rename") {

    const name = $("walletLabel").value.trim();

    if (!name || name.length > 32) return;

    wallets[index].name = name;

  } else if (action === "up") {

    if (index === 0) return;

    [wallets[index - 1], wallets[index]] =
      [wallets[index], wallets[index - 1]];

  } else if (action === "down") {

    if (index === wallets.length - 1) return;

    [wallets[index + 1], wallets[index]] =
      [wallets[index], wallets[index + 1]];

  } else if (action === "remove") {

    if (!confirm(

      "Remove " + wallets[index].name +
      " from this device?\n\n" +

      "You must have its verified recovery " +
      "words and Wallet ID or recovery file."

    )) return;

    if (!confirm(
      "Confirm permanent removal of the local copy."
    )) return;

    wallets.splice(index, 1);

  } else {

    return;
  }

  const next = wallets.length

    ? {

        ...previous,

        revision: crypto.randomUUID(),

        home: wallets.some(
          wallet => wallet.address === previous.home
        )

          ? previous.home

          : wallets[0].address,

        wallets
      }

    : null;

  const epoch = sessionEpoch;

  job = "multi-edit";

  renderWalletManager();

  syncControls();

  try {

    await writeGroup(previous, next);

    if (epoch !== sessionEpoch) return;

    vaultGroup = next;

    job = "";

    if (!next) {

      localRecord = null;

      resetSession();

      showLaunch();

      hideSheet();

      return;
    }

    if (action === "remove") {

      switchWallet(
        wallets[Math.min(index, wallets.length - 1)]
          .address
      );

      return;
    }

    localRecord = selectRecord(current.address);

    updateMultiHeader();

    renderWalletManager();

    syncControls();

    $("multiStatus").textContent = "Saved.";

  } catch {

    if (epoch !== sessionEpoch) return;

    job = "";

    renderWalletManager();

    syncControls();

    $("multiStatus").textContent =
      "Save failed. Reopen KRYNT before retrying.";
  }
}

$("renameWallet").onclick =
  () => editWallets("rename");

$("walletUp").onclick =
  () => editWallets("up");

$("walletDown").onclick =
  () => editWallets("down");

$("removeWallet").onclick =
  () => editWallets("remove");

/* Failure handling */

function failMulti(operation) {

  localPending = null;

  pendingUnlock = null;

  job = "";

  if (operation === "local-unlock") {

    resetSession();

    showLaunch();

    openSheet("localUnlock");

    $("pinUnlockStatus").textContent =
      "Incorrect PIN or unavailable wallet.";

  } else if (multiAdding) {

    renderWalletManager();

    $("multiStatus").textContent =
      "Wallet not saved. Retry or use recovery.";

  } else {

    $("pinSetupStatus").textContent =
      "Could not save wallet on this device.";
  }

  syncControls();
}

window.addEventListener("pageshow", () => {

  if (!current && !job && !multiAdding) {

    refreshLocalWallet();
  }
});

refreshLocalWallet();

/* KRYNT_PINPAD_R2 */

function savedPinLength() {

  return localRecord?.pinLength === 6
    ? 6
    : 8;
}

$("unlockWallet").textContent = "Open Wallet";

function createPinPad(panelId, mode) {

  const panel = $(panelId);
  const title = panel.querySelector("h2");

  const subtitle =
    panel.querySelector(".section-title p");

  if (subtitle) {
    subtitle.hidden = true;
  }

  const ids = mode === "setup"

    ? ["newPin", "confirmPin", "savePin"]

    : ["unlockPin", "submitPin"];

  ids.forEach(id => {

    $(id).hidden = true;

    $(id).tabIndex = -1;
  });

  const root =
    document.createElement("div");

  root.className = "pin-pad";

  const display =
    document.createElement("div");

  display.className = "pin-display";

  display.setAttribute(
    "aria-label",
    "PIN entry"
  );

  const keyboard =
    document.createElement("div");

  keyboard.className = "pin-keyboard";

  root.append(display, keyboard);

  panel.querySelector(".section-title")
    .after(root);

  let digits = "";
  let first = "";
  let confirming = false;
  let revealed = -1;
  let timer = null;
  let submitting = false;

  function length() {

    return mode === "setup"
      ? 6
      : savedPinLength();
  }

  function paint() {

    display.replaceChildren();

    for (let i = 0; i < length(); i++) {

      const character =
        document.createElement("span");

      character.className = "pin-character";

      character.textContent =
        i === revealed && i < digits.length
          ? digits[i]
          : "*";

      character.classList.toggle(
        "filled",
        i < digits.length
      );

      character.setAttribute(
        "aria-hidden",
        "true"
      );

      display.append(character);
    }

    display.setAttribute(
      "aria-label",
      digits.length + " of " +
      length() + " digits entered"
    );
  }

  function reset() {

    clearTimeout(timer);

    digits = "";
    first = "";
    confirming = false;
    revealed = -1;
    submitting = false;

    title.textContent = mode === "setup"
      ? "Create PIN"
      : "Enter PIN";

    paint();
  }

  function submit() {

    const value = digits;

    digits = "";
    revealed = -1;

    if (mode === "unlock") {

      $("unlockPin").value = value;

      reset();

      $("submitPin").click();

      $("unlockPin").value = "";

      return;
    }

    if (!confirming) {

      first = value;
      confirming = true;
      submitting = false;

      title.textContent = "Confirm PIN";

      $("pinSetupStatus").textContent = "";

      paint();

      return;
    }

    if (value !== first) {

      reset();

      $("pinSetupStatus").textContent =
        "PINs do not match. Try again.";

      return;
    }

    $("newPin").value = first;

    $("confirmPin").value = value;

    reset();

    $("savePin").click();

    $("newPin").value = "";
    $("confirmPin").value = "";
  }

  function press(key) {

    if (job || submitting) return;

    if (key === "delete") {

      clearTimeout(timer);

      digits = digits.slice(0, -1);

      revealed = -1;

      paint();

      return;
    }

    if (digits.length >= length()) {
      return;
    }

    digits += key;

    revealed = digits.length - 1;

    paint();

    clearTimeout(timer);

    submitting = digits.length === length();

    timer = setTimeout(() => {

      revealed = -1;

      paint();

      if (submitting) {
        submit();
      }

    }, 350);
  }

  const keys = [
    "1", "2", "3",
    "4", "5", "6",
    "7", "8", "9",
    "",  "0", "delete"
  ];

  keys.forEach(key => {

    if (!key) {

      keyboard.append(
        document.createElement("div")
      );

      return;
    }

    const button =
      document.createElement("button");

    button.type = "button";

    button.className = "pin-key";

    button.textContent =
      key === "delete" ? "⌫" : key;

    button.setAttribute(
      "aria-label",
      key === "delete" ? "Delete" : key
    );

    button.onclick = () => press(key);

    keyboard.append(button);
  });

  reset();

  return { reset };
}

const setupPad =
  createPinPad("localSetup", "setup");

const unlockPad =
  createPinPad("localUnlock", "unlock");

function resetPinPads() {

  setupPad.reset();

  unlockPad.reset();
}



/* KRYNT_NETWORK_R03 */

let balanceTimer = null;
let balanceController = null;
let balanceGeneration = 0;

function decimalAmount(value, decimals) {

  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value)
  ) {
    return "—";
  }

  const units = BigInt(value);
  const scale = 10n ** BigInt(decimals);

  const whole = units / scale;

  const fraction = (units % scale)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");

  return whole.toString() +
    (fraction ? "." + fraction : "");
}

const balanceRows = Array.from(
  document.querySelectorAll(".assets .asset")
);

const refreshButton =
  document.createElement("button");

refreshButton.type = "button";
refreshButton.className = "balance-refresh";
refreshButton.textContent = "Refresh balances";

document.querySelector(".assets")
  .after(refreshButton);

function displayBalance(element, value) {

  if (!element) return;

  element.dataset.original = value;

  element.textContent = hiddenBalance
    ? "••••••"
    : value;
}

function stopBalanceRefresh() {

  balanceGeneration++;

  clearTimeout(balanceTimer);

  balanceController?.abort();

  balanceController = null;

  balanceRows.forEach(row => {

    row.querySelectorAll("[data-private]")
      .forEach(element => {

        displayBalance(element, "—");
      });
  });

  refreshButton.textContent =
    "Refresh balances";
}

async function refreshBalances() {

  if (!current || !verified) return;

  clearTimeout(balanceTimer);

  balanceController?.abort();

  const generation = ++balanceGeneration;

  const address = current.address;

  const controller = new AbortController();

  balanceController = controller;

  refreshButton.disabled = true;

  refreshButton.textContent =
    "Synchronizing...";

  try {

    const query = new URLSearchParams({
      address
    });

    const response = await fetch(

      "/api/balances?" + query,

      {
        cache: "no-store",
        signal: controller.signal
      }
    );

    const data = await response.json();

    if (!response.ok) {

      const codes = Object.values(
        data.diagnostics || {}
      ).filter(code =>
        /^HTTP_[0-9]{3}$/.test(code)
      );

      throw new Error(
        codes.length
          ? [...new Set(codes)].join("/")
          : "HTTP_" + response.status
      );
    }

    if (
      generation !== balanceGeneration ||
      !current ||
      current.address !== address
    ) {
      return;
    }

    if (data.network !== -239) {
      throw new Error("Network mismatch");
    }

    const gram = data.gram

      ? decimalAmount(data.gram.balance, 9)

      : "—";

    const usdt = data.usdt

      ? decimalAmount(data.usdt.balance, 6)

      : "—";

    displayBalance(

      balanceRows[0]
        ?.querySelector(".asset-value span"),

      gram
    );

    displayBalance(

      balanceRows[1]
        ?.querySelector(".asset-value span"),

      usdt
    );

    refreshButton.textContent =
      gram === "—" || usdt === "—"

        ? "Partial balance / Refresh"

        : "Balances updated";

  } catch (error) {

    if (generation !== balanceGeneration) {
      return;
    }

    refreshButton.textContent =
      /^HTTP_[0-9]{3}(\/HTTP_[0-9]{3})*$/
        .test(error.message)

        ? error.message.replace(/HTTP_/g, "API ") +
          " / Retry"

        : "Offline / Retry";

    balanceRows.forEach(row => {

      row.querySelectorAll("[data-private]")
        .forEach(element => {
          displayBalance(element, "—");
        });
    });

  } finally {

    if (generation === balanceGeneration) {

      refreshButton.disabled = false;

      if (current && verified) {

        balanceTimer = setTimeout(
          refreshBalances,
          30000
        );
      }
    }
  }
}

refreshButton.onclick = refreshBalances;



/* KRYNT_TRANSFER_UI */

let transferDraft = null;

function resetTransfer() {

  transferDraft = null;

  $("sendRecipient").value = "";
  $("sendAmount").value = "";

  $("calculateFee").disabled = false;

  $("transferStatus").textContent = "";

  $("transferReview").hidden = true;
}

function transferAlive(draft) {

  return transferDraft === draft &&
    job === "transfer-preview" &&
    worker === draft.session &&
    current?.address === draft.sender &&
    verified;
}

$("copyReceive").onclick = async () => {

  if (!current || !verified) return;

  try {

    await navigator.clipboard.writeText(
      current.address
    );

    $("receiveStatus").textContent =
      "Address copied. Do not fund yet.";

  } catch {

    $("receiveStatus").textContent =
      "Clipboard unavailable.";
  }
};

$("calculateFee").onclick = async () => {

  if (job || !current || !verified || !worker) {
    return;
  }

  const recipient = $("sendRecipient").value.trim();

  const amount = $("sendAmount").value.trim();

  if (
    !/^[A-Za-z0-9_+/-]{48}$/.test(recipient) ||
    !/^\d{1,20}(\.\d{1,9})?$/.test(amount)
  ) {

    $("transferStatus").textContent =
      "Check recipient and amount.";

    return;
  }

  const draft = {

    sender: current.address,

    walletId: current.walletId,

    recipient,

    amount,

    session: worker
  };

  transferDraft = draft;

  job = "transfer-preview";

  syncControls();

  $("calculateFee").disabled = true;

  $("transferReview").hidden = true;

  $("transferStatus").textContent =
    "Checking blockchain...";

  try {

    const query = new URLSearchParams({
      address: draft.sender
    });

    const response = await fetch(
      "/api/wallet-state?" + query,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(20000)
      }
    );

    if (!response.ok) {
      throw new Error("Account unavailable");
    }

    const state = await response.json();

    if (!transferAlive(draft)) return;

    if (
      state.network !== -239 ||
      (!state.deploy &&
        state.wallet_id !== draft.walletId)
    ) {
      throw new Error("Wallet mismatch");
    }

    draft.balance = state.balance;
    draft.seqno = state.seqno;
    draft.deploy = state.deploy;

    $("transferStatus").textContent =
      "Preparing transfer...";

    worker.postMessage({

      type: "preview-gram",

      recipient,

      amount,

      seqno: state.seqno,

      valid_until:
        Math.floor(Date.now() / 1000) + 120,

      deploy: state.deploy
    });

  } catch {

    if (transferAlive(draft)) {
      fail("transfer-preview");
    }
  }
};

async function finishTransferPreview(preview) {

  const draft = transferDraft;

  if (!draft || !transferAlive(draft)) return;

  try {

    $("transferStatus").textContent =
      "Estimating network fee...";

    // Avoid consecutive requests without an API key.

    await new Promise(
      resolve => setTimeout(resolve, 1100)
    );

    if (!transferAlive(draft)) return;

    const response = await fetch(
      "/api/estimate-fee",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({

          address: draft.sender,

          body: preview.body,

          init_code: preview.init_code,

          init_data: preview.init_data
        }),
        signal: AbortSignal.timeout(20000)
      }
    );

    if (!response.ok) {
      throw new Error("Fee unavailable");
    }

    const result = await response.json();

    if (!transferAlive(draft)) return;

    if (
      result.network !== -239 ||
      !/^\d+$/.test(result.estimated_fee) ||
      !/^\d+$/.test(preview.amount_nano)
    ) {
      throw new Error("Invalid estimate");
    }

    const amount = BigInt(preview.amount_nano);

    const fee = BigInt(result.estimated_fee);

    const total = amount + fee;

    $("reviewRecipient").textContent =
      "To: " + draft.recipient;

    $("reviewAmount").textContent =
      "Amount: " +
      decimalAmount(amount.toString(), 9) +
      " GRAM";

    $("reviewFee").textContent =
      "Estimated fee: " +
      decimalAmount(fee.toString(), 9) +
      " GRAM";

    $("reviewTotal").textContent =
      "Estimated total: " +
      decimalAmount(total.toString(), 9) +
      " GRAM";

    $("transferReview").hidden = false;

    $("transferStatus").textContent =

      total > BigInt(draft.balance)

        ? "Insufficient balance."

        : "Preview only. Broadcasting disabled.";

    job = "";

    $("calculateFee").disabled = false;

    syncControls();

  } catch {

    if (transferAlive(draft)) {
      fail("transfer-preview");
    }
  }
}

paintSwitch("result", "words");
paintSwitch("recovery", "words");

updateSuffix();
syncControls();

`;
