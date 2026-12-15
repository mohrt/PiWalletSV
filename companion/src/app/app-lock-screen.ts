/**
 * Full-screen companion unlock gate (cold start and resume).
 */
import { DOCS_BASE_URL } from "../lib/config.js";
import { lockoutRemainingMs, verifyAppLockPin } from "../lib/app-lock.js";
import { showForgotCompanionPinModal } from "./app-lock-forgot-modal.js";
import { renderPinFieldHtml, wirePinField } from "./app-lock-ui.js";

export function mountAppLockScreen(
  root: HTMLElement,
  options: { onUnlocked: () => void },
): () => void {
  let timer = 0;

  function renderBody(error = ""): void {
    const lockoutSec = Math.ceil(lockoutRemainingMs() / 1000);
    root.innerHTML = `
      <main class="page app-lock-page">
        <header class="page-header"><h1>Companion locked</h1></header>
        <section class="card">
          ${renderPinFieldHtml({
            idPrefix: "unlock",
            title: "Enter companion PIN",
            hint: "This is not your Pi device PIN. It only locks this browser's watch-only wallet list.",
            error,
            lockoutSec,
            secondaryLabel: "Forgot PIN?",
          })}
          <p class="muted-line app-lock-footer-link">
            <a href="${DOCS_BASE_URL}/security/#companion-app-lock"
              target="_blank" rel="noopener noreferrer">
              What does app lock protect? ↗
            </a>
          </p>
        </section>
      </main>
    `;

    wirePinField(root, "unlock", {
      onSubmit: async (pin) => {
        if (lockoutRemainingMs() > 0) {
          renderBody("Too many tries. Please wait.");
          return;
        }
        const ok = await verifyAppLockPin(pin);
        if (ok) {
          window.clearInterval(timer);
          options.onUnlocked();
          return;
        }
        renderBody("Wrong PIN. Try again.");
      },
      onSecondary: () => {
        const $input = root.querySelector<HTMLInputElement>("#unlockInput");
        showForgotCompanionPinModal(() => $input?.focus());
      },
    });
  }

  renderBody();
  timer = window.setInterval(() => {
    if (lockoutRemainingMs() > 0) renderBody();
  }, 500);

  return () => {
    window.clearInterval(timer);
  };
}