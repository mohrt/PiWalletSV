/**
 * Modal to set or change the companion app-lock PIN (Settings).
 */
import {
  clearAppLock,
  setAppLockPin,
  validateCompanionPin,
  verifyAppLockPin,
} from "../lib/app-lock.js";
import { renderPinFieldHtml, wirePinField } from "./app-lock-ui.js";

export type PinSetupMode = "create" | "change";

export function runAppLockPinSetup(options: {
  mode: PinSetupMode;
  onDone: () => void;
  onCancel?: () => void;
}): void {
  const overlay = document.createElement("div");
  overlay.className = "terms-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");

  let draftPin = "";
  let step: "current" | "choose" | "confirm" = options.mode === "change" ? "current" : "choose";

  function close(): void {
    overlay.remove();
    document.body.classList.remove("terms-locked");
    options.onCancel?.();
  }

  function finish(): void {
    overlay.remove();
    document.body.classList.remove("terms-locked");
    options.onDone();
  }

  function paintCurrent(): void {
    step = "current";
    overlay.innerHTML = `
      <div class="terms-modal">
        ${renderPinFieldHtml({
          idPrefix: "setupCurrent",
          title: "Current companion PIN",
        })}
        <div class="actions">
          <button id="setupCancel" type="button">Cancel</button>
        </div>
      </div>
    `;
    overlay.querySelector("#setupCancel")!.addEventListener("click", close);
    wirePinField(overlay, "setupCurrent", {
      onSubmit: async (pin) => {
        const ok = await verifyAppLockPin(pin);
        if (!ok) {
          const $e = overlay.querySelector<HTMLElement>("#setupCurrentError")!;
          $e.hidden = false;
          $e.textContent = "Wrong PIN.";
          return;
        }
        paintChoose();
      },
    });
  }

  function paintChoose(): void {
    step = "choose";
    overlay.innerHTML = `
      <div class="terms-modal">
        ${renderPinFieldHtml({
          idPrefix: "setupChoose",
          title: "Choose companion PIN",
          hint: "6–12 digits. Not your Pi device PIN.",
        })}
        <div class="actions">
          <button id="setupCancel2" type="button">Cancel</button>
        </div>
      </div>
    `;
    overlay.querySelector("#setupCancel2")!.addEventListener("click", close);
    wirePinField(overlay, "setupChoose", {
      onSubmit: (pin) => {
        const err = validateCompanionPin(pin);
        if (err) {
          const $e = overlay.querySelector<HTMLElement>("#setupChooseError")!;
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
    step = "confirm";
    overlay.innerHTML = `
      <div class="terms-modal">
        ${renderPinFieldHtml({
          idPrefix: "setupConfirm",
          title: "Confirm companion PIN",
        })}
        <div class="actions">
          <button id="setupBack" type="button">Back</button>
        </div>
      </div>
    `;
    overlay.querySelector("#setupBack")!.addEventListener("click", paintChoose);
    wirePinField(overlay, "setupConfirm", {
      onSubmit: async (pin) => {
        if (pin !== draftPin) {
          const $e = overlay.querySelector<HTMLElement>("#setupConfirmError")!;
          $e.hidden = false;
          $e.textContent = "PINs do not match.";
          return;
        }
        await setAppLockPin(pin);
        finish();
      },
    });
  }

  document.body.appendChild(overlay);
  document.body.classList.add("terms-locked");
  if (step === "current") paintCurrent();
  else paintChoose();
}

export function runAppLockPinVerify(options: {
  title?: string;
  onVerified: () => void;
  onCancel?: () => void;
}): void {
  const overlay = document.createElement("div");
  overlay.className = "terms-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");

  function close(): void {
    overlay.remove();
    document.body.classList.remove("terms-locked");
    options.onCancel?.();
  }

  overlay.innerHTML = `
    <div class="terms-modal">
      ${renderPinFieldHtml({
        idPrefix: "verifyOnly",
        title: options.title ?? "Enter companion PIN",
      })}
      <div class="actions">
        <button id="verifyCancel" type="button">Cancel</button>
      </div>
    </div>
  `;
  overlay.querySelector("#verifyCancel")!.addEventListener("click", close);
  wirePinField(overlay, "verifyOnly", {
    onSubmit: async (pin) => {
      const ok = await verifyAppLockPin(pin);
      if (!ok) {
        const $e = overlay.querySelector<HTMLElement>("#verifyOnlyError")!;
        $e.hidden = false;
        $e.textContent = "Wrong PIN.";
        return;
      }
      overlay.remove();
      document.body.classList.remove("terms-locked");
      options.onVerified();
    },
  });

  document.body.appendChild(overlay);
  document.body.classList.add("terms-locked");
}

export function promptTurnOffAppLock(onDone: () => void): void {
  runAppLockPinVerify({
    title: "Enter PIN to turn off app lock",
    onVerified: () => {
      if (
        !window.confirm(
          "Turn off app lock on this device?\n\nAnyone who can open this browser can see your watch-only wallet list again.",
        )
      ) {
        return;
      }
      clearAppLock();
      onDone();
    },
  });
}