
import { CSS } from "./style.js";
import { JS } from "./app.js";
import { CORE } from "./wallet-core.js";

export default {
  async fetch(request) {

    const routes = {
      "/": [HTML, "text/html"],
      "/style.css": [CSS, "text/css"],
      "/app.js": [JS, "application/javascript"],
      "/wallet-core.js": [CORE, "application/javascript"]
    };

    const path = new URL(request.url).pathname;

    if (!Object.hasOwn(routes, path)) {
      return new Response("Not Found", {
        status: 404
      });
    }

    const [body, type] = routes[path];

    return new Response(body, {
      headers: {
        "Content-Type": type + "; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",

        "Content-Security-Policy":
          "default-src 'none'; " +
          "script-src 'self' 'wasm-unsafe-eval'; " +
          "style-src 'self'; " +
          "worker-src 'self'; " +
          "img-src data:; " +
          "connect-src 'none'; " +
          "object-src 'none'; " +
          "base-uri 'none'; " +
          "form-action 'none'"
      }
    });
  }
};

const icons = {
  send: '<path d="M6 18L18 6M6 6h12v12"/>',
  receive: '<path d="M18 6L6 18M6 6v12h12"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10 5c7-1 12 7 12 7l-3 4M6 6l-4 6s5 9 15 6"/>',
  settings: '<path d="M10 2h4l1 3 3 1 3-1 2 4-2 2v2l2 2-2 4-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-4 2-2v-2L1 9l2-4 3 1 3-1z"/><circle cx="12" cy="12" r="3"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h6"/>'
};

function icon(name) {
  return '<svg viewBox="0 0 24 24" ' +
    'fill="none" stroke="currentColor" ' +
    'stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true">' +
    icons[name] + '</svg>';
}

function modes(group) {
  return `
    <div class="mode-switch">
      <button data-group="${group}"
              data-mode="words"
              aria-label="Words"
              aria-pressed="true">Aa</button>

      <button data-group="${group}"
              data-mode="file"
              aria-label="File"
              aria-pressed="false">
        ${icon("file")}
      </button>
    </div>`;
}

const wordDisplay = Array.from(
  { length: 24 },
  (_, i) => `
    <div class="word-cell">
      <span>${i + 1}</span>
      <b id="word-${i}">••••••</b>
    </div>`
).join("");

const wordInputs = Array.from(
  { length: 24 },
  (_, i) => `
    <label class="word-cell">
      <span>${i + 1}</span>
      <input id="input-${i}"
        data-word
        aria-label="Recovery word ${i + 1}"
        type="text"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        maxlength="32">
    </label>`
).join("");

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>

<meta charset="UTF-8">
<meta name="viewport"
 content="width=device-width,
 initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#191919">

<title>KRYNT</title>

<link rel="stylesheet" href="/style.css">
<script src="/app.js" defer></script>

</head>

<body>

<div id="interface">

  <main class="launch" id="launch">

    <header class="brand">
      <h1>KRYNT</h1>
      <p>Self-Custody Wallet</p>
    </header>

    <div class="launch-actions">

      <p class="status" id="localAddress"></p>

      <button class="glass" id="unlockWallet" hidden>
        Unlock Wallet
      </button>

      <button class="ghost" id="forgetWallet" hidden>
        Forget Wallet
      </button>

      <button class="glass" id="createWallet">
        Create Wallet
      </button>

      <button class="ghost" id="importWallet">
        Import Wallet
      </button>

    </div>

  </main>

  <main class="wallet" id="wallet" hidden>

    <header class="wallet-header">

      <div class="identity">
        <button id="shortAddress" class="ghost">—</button>
        <small>Mainnet</small>
      </div>

      <div class="header-actions">

        <button class="icon-button"
          id="hideBalance"
          aria-label="Hide balance"
          aria-pressed="false">

          <span id="eyeOpen">${icon("eye")}</span>

          <span id="eyeClosed" hidden>
            ${icon("eyeOff")}
          </span>

        </button>

        <button class="icon-button"
          id="openSettings"
          aria-label="Settings">

          ${icon("settings")}

        </button>

      </div>

    </header>

    <section class="balance">
      <div class="balance-value" data-private>—</div>
      <small>Total balance</small>
    </section>

    <section class="assets">

      <div class="asset">

        <div class="token-icon gram-icon"><img alt="GRAM" src="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgcng9IjUwIiBmaWxsPSIjMzBBMUY1Ii8+PHJlY3QgeD0iLjUiIHk9Ii41IiB3aWR0aD0iOTkiIGhlaWdodD0iOTkiIHJ4PSI0OS41IiBzdHJva2U9IiMwMDAiIHN0cm9rZS1vcGFjaXR5PSIuMDYiLz48cGF0aCBkPSJNNjAuNDEgMjYuNzVIMzkuNTljLTIuNzcyIDAtNC4xNTkgMC01LjQxMy4zODhhOC42OTEgOC42OTEgMCAwIDAtMy4wMjggMS42NTNjLTEuMDA1Ljg0Ni0xLjc1NCAyLjAxMi0zLjI1NCA0LjM0NEwyMS4yNzcgNDMuNDNjLS45OSAxLjU0LTEuNDg2IDIuMzExLTEuNjIgMy4xMjItLjExOS43MTUtLjA0IDEuNDUuMjI4IDIuMTIzLjMwNC43NjQuOTUxIDEuNDExIDIuMjQ3IDIuNzA3bDI0LjU5IDI0LjU5YzEuMTQ4IDEuMTQ4IDEuNzIxIDEuNzIyIDIuMzgzIDEuOTM2LjU4Mi4xOSAxLjIwOC4xOSAxLjc5IDAgLjY2MS0uMjE0IDEuMjM1LS43ODggMi4zODItMS45MzVsMjQuNTkxLTI0LjU5MWMxLjI5Ni0xLjI5NiAxLjk0My0xLjk0MyAyLjI0Ny0yLjcwN2EzLjk4MiAzLjk4MiAwIDAgMCAuMjI4LTIuMTIzYy0uMTM0LS44MS0uNjMtMS41ODEtMS42Mi0zLjEyMmwtNi42MTgtMTAuMjk1Yy0xLjUtMi4zMzItMi4yNS0zLjQ5OC0zLjI1NC00LjM0NGE4LjY5MiA4LjY5MiAwIDAgMC0zLjAyOC0xLjY1M2MtMS4yNTUtLjM4OC0yLjY0LS4zODgtNS40MTQtLjM4OHoiIGZpbGw9IiNmZmYiLz48cGF0aCBkPSJNNTYuNDY5IDM0Ljg3MWMuMzM4LS45MTQgMS42MzEtLjkxNCAxLjk3IDBsMi4zMzcgNi4zMTdjLjE0LjM4LjQ0LjY3OS44MTkuODJsNi4zMTcgMi4zMzdjLjkxNC4zMzguOTE0IDEuNjMgMCAxLjk3bC02LjMxNyAyLjMzN2MtLjM4LjE0LS42NzkuNDQtLjgyLjgxOGwtMi4zMzcgNi4zMTdjLS4zMzguOTE1LTEuNjMxLjkxNS0xLjk3IDBsLTIuMzM3LTYuMzE3Yy0uMTQtLjM3OS0uNDQtLjY3OC0uODE5LS44MThsLTYuMzE2LTIuMzM4Yy0uOTE1LS4zMzgtLjkxNS0xLjYzMSAwLTEuOTdsNi4zMTYtMi4zMzdjLjM4LS4xNC42NzktLjQ0LjgyLS44MTlsMi4zMzctNi4zMTd6IiBmaWxsPSIjMzBBMUY1Ii8+PC9zdmc+"></div>

        <div class="asset-name">
          <strong>Gram</strong>
          <small>GRAM</small>
        </div>

        <div class="asset-value">
          <span data-private>—</span>
          <small data-private>—</small>
        </div>

      </div>

      <div class="asset">

        <div class="token-icon">₮</div>

        <div class="asset-name">
          <strong>Tether</strong>
          <small>USDT</small>
        </div>

        <div class="asset-value">
          <span data-private>—</span>
          <small data-private>—</small>
        </div>

      </div>

    </section>

    <p class="status notice">
      R02.3 / Transfers unavailable
    </p>

    <nav class="liquid-nav">

      <button data-action="send">
        ${icon("send")}<span>Send</span>
      </button>

      <button data-action="add">
        ${icon("add")}<span>Add</span>
      </button>

      <button data-action="receive">
        ${icon("receive")}<span>Receive</span>
      </button>

    </nav>

  </main>

</div>

<div id="overlay" class="overlay"
     inert aria-hidden="true">

<section class="sheet"
 role="dialog"
 aria-modal="true"
 aria-label="KRYNT">

  <button class="handle-area"
    id="closeSheet"
    aria-label="Close">
    <span class="handle"></span>
  </button>

  <div class="panel" id="localSetup" hidden>

    <header class="section-title">
      <h2>Create PIN</h2>
      <p>Keep your wallet on this device</p>
    </header>

    <input class="field pin-field"
      id="newPin" type="password"
      inputmode="numeric" maxlength="8"
      autocomplete="new-password"
      placeholder="8-digit PIN">

    <input class="field pin-field"
      id="confirmPin" type="password"
      inputmode="numeric" maxlength="8"
      autocomplete="new-password"
      placeholder="Confirm PIN">

    <button class="glass" id="savePin">
      Save Wallet
    </button>

    <p class="status" id="pinSetupStatus"></p>

    <button class="ghost" id="skipPin">
      Not Now
    </button>

  </div>

  <div class="panel" id="localUnlock" hidden>

    <header class="section-title">
      <h2>Unlock Wallet</h2>
      <p id="lockedAddress"></p>
    </header>

    <input class="field pin-field"
      id="unlockPin" type="password"
      inputmode="numeric" maxlength="8"
      autocomplete="off"
      placeholder="Enter PIN">

    <button class="glass" id="submitPin">
      Unlock
    </button>

    <p class="status" id="pinUnlockStatus"></p>

  </div>

  <div class="panel" id="selection" hidden>

    <button class="glass" id="standard">
      Standard Address
    </button>

    <button class="glass" id="custom">
      Custom Address
    </button>

  </div>

  <div class="panel" id="standardCreation" hidden>

    <header class="section-title">
      <h2>Creating Wallet</h2>
      <p>TON Mainnet</p>
    </header>

    <div class="loading-area">
      <div class="spinner" id="spinner"></div>
    </div>

    <p class="status" id="standardStatus">
      Generating keys
    </p>

    <button class="glass" id="cancelStandard">
      Cancel
    </button>

  </div>

  <div class="panel" id="personalisation" hidden>

    <header class="section-title">
      <h2 id="searchHeading">Personalisation</h2>
      <p id="searchSubtitle">
        Select ending for your address
      </p>
    </header>

    <div class="suffix-area">

      <div class="suffix-characters"
        id="characters"
        aria-hidden="true">****</div>

      <input id="suffix"
        maxlength="4"
        type="text"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        aria-label="Address ending">

    </div>

    <button class="glass" id="generate" disabled>
      <progress id="progress"
        max="100" value="0" hidden></progress>
      <span id="generateLabel">Create</span>
    </button>

    <p class="status" id="searchStatus"></p>

    <button class="ghost" id="cancelSearch" hidden>
      Cancel Search
    </button>

  </div>

  <!-- Recovery export -->

  <div class="panel" id="result" hidden>

    <header class="split-title">
      <h2>Recovery Phrase</h2>
      ${modes("result")}
    </header>

    <div id="resultWords" class="stack">

      <p class="status">
        Write down all 24 words in order.
      </p>

      <div class="word-grid">
        ${wordDisplay}
      </div>

      <div class="wallet-id">
        <small>Wallet ID</small>
        <span id="resultWalletId">—</span>
      </div>

      <p class="status">
        Save the Wallet ID together with the words.
        Keep them private and offline.
      </p>

      <button class="glass" id="verifyWords">
        Verify Recovery Words
      </button>

    </div>

    <div id="resultFile" class="stack" hidden>

      <div class="file-symbol">
        ${icon("file")}
      </div>

      <input class="field"
        id="backupPassword"
        type="password"
        autocomplete="new-password"
        placeholder="Encryption password / 16+ chars"
        aria-label="Encryption password">

      <input class="field"
        id="backupConfirm"
        type="password"
        autocomplete="new-password"
        placeholder="Confirm password"
        aria-label="Confirm encryption password">

      <button class="glass" id="backup">
        Save Recovery File
      </button>

      <a class="glass download"
        id="download" hidden>
        Download .krynt
      </a>

      <button class="glass" id="verifyFile" disabled>
        Verify Recovery File
      </button>

      <p class="status">
        Argon2id / XChaCha20-Poly1305
      </p>

    </div>

    <p class="status" id="resultStatus"
       aria-live="polite"></p>

  </div>

  <!-- Import / Recovery verification -->

  <div class="panel" id="recovery" hidden>

    <header class="split-title">
      <h2 id="recoveryTitle">Import Wallet</h2>
      ${modes("recovery")}
    </header>

    <div id="importWords" class="stack">

      <p class="status">
        Enter 24 recovery words in order.
      </p>

      <div class="word-grid">
        ${wordInputs}
      </div>

      <div class="wallet-id">

        <small>Wallet ID</small>

        <button class="ghost" id="standardId">
          Standard ID
        </button>

      </div>

      <input class="field"
        id="importWalletId"
        type="text"
        maxlength="11"
        autocomplete="off"
        spellcheck="false"
        placeholder="Wallet ID"
        aria-label="Wallet ID">

      <p class="status">
        For custom addresses, enter the exact saved ID.
      </p>

    </div>

    <div id="importFileMode" class="stack" hidden>

      <div class="file-symbol">
        ${icon("file")}
      </div>

      <input class="field file"
        id="importFile"
        type="file"
        accept=".krynt"
        aria-label="Recovery file">

      <input class="field"
        id="importPassword"
        type="password"
        autocomplete="off"
        placeholder="Encryption password"
        aria-label="Encryption password">

    </div>

    <button class="glass" id="restore">
      Import Wallet
    </button>

    <p class="status" id="recoveryStatus"
      aria-live="polite"></p>

  </div>

  <div class="panel" id="send" hidden>

    <header class="section-title">
      <h2>Send</h2>
      <p>Transfer GRAM</p>
    </header>

    <input class="field"
      placeholder="Recipient address"
      aria-label="Recipient address">

    <input class="field"
      placeholder="Amount"
      inputmode="decimal"
      aria-label="Amount">

    <button class="glass" disabled>
      Continue
    </button>

    <p class="status">
      Transaction engine required.
    </p>

  </div>

  <div class="panel" id="add" hidden>

    <header class="section-title">
      <h2>Add</h2>
      <p>Add custom token</p>
    </header>

    <input class="field"
      placeholder="Jetton master address"
      aria-label="Token address">

    <button class="glass" disabled>
      Add Token
    </button>

  </div>

  <div class="panel" id="receive" hidden>

    <header class="section-title">
      <h2>Receive</h2>
      <p>TON Mainnet</p>
    </header>

    <div class="file-symbol">
      ${icon("receive")}
    </div>

    <button class="glass" disabled>
      Copy Deposit Address
    </button>

    <p class="status">
      Deposits unavailable until transaction verification.
    </p>

  </div>

  <div class="panel" id="settings" hidden>

    <header class="section-title">
      <h2>Settings</h2>
      <p>KRYNT / R02.3</p>
    </header>

    <div class="settings-list">

      <button id="saveLocalWallet">
        Save on Device <span>›</span>
      </button>

      <button id="settingsBackup">
        Recovery <span>›</span>
      </button>

      <button id="lockWallet">
        Lock Wallet <span>›</span>
      </button>

    </div>

  </div>

</section>
</div>

</body>
</html>`;
