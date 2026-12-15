import "./app/styles.css";
import { ensureAppLockOnboarding } from "./app/app-lock-onboarding.js";
import { mountAppLockScreen } from "./app/app-lock-screen.js";
import { mountNoWalletsHere, mountPassPage } from "./app/pass-page.js";
import { mountScannerPage } from "./app/scanner.js";
import { mountSettingsPage } from "./app/settings-page.js";
import { ensureTermsAccepted } from "./app/terms-modal.js";
import { mountWalletDetailPage } from "./app/wallet-detail.js";
import { mountWalletsPage } from "./app/wallets-page.js";
import {
  APP_LOCK_NOW_EVENT,
  isAppLockEnabled,
  isSessionUnlocked,
  lockSession,
  migrateLegacyAppLockOnboarding,
  noteDocumentHidden,
  resetHiddenTracking,
  shouldLockOnResume,
} from "./lib/app-lock.js";
import { DOCS_BASE_URL, docsUrl } from "./lib/config.js";
import { requestUrlFromHash } from "./lib/pass-protocol.js";
import { isTermsAccepted } from "./lib/terms.js";
import { listWallets } from "./lib/wallets.js";
import { captureInstallPrompt } from "./lib/pwa-install.js";
import { applyTheme, watchSystemTheme } from "./lib/theme.js";
import { APP_VERSION, formatAppVersion } from "./lib/version.js";

const app = document.getElementById("app");
if (!app) {
  throw new Error("missing #app root element");
}

const footerVersion = document.getElementById("appFooterVersion");
if (footerVersion) {
  footerVersion.textContent = formatAppVersion(APP_VERSION);
}

function syncFooterDocsLinks(): void {
  const home = document.getElementById("footerDocsHome");
  const security = document.getElementById("footerDocsSecurity");
  const disclaimer = document.getElementById("footerDocsDisclaimer");
  if (home) home.setAttribute("href", docsUrl());
  if (security) security.setAttribute("href", docsUrl("security/"));
  if (disclaimer) disclaimer.setAttribute("href", docsUrl("disclaimer/"));
}
syncFooterDocsLinks();

type Teardown = (() => void) | void;

let pageTeardown: (() => void) | null = null;
let lockScreenTeardown: (() => void) | null = null;
let appLockGateActive = false;
let unlockWaiters: Array<() => void> = [];

// Default landing surface. The companion is now an operational wallet —
// it lands on the wallets list (or its empty state if none are paired
// yet, which then directs the user at #/scan to pair one). The encoder
// playground, security briefing, and codec round-trip live on the
// marketing site / docs site (DOCS_BASE_URL — env-driven, see config.ts).
const DEFAULT_ROUTE = "#/wallets";

applyTheme();
// Ask the browser not to evict wallets under storage pressure. Doesn't help
// with iOS Home Screen isolation; backups cover that.
void navigator.storage?.persist?.().catch(() => false);
const stopSystemTheme = watchSystemTheme();
const stopInstallCapture = captureInstallPrompt();
window.addEventListener("beforeunload", () => {
  stopSystemTheme();
  stopInstallCapture();
});

function render(): void {
  if (!app || appLockGateActive) return;
  if (pageTeardown) {
    try {
      pageTeardown();
    } catch (e) {
      console.error("page teardown failed:", e);
    }
    pageTeardown = null;
  }

  app.innerHTML = "";

  const route = (window.location.hash || DEFAULT_ROUTE).toLowerCase();
  let mounted: Teardown;

  // Matched before lowercasing: the request URL inside is case-sensitive.
  const passRequestUrl = requestUrlFromHash(window.location.hash);
  if (window.location.hash.startsWith("#/pass?")) {
    mounted = mountPassPage(app, passRequestUrl);
  } else if (route === "" || route === "#" || route === "#/" || route === "#/wallets") {
    mounted = mountWalletsPage(app);
  } else if (route === "#/scan/tx") {
    sessionStorage.setItem(
      "piwallet-signed-tx-hint",
      "Signed TX submit lives in Send → Step 2 → Advanced. Open a wallet and continue there.",
    );
    window.location.hash = "#/wallets";
    return;
  } else if (route === "#/scan") {
    mounted = mountScannerPage(app);
  } else if (route === "#/settings") {
    mounted = mountSettingsPage(app);
  } else if (route.startsWith("#/wallets/")) {
    const rest = route.slice("#/wallets/".length);
    const slash = rest.indexOf("/");
    const id = slash >= 0 ? rest.slice(0, slash) : rest;
    const initialTab = slash >= 0 ? rest.slice(slash + 1) : undefined;
    mounted = mountWalletDetailPage(app, id, initialTab);
  } else if (import.meta.env.DEV && route === "#/loop") {
    // Codec round-trip page is dev-only; production builds tree-shake
    // the import below entirely. Operational users have no reason to
    // see it; QA / dev runs can still hit it via `npm run dev`.
    void import("./app/loop.js").then((m) => {
      const td = m.mountLoopPage(app);
      if (typeof td === "function") pageTeardown = td;
    });
    return;
  } else {
    // Unknown route — including #/encode and #/security from older
    // bookmarks, which now live on the marketing site. We send them
    // back to the wallets list rather than redirect off-domain so
    // an operator who mis-types stays inside the app.
    app.innerHTML = `
      <main class="page">
        <header class="page-header"><h1>Not found</h1></header>
        <section class="placeholder">
          <p>Unknown route: <code>${route}</code></p>
          <p>
            <a href="${DEFAULT_ROUTE}">Open wallets</a> ·
            <a href="${DOCS_BASE_URL}/" target="_blank" rel="noopener noreferrer">
              Marketing &amp; docs site
            </a>
          </p>
        </section>
      </main>
    `;
    return;
  }

  if (typeof mounted === "function") {
    pageTeardown = mounted;
  }
}

let started = false;

function releaseLockGate(): void {
  appLockGateActive = false;
  if (lockScreenTeardown) {
    lockScreenTeardown();
    lockScreenTeardown = null;
  }
  resetHiddenTracking();
  const wait = unlockWaiters;
  unlockWaiters = [];
  for (const w of wait) w();
}

function ensureAppUnlocked(): Promise<void> {
  if (!app) return Promise.resolve();
  if (!isAppLockEnabled() || isSessionUnlocked()) {
    return Promise.resolve();
  }
  if (appLockGateActive) {
    return new Promise((resolve) => {
      unlockWaiters.push(resolve);
    });
  }
  appLockGateActive = true;
  if (pageTeardown) {
    try {
      pageTeardown();
    } catch (e) {
      console.error("page teardown failed:", e);
    }
    pageTeardown = null;
  }
  app.innerHTML = "";
  return new Promise((resolve) => {
    unlockWaiters.push(resolve);
    lockScreenTeardown = mountAppLockScreen(app, {
      onUnlocked: releaseLockGate,
    });
  });
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    noteDocumentHidden();
    return;
  }
  if (!started || appLockGateActive) return;
  if (shouldLockOnResume()) {
    lockSession();
    void ensureAppUnlocked().then(() => render());
    return;
  }
  resetHiddenTracking();
});

window.addEventListener("hashchange", () => {
  if (started && !appLockGateActive) render();
});

window.addEventListener(APP_LOCK_NOW_EVENT, () => {
  if (!started || appLockGateActive) return;
  void ensureAppUnlocked().then(() => render());
});
window.addEventListener("beforeunload", () => {
  if (pageTeardown) pageTeardown();
  if (lockScreenTeardown) lockScreenTeardown();
});

async function begin(route?: string): Promise<void> {
  const termsAlreadyAccepted = isTermsAccepted();
  await ensureTermsAccepted();
  if (termsAlreadyAccepted) {
    migrateLegacyAppLockOnboarding();
  }
  await ensureAppLockOnboarding();
  await ensureAppUnlocked();
  started = true;
  if (route && window.location.hash !== route) {
    window.location.hash = route;
  } else {
    render();
  }
}

void (async () => {
  if (window.location.hash.startsWith("#/pass?") && (await listWallets()).length === 0) {
    mountNoWalletsHere(app, () => void begin("#/scan"));
    return;
  }
  await begin();
})();
