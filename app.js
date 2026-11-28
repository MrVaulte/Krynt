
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

/* Word entry */

wordInputs.forEach((input, index) => {

  input.addEventListener("input", () => {

    input.value = input.value
      .toLowerCase()
      .replace(/[^a-z]/g, "");
  });

  input.addEventListener("keydown", event => {

    if (
      event.key === "Enter" ||
      event.key === " "
    ) {
      event.preventDefault();

      wordInputs[index + 1]?.focus();
    }
  });

  input.addEventListener("paste", event => {

    const text = event.clipboardData
      ?.getData("text")
      .trim()
      .toLowerCase();

    if (!text) return;

    const parts = text.split(/\s+/);

    if (
      parts.length <= 1 ||
      parts.length > 24 - index ||
      !parts.every(word => /^[a-z]+$/.test(word))
    ) {
      return;
    }

    event.preventDefault();

    parts.forEach((word, offset) => {

      wordInputs[index + offset].value =
        word;
    });

    wordInputs[
      Math.min(index + parts.length, 23)
    ].focus();
  });
});

$("standardId").onclick = () => {

  $("importWalletId").value =
    "2147483409";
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
    "Lock wallet? Recovery will be required."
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

paintSwitch("result", "words");
paintSwitch("recovery", "words");

updateSuffix();
syncControls();

`;
