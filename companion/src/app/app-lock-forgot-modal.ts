/**
 * Recovery help when the user forgot the companion app-lock PIN.
 * Does not disable app lock — informational only.
 */
import { DOCS_BASE_URL } from "../lib/config.js";

export function showForgotCompanionPinModal(onClose?: () => void): void {
  const overlay = document.createElement("div");
  overlay.className = "terms-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "forgotPinTitle");
  overlay.innerHTML = `
    <div class="terms-modal">
      <h1 id="forgotPinTitle">Forgot companion PIN?</h1>
      <p class="muted-line">
        This is <strong>not</strong> your Pi device PIN. App lock cannot be
        turned off from the lock screen — that would let anyone with your
        phone bypass the lock.
      </p>
      <ul class="terms-bullets">
        <li>
          If you still know the PIN, enter it above to unlock, then change it
          in <strong>Settings → Security</strong>.
        </li>
        <li>
          If you are locked out, clear <strong>this site&apos;s data</strong>
          in your browser settings (not your whole browser history). Your
          paired wallets in this profile will be removed from the companion
          only — funds stay on the Pi.
        </li>
        <li>
          Then open the companion again and <strong>re-pair from your Pi</strong>
          (pairing QR) or <strong>import a backup</strong> from Settings.
        </li>
      </ul>
      <p class="muted-line">
        <a href="${DOCS_BASE_URL}/security/#companion-app-lock"
          target="_blank" rel="noopener noreferrer">
          Full app lock explanation ↗
        </a>
      </p>
      <div class="actions">
        <button id="forgotPinClose" class="primary" type="button">Close</button>
      </div>
    </div>
  `;

  function dismiss(): void {
    overlay.remove();
    onClose?.();
  }

  overlay.querySelector("#forgotPinClose")!.addEventListener("click", dismiss);
  overlay.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape") {
      e.preventDefault();
      dismiss();
    }
  });

  document.body.appendChild(overlay);
  overlay.querySelector<HTMLButtonElement>("#forgotPinClose")!.focus();
}