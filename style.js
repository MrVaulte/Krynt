
export const CSS = String.raw`

* {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}

:root {
  color-scheme: dark;
  --text: #f2f2f2;
  --muted: #999;
  --glass: linear-gradient(
    155deg,
    #ffffff38,
    #ffffff09 48%,
    #ffffff1c
  );
}

html, body {
  margin: 0;
  width: 100%;
  min-height: 100%;
  color: var(--text);
  background: #191919;
  font-family: "Courier New", Courier, monospace;
}

body {
  background:
    radial-gradient(
      ellipse at 20% 0%,
      #373737,
      transparent 65%
    ),
    linear-gradient(
      145deg,
      #292929,
      #191919 55%,
      #131313
    );
}

body::before {
  content: "";
  position: fixed;
  inset: 0;
  pointer-events: none;

  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.87' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");

  opacity: .12;
  mix-blend-mode: soft-light;
}

[hidden] {
  display: none !important;
}

button, input, a {
  font-family: inherit;
}

button {
  cursor: pointer;
  color: inherit;
}

button:disabled {
  cursor: default;
  opacity: .35;
}

svg {
  width: 24px;
  height: 24px;
}

small {
  color: var(--muted);
  font-size: 10px;
}

/* Launch */

.launch {
  min-height: 100vh;
  min-height: 100dvh;

  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;

  padding:
    calc(env(safe-area-inset-top, 0px) + 14px)
    20px
    calc(env(safe-area-inset-bottom, 0px) + 20px);
}

.brand {
  text-align: center;
}

.brand h1 {
  margin: 0;
  font-size: 26px;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 4px;
}

.brand p {
  margin: 3px 0 0;
  font-size: 10px;
  color: #999;
}

.launch-actions {
  width: 100%;
  max-width: 420px;
  display: grid;
  gap: 8px;
}

/* Dashboard */

.wallet {
  min-height: 100vh;
  min-height: 100dvh;
  max-width: 520px;
  margin: auto;

  padding:
    calc(env(safe-area-inset-top, 0px) + 16px)
    22px
    125px;
}

.wallet-header,
.header-actions,
.asset,
.wallet-id {
  display: flex;
  align-items: center;
}

.wallet-header,
.wallet-id {
  justify-content: space-between;
}

.identity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

#shortAddress {
  padding: 0;
  font-size: 14px;
  color: #eee;
}

.header-actions {
  gap: 4px;
}

.icon-button {
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  display: grid;
  place-items: center;
}

.icon-button svg {
  width: 21px;
  height: 21px;
}

.balance {
  min-height: 210px;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
}

.balance-value {
  font-size: clamp(34px, 10vw, 48px);
  letter-spacing: -2px;
  font-variant-numeric: tabular-nums;
}

.asset {
  min-height: 76px;
  gap: 13px;
  border-bottom: 1px solid #ffffff09;
}

.token-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;

  border-radius: 50%;

  font-size: 29px;
  color: #eee;

  background: linear-gradient(
    145deg,
    #ffffff18,
    #ffffff04
  );

  box-shadow:
    inset 0 1px 1px #ffffff22,
    0 6px 20px #0002;
}

.asset-name,
.asset-value {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.asset-name {
  flex: 1;
}

.asset-name strong {
  font-size: 14px;
  font-weight: 400;
}

.asset-value {
  align-items: flex-end;
  font-size: 14px;
}

/* Liquid Glass */

.glass,
.liquid-nav,
.mode-switch {

  background: var(--glass);

  backdrop-filter: blur(28px) saturate(150%);
  -webkit-backdrop-filter: blur(28px) saturate(150%);

  box-shadow:
    inset 0 1px 2px #ffffff50,
    inset 0 -1px 3px #ffffff20,
    0 8px 26px #0003;

  border: 0;
  border-radius: 100px;
}

.glass {
  position: relative;
  isolation: isolate;
  overflow: hidden;

  min-height: 52px;
  width: 100%;

  padding: 12px 16px;
  font-size: 13px;
  color: #eee;

  transition:
    opacity .2s,
    transform .2s;
}

.glass:active:not(:disabled) {
  transform: scale(.97);
}

.glass.running {
  opacity: 1;
}

.glass > span {
  position: relative;
  z-index: 2;
}

.glass progress {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  border: 0;
  background: transparent;

  appearance: none;
  -webkit-appearance: none;
}

progress::-webkit-progress-bar {
  background: transparent;
}

progress::-webkit-progress-value {
  background: #ffffff30;
}

progress::-moz-progress-bar {
  background: #ffffff30;
}

/* Bottom navigation */

.liquid-nav {
  position: fixed;
  z-index: 5;
  bottom: calc(
    env(safe-area-inset-bottom, 0px) + 17px
  );

  left: 50%;
  transform: translateX(-50%);

  width: calc(100% - 36px);
  max-width: 420px;

  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 5px;
}

.liquid-nav button {
  min-height: 60px;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;

  border: 0;
  border-radius: 100px;
  background: transparent;
}

.liquid-nav button span {
  font-size: 10px;
}

.liquid-nav button.active,
.liquid-nav button:active {
  background: #ffffff15;
}

/* Bottom Sheet */

.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;

  display: flex;
  align-items: flex-end;

  background: transparent;
  visibility: hidden;

  transition:
    background .4s,
    visibility .4s;
}

.overlay.open {
  visibility: visible;
  background: #0005;
}

.sheet {
  width: 100%;
  max-height: 94vh;
  max-height: 94dvh;
  overflow-y: auto;
  overscroll-behavior: contain;

  padding:
    0 20px
    calc(env(safe-area-inset-bottom, 0px) + 22px);

  border-radius: 30px 30px 0 0;

  background: linear-gradient(
    150deg,
    #494949f5,
    #191919fa
  );

  backdrop-filter: blur(40px);
  -webkit-backdrop-filter: blur(40px);

  box-shadow:
    inset 0 1px 1px #ffffff25,
    0 -15px 60px #0004;

  transform: translateY(105%);

  transition:
    transform .48s cubic-bezier(.16,1,.3,1);
}

.overlay.open .sheet {
  transform: translateY(0);
}

.handle-area {
  display: grid;
  place-items: center;

  width: 100%;
  height: 32px;

  border: 0;
  background: transparent;
}

.handle {
  width: 34px;
  height: 4px;
  border-radius: 100px;
  background: #ffffff45;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 13px;

  max-width: 420px;
  margin: auto;

  animation: appear .3s ease;
}

.stack {
  display: grid;
  gap: 12px;
}

@keyframes appear {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.section-title {
  text-align: center;
}

.section-title h2,
.split-title h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 400;
}

.section-title p {
  margin: 4px 0 0;
  font-size: 10px;
  color: var(--muted);
}

/* Recovery header and switch */

.split-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mode-switch {
  display: flex;
  flex-shrink: 0;
  padding: 3px;
  gap: 2px;
}

.mode-switch button {
  display: grid;
  place-items: center;

  width: 40px;
  height: 32px;

  border: 0;
  border-radius: 100px;
  background: transparent;

  color: #999;
  font-size: 15px;
}

.mode-switch button svg {
  width: 17px;
  height: 17px;
}

.mode-switch button.active {
  background: #ffffff1f;
  color: #fff;
  box-shadow: inset 0 1px 1px #ffffff20;
}

/* 24 words: 2 columns, 12 rows */

.word-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 10px;
  row-gap: 4px;
}

.word-cell {
  min-height: 36px;
  min-width: 0;

  display: flex;
  align-items: center;
  gap: 9px;

  padding: 0 10px;

  border-radius: 8px;
  background: #ffffff07;
}

.word-cell > span {
  flex: 0 0 18px;

  color: #8b8b8b;
  font-size: 10px;
  text-align: right;
}

.word-cell b {
  min-width: 0;
  font-size: 13px;
  font-weight: 400;
  color: #eee;
}

.word-cell input {
  min-width: 0;
  width: 100%;
  height: 36px;

  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: #eee;

  font-size: 16px;
}

.word-cell:focus-within {
  background: #ffffff13;
}

.wallet-id {
  min-height: 35px;
  gap: 8px;
  font-size: 12px;
}

.wallet-id span {
  font-variant-numeric: tabular-nums;
}

/* Personalisation */

.suffix-area {
  position: relative;
  width: 180px;
  height: 120px;
  margin: auto;
  display: grid;
  place-items: center;
}

.suffix-characters {
  font-size: 36px;
  letter-spacing: 9px;
  padding-left: 9px;
  pointer-events: none;
}

.suffix-area input {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: transparent;
  caret-color: transparent;
  font-size: 16px;
}

/* Fields */

.field {
  width: 100%;
  min-height: 48px;

  padding: 13px;

  border: 0;
  border-radius: 14px;

  background: #ffffff0c;
  color: #eee;
  font-size: 16px;
}

.field::placeholder {
  color: #999;
  font-size: 12px;
}

.file {
  font-size: 11px;
}

.file::file-selector-button {
  border: 0;
  border-radius: 100px;
  padding: 8px;
  margin-right: 8px;
  color: #eee;
  background: #ffffff15;
  font-family: inherit;
}

.file-symbol {
  display: grid;
  place-items: center;
  min-height: 90px;
  color: #bbb;
}

.file-symbol svg {
  width: 38px;
  height: 38px;
}

.download {
  display: grid;
  place-items: center;
  text-decoration: none;
}

/* Settings */

.settings-list {
  overflow: hidden;
  border-radius: 17px;
  background: #ffffff08;
}

.settings-list button {
  width: 100%;
  min-height: 52px;

  padding: 0 15px;

  display: flex;
  align-items: center;
  justify-content: space-between;

  border: 0;
  border-bottom: 1px solid #ffffff08;

  background: transparent;
  font-size: 12px;
}

.ghost {
  border: 0;
  background: transparent;
  color: #aaa;
  font-size: 11px;
  padding: 10px;
}

.status {
  margin: 0;
  font-size: 10px;
  line-height: 1.5;
  color: #aaa;
  text-align: center;
}

.notice {
  margin-top: 25px;
}

.loading-area {
  min-height: 110px;
  display: grid;
  place-items: center;
}

.spinner {
  width: 34px;
  height: 34px;
  border: 1px solid #ffffff15;
  border-top-color: #ddd;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

button:focus-visible,
input:focus-visible,
a:focus-visible {
  outline: 1px solid #aaa;
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before {
    animation: none !important;
    transition: none !important;
  }
}



/* KRYNT R02.2 Focus and Clipboard */

input:focus,
input:focus-visible {
  outline: none;
  outline-offset: 0;
  -webkit-tap-highlight-color: transparent;
}

.field {
  transition:
    background .2s ease,
    box-shadow .2s ease;
}

.field:focus {
  background: #ffffff13;
  box-shadow: inset 0 0 0 1px #ffffff18;
}

.word-cell {
  border-radius: 12px;
  transition: background .2s ease;
}

.word-cell:focus-within {
  background: #ffffff18;
}

.word-cell input:focus,
.word-cell input:focus-visible {
  outline: none;
  box-shadow: none;
}

.suffix-area input:focus,
.suffix-area input:focus-visible {
  outline: none;
  box-shadow: none;
}

.suffix-area:focus-within .suffix-characters {
  color: #fff;
  text-shadow: 0 0 12px #ffffff30;
}

.copyable-word {
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
}

.copyable-word:active {
  background: #ffffff20;
}

.copyable-word:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 1px #ffffff45;
}

.copy-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.copy-actions .glass {
  min-height: 42px;
  font-size: 11px;
}



/* KRYNT PIN STYLE */

.pin-field {
  min-height: 60px;
  border-radius: 20px;
  text-align: center;
  font-size: 24px;
  letter-spacing: 9px;
  font-variant-numeric: tabular-nums;
  outline: none;
  background: #ffffff09;
}

.pin-field::placeholder {
  font-size: 12px;
  letter-spacing: 1px;
}

.pin-field:focus {
  outline: none;
  background: #ffffff13;
  box-shadow: inset 0 0 0 1px #ffffff18;
}

.gram-icon {
  background: transparent;
  box-shadow: none;
}

.gram-icon img {
  display: block;
  width: 40px;
  height: 40px;
  object-fit: contain;
  filter: grayscale(1);
}



/* KRYNT PIN PAD R02.4 */

.pin-pad {
  width: 100%;
  max-width: 330px;
  margin: 0 auto;
  user-select: none;
  -webkit-user-select: none;
}

.pin-display {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 13px;
  min-height: 80px;
  padding: 10px 0 20px;
}

.pin-character {
  width: 24px;
  text-align: center;
  color: #777;
  font-family: "Courier New", Courier, monospace;
  font-size: 32px;
  font-weight: 400;
  line-height: 1;
}

.pin-character.filled {
  color: #f2f2f2;
}

.pin-keyboard {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 7px 14px;
}

.pin-key {
  display: grid;
  place-items: center;
  width: 100%;
  height: 62px;
  padding: 0;
  border: 0;
  border-radius: 100px;
  background: transparent;
  color: #eee;
  font-family: "Courier New", Courier, monospace;
  font-size: 29px;
  font-weight: 400;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition:
    background .15s,
    transform .15s;
}

.pin-key:active:not(:disabled) {
  background: #ffffff12;
  transform: scale(.92);
}

.pin-key:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 1px #ffffff30;
}

.pin-key:disabled {
  opacity: .4;
}

#localUnlock,
#localSetup {
  gap: 5px;
}

#pinUnlockStatus:empty,
#pinSetupStatus:empty {
  display: none;
}



#transferReview,
#receiveAddress {
  overflow-wrap: anywhere;
  font-family: "Courier New", monospace;
  font-size: 12px;
  line-height: 1.7;
}

#transferReview {
  padding: 14px;
  border-radius: 16px;
  background: #ffffff08;
}



/* KRYNT MULTI WALLET R04 */

#shortAddress {
  transition: opacity .15s, transform .15s;
}

#shortAddress:active {
  opacity: .55;
  transform: scale(.97);
}

#walletList {
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 250px;
  overflow-y: auto;
}

.wallet-item {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  border: 1px solid transparent;
  border-radius: 17px;
  padding: 14px 16px;
  background: #ffffff07;
  font-family: "Courier New", monospace;
  color: #ddd;
  text-align: left;
}

.wallet-item.selected {
  background: #ffffff13;
  border-color: #ffffff20;
}

.wallet-item strong {
  font-size: 13px;
  font-weight: 400;
}

.wallet-item small {
  font-size: 11px;
  color: #999;
}

.wallet-item:active {
  background: #ffffff20;
}

.wallet-order {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

#removeWallet {
  color: #999;
}

#multiStatus:empty {
  display: none;
}



/* KRYNT R04.1 Compact Navigation */

.liquid-nav {
  width: calc(100% - 36px);
  max-width: 236px;
  grid-template-columns: repeat(2, 1fr);
  border-radius: 100px;
  padding: 4px;
  gap: 2px;
}

.liquid-nav button {
  min-height: 44px;
  height: 44px;
  flex-direction: row;
  gap: 7px;
  padding: 0 8px;
  border-radius: 100px;
}

.liquid-nav button svg {
  width: 17px;
  height: 17px;
}

.liquid-nav button span {
  font-size: 12px;
}

.balance-refresh {
  display: block;
  margin: 9px auto;
  padding: 8px 14px;
  background: transparent;
  border: none;
  border-radius: 20px;
  color: #888;
  font-family: "Courier New", monospace;
  font-size: 10px;
  box-shadow: none;
  appearance: none;
  -webkit-appearance: none;
}

.balance-refresh:active {
  background: #ffffff09;
}

`;
