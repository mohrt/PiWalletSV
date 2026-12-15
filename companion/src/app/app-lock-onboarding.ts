/**
 * First-run choice: set companion PIN + auto-lock, or skip.
 */
import {
  AUTO_LOCK_CHOICES,
  DEFAULT_AUTO_LOCK_SECONDS,
  needsAppLockOnboarding,
  setAppLockPin,
  setAutoLockSeconds,
  setOnboardingState,
  validateCompanionPin,
} from "../lib/app-lock.js";
import { renderPinFieldHtml, wirePinField } from "./app-lock-ui.js";

export async function ensureAppLockOnboarding(): Promise<void> {
  if (!needsAppLockOnboarding()) return;

  return new Promise<void>((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "terms-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "appLockOnboardTitle");

    let draftPin = "";
    let autoLock = DEFAULT_AUTO_LOCK_SECONDS;

    const autoLockOptions = () =>
      AUTO_LOCK_CHOICES.map(
        (c) =>
          `<option value="${c.seconds}"${c.seconds === autoLock ? " selected" : ""}>${c.label}</option>`,
      ).join("");

    function dismiss(skipped: boolean): void {
      setOnboardingState(skipped ? "skipped" : "set");
      overlay.remove();
      document.body.classList.remove("terms-locked");
      resolve();
    }

    function paintChoose(): void {
      overlay.innerHTML = `
        <div class="terms-modal">
          <h1 id="appLockOnboardTitle">Lock this companion?</h1>
          <p class="muted-line">
            Optional PIN for casual access — if someone picks up your phone,
            they cannot open your watch-only wallet list without the PIN.
          </p>
          <ul class="terms-bullets">
            <li>
              <strong>Not your Pi PIN.</strong> The device vault PIN never
              leaves the Pi.
            </li>
            <li>
              <strong>Screen lock only.</strong> Copying browser storage off
              the phone is out of scope; see the security briefing.
            </li>
          </ul>
          <label class="field">
            Auto-lock after you leave the app
            <select id="onboardAutoLock">${autoLockOptions()}</select>
          </label>
          <div class="actions">
            <button id="onboardSetPin" class="primary" type="button">Set PIN</button>
            <button id="onboardSkip" type="button">Skip for now</button>
          </div>
        </div>
      `;
      overlay.querySelector<HTMLSelectElement>("#onboardAutoLock")!.addEventListener(
        "change",
        (e) => {
          autoLock = Number.parseInt((e.target as HTMLSelectElement).value, 10);
        },
      );
      overlay.querySelector("#onboardSkip")!.addEventListener("click", () => dismiss(true));
      overlay.querySelector("#onboardSetPin")!.addEventListener("click", () => paintPin());
    }

    function paintPin(): void {
      overlay.innerHTML = `
        <div class="terms-modal">
          ${renderPinFieldHtml({
            idPrefix: "onboard",
            title: "Choose companion PIN",
            hint: "6–12 digits. Not your Pi device PIN.",
          })}
          <div class="actions">
            <button id="onboardBackChoose" type="button">Back</button>
          </div>
        </div>
      `;
      overlay.querySelector("#onboardBackChoose")!.addEventListener("click", paintChoose);
      wirePinField(overlay, "onboard", {
        onSubmit: (pin) => {
          const err = validateCompanionPin(pin);
          if (err) {
            const $e = overlay.querySelector<HTMLElement>("#onboardError")!;
            $e.hidden = false;
            $e.textContent = err;
            return;
          }
          draftPin = pin;
          paintConfirm();
        },
      });
    }

    function paintConfirm(): void {
      overlay.innerHTML = `
        <div class="terms-modal">
          ${renderPinFieldHtml({
            idPrefix: "onboardConfirm",
            title: "Confirm companion PIN",
          })}
          <div class="actions">
            <button id="onboardBackPin" type="button">Back</button>
          </div>
        </div>
      `;
      overlay.querySelector("#onboardBackPin")!.addEventListener("click", paintPin);
      wirePinField(overlay, "onboardConfirm", {
        onSubmit: async (pin) => {
          if (pin !== draftPin) {
            const $e = overlay.querySelector<HTMLElement>("#onboardConfirmError")!;
            $e.hidden = false;
            $e.textContent = "PINs do not match. Try again.";
            return;
          }
          setAutoLockSeconds(autoLock);
          await setAppLockPin(pin);
          dismiss(false);
        },
      });
    }

    document.body.appendChild(overlay);
    document.body.classList.add("terms-locked");
    paintChoose();
  });
}