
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

function resetSession() {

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

  resetSession();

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

  resetSession();
  showPanel("selection");
};

$("cancelSearch").onclick = () => {

  resetSession();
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

  job = operation;

  syncControls();

  $("recoveryStatus").textContent =
    "Checking recovery...";

  try {

    const data = await recoveryData();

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
          showDashboard();
          hideSheet();
          offerLocalSave();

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

        showDashboard();

        hideSheet();

        offerLocalSave();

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

  if (
    operation === "local-save" ||
    operation === "local-unlock"
  ) {

    localPending = null;
    job = "";

    if (operation === "local-unlock") {

      worker?.terminate();
      worker = null;

      $("pinUnlockStatus").textContent =
        "Incorrect PIN or damaged local wallet.";

    } else {

      $("pinSetupStatus").textContent =
        "Could not save wallet on this device.";
    }

    syncControls();
    return;
  }

  job = "";

  if (operation === "create") {

    resetSession();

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

$("shortAddress").onclick = () => {

  openSheet("receive");
};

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



/* KRYNT_LOCAL_VAULT_R1 */

const DB_NAME = "krynt-local-vault";
const STORE_NAME = "wallets";
const RECORD_KEY = "mainnet-v5r1";

let localRecord = null;
let localPending = null;
let localStorageReady = false;
let localStorageError = false;

/* IndexedDB */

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

async function vaultDB(mode, action) {

  const db = await openVaultDB();

  try {

    return await new Promise((resolve, reject) => {

      const tx = db.transaction(STORE_NAME, mode);
      const request = action(tx.objectStore(STORE_NAME));

      tx.oncomplete = () => resolve(request.result);

      tx.onabort = () => reject(
        tx.error || new Error("Transaction aborted")
      );

      tx.onerror = () => reject(
        tx.error || new Error("Database error")
      );
    });

  } finally {
    db.close();
  }
}

async function refreshLocalWallet() {

  localStorageReady = false;

  renderLocalLaunch();

  try {

    localRecord = await vaultDB(
      "readonly",
      store => store.get(RECORD_KEY)
    ) || null;

    localStorageError = false;

  } catch {

    localStorageError = true;

  } finally {

    localStorageReady = true;

    renderLocalLaunch();
  }
}

/* PIN and device key */

function validPin(pin) {

  return /^(?:[0-9]{6}|[0-9]{8})$/.test(pin);
}

async function newDeviceKey() {

  return await crypto.subtle.generateKey(
    { name: "HMAC", hash: "SHA-256", length: 256 },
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
    b => b.toString(16).padStart(2, "0")
  ).join("");

  result.fill(0);

  return password;
}

/* Launch screen */

function renderLocalLaunch() {

  const saved = Boolean(localRecord);

  $("createWallet").hidden =
    saved || !localStorageReady;

  $("importWallet").hidden =
    saved || !localStorageReady;

  $("unlockWallet").hidden = !saved;
  $("forgetWallet").hidden = !saved;

  $("unlockWallet").disabled =
    !localStorageReady || localStorageError;

  $("forgetWallet").disabled =
    !localStorageReady || localStorageError;

  $("localAddress").textContent =

    localStorageError
      ? "Local storage unavailable. Reopen the app."

      : !localStorageReady
        ? "Checking local wallet..."

        : saved && validAddress(localRecord.address)
          ? localRecord.address.slice(0, 4) +
            "..." +
            localRecord.address.slice(-4)

          : saved
            ? "Saved wallet"
            : "";

  $("saveLocalWallet").hidden = saved;
}

/* Setup */

function offerLocalSave() {

  setupPad.reset();

  if (
    !current ||
    !verified ||
    localRecord ||
    !localStorageReady ||
    localStorageError ||
    job
  ) return;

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
    job ||
    !worker ||
    !current ||
    !verified ||
    localRecord
  ) return;

  const pin = $("newPin").value;

  if (!/^[0-9]{6}$/.test(pin)) {

    $("pinSetupStatus").textContent =
      "Enter exactly 6 digits.";

    return;
  }

  if (pin !== $("confirmPin").value) {

    $("pinSetupStatus").textContent =
      "PINs do not match.";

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

  $("pinSetupStatus").textContent =
    "Encrypting wallet...";

  const session = worker;

  try {

    const key = await newDeviceKey();
    const password = await vaultPassword(pin, key);

    if (worker !== session || job !== "local-save") {
      return;
    }

    localPending = {
      key,
      address: current.address,
      walletId: current.walletId
    };

    worker.postMessage({
      type: "backup",
      password
    });

    $("newPin").value = "";
    $("confirmPin").value = "";

  } catch {

    fail("local-save");
  }
};

/* Save only encrypted container and device key */

async function finishLocalSave(data) {

  const pending = localPending;

  if (
    !pending ||
    !current ||
    pending.address !== current.address ||
    data.address !== pending.address ||
    typeof data.contents !== "string" ||
    data.contents.length > 24000
  ) {

    fail("local-save");
    return;
  }

  const record = {
    version: 1,
    pinLength: 6,
    address: pending.address,
    walletId: pending.walletId,
    key: pending.key,
    contents: data.contents
  };

  try {

    // add, not put: never overwrite an existing wallet.

    await vaultDB(
      "readwrite",
      store => store.add(record, RECORD_KEY)
    );

    const saved = await vaultDB(
      "readonly",
      store => store.get(RECORD_KEY)
    );

    if (
      !saved ||
      saved.address !== record.address ||
      saved.walletId !== record.walletId ||
      saved.contents !== record.contents ||
      !saved.key
    ) {

      throw new Error("Storage verification failed");
    }

    localRecord = saved;
    localPending = null;

    renderLocalLaunch();

    if (job !== "local-save" || !current) return;

    job = "";

    syncControls();

    hideSheet();

    showDashboard();

  } catch {

    await refreshLocalWallet();

    if (job === "local-save") {
      fail("local-save");
    }
  }
}

/* Unlock */

$("unlockWallet").onclick = () => {

  if (!localRecord || job || localStorageError) return;

  $("unlockPin").value = "";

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
    pin.length !== savedPinLength()
  ) {

    $("pinUnlockStatus").textContent =
      "Enter your PIN.";

    return;
  }

  job = "local-unlock";

  syncControls();

  $("pinUnlockStatus").textContent =
    "Unlocking...";

  $("unlockPin").value = "";

  const record = localRecord;

  try {

    const password = await vaultPassword(
      pin,
      record.key
    );

    if (job !== "local-unlock") return;

    makeWorker();

    worker.postMessage({
      type: "restore",
      mode: "file",
      contents: record.contents,
      password
    });

  } catch {

    fail("local-unlock");
  }
};

$("unlockPin").addEventListener("keydown", event => {

  if (event.key === "Enter") {
    $("submitPin").click();
  }
});

function finishLocalUnlock(data) {

  if (
    !localRecord ||
    data.restored !== true ||
    !validAddress(data.address) ||
    data.address !== localRecord.address ||
    data.wallet_id !== localRecord.walletId
  ) {

    fail("local-unlock");
    return;
  }

  current = {
    address: data.address,
    walletId: data.wallet_id
  };

  verified = true;
  job = "";

  clearInputs();
  syncControls();

  showDashboard();

  hideSheet();
}

/* Delete local copy only */

$("forgetWallet").onclick = async () => {

  if (!localRecord || job) return;

  if (!confirm(
    "Delete the saved wallet from this device? " +
    "You must have your recovery words and Wallet ID " +
    "or encrypted recovery file."
  )) return;

  try {

    await vaultDB(
      "readwrite",
      store => store.delete(RECORD_KEY)
    );

    resetSession();

    await refreshLocalWallet();

    showLaunch();

    hideSheet();

  } catch {

    $("localAddress").textContent =
      "Could not delete local wallet.";
  }
};

window.addEventListener("pageshow", () => {

  if (!current && !job) {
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

paintSwitch("result", "words");
paintSwitch("recovery", "words");

updateSuffix();
syncControls();

`;
