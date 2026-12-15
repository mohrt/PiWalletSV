/**
 * Shared PIN entry UI for app lock (numeric companion PIN).
 */
import { escapeHtml } from "./wallet-detail/shared.js";

export function renderPinFieldHtml(options: {
  idPrefix: string;
  title: string;
  hint?: string;
  error?: string;
  lockoutSec?: number;
  /** Second row button below Continue (e.g. Forgot PIN? help). */
  secondaryLabel?: string;
}): string {
  const { idPrefix, title, hint, error, lockoutSec = 0, secondaryLabel } = options;
  const lockout =
    lockoutSec > 0
      ? `<p class="error">Too many tries. Wait ${lockoutSec}s.</p>`
      : "";
  return `
    <h2>${escapeHtml(title)}</h2>
    ${hint ? `<p class="muted-line">${escapeHtml(hint)}</p>` : ""}
    ${lockout}
    ${error ? `<p class="error" id="${idPrefix}Error">${escapeHtml(error)}</p>` : `<p class="error" id="${idPrefix}Error" hidden></p>`}
    <div class="pin-lock-stack">
      <label class="field pin-lock-field">
        <span class="sr-only">PIN</span>
        <input
          id="${idPrefix}Input"
          class="pin-input"
          type="password"
          inputmode="numeric"
          pattern="[0-9]*"
          autocomplete="off"
          autocorrect="off"
          maxlength="12"
          placeholder="••••••"
        />
      </label>
      <div class="pin-pad" id="${idPrefix}Pad" aria-hidden="true">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button type="button" class="pin-pad-key" data-digit="${d}">${d}</button>`).join("")}
        <button type="button" class="pin-pad-key pin-pad-muted" data-action="clear">Clear</button>
        <button type="button" class="pin-pad-key" data-digit="0">0</button>
        <button type="button" class="pin-pad-key pin-pad-muted" data-action="back">⌫</button>
      </div>
      <div class="actions pin-lock-actions">
        <button id="${idPrefix}Submit" class="primary" type="button">Continue</button>
        ${secondaryLabel ? `<button id="${idPrefix}SecondaryBtn" type="button">${escapeHtml(secondaryLabel)}</button>` : ""}
      </div>
    </div>
  `;
}

export function wirePinField(
  root: ParentNode,
  idPrefix: string,
  handlers: {
    onSubmit: (pin: string) => void | Promise<void>;
    onSecondary?: () => void;
  },
): (msg: string) => void {
  const $input = root.querySelector<HTMLInputElement>(`#${idPrefix}Input`)!;
  const $submit = root.querySelector<HTMLButtonElement>(`#${idPrefix}Submit`)!;
  const $error = root.querySelector<HTMLElement>(`#${idPrefix}Error`)!;
  const $pad = root.querySelector<HTMLElement>(`#${idPrefix}Pad`);
  const $secondary = root.querySelector<HTMLButtonElement>(`#${idPrefix}SecondaryBtn`);

  function setError(msg: string): void {
    if (!msg) {
      $error.hidden = true;
      $error.textContent = "";
      return;
    }
    $error.hidden = false;
    $error.textContent = msg;
  }

  async function submit(): Promise<void> {
    setError("");
    $submit.disabled = true;
    try {
      await handlers.onSubmit($input.value);
    } finally {
      $submit.disabled = false;
    }
  }

  $submit.addEventListener("click", () => void submit());
  $input.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") {
      e.preventDefault();
      void submit();
    }
  });

  $pad?.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-digit],[data-action]");
    if (!t) return;
    const digit = t.getAttribute("data-digit");
    const action = t.getAttribute("data-action");
    if (digit !== null) {
      if ($input.value.length < 12) $input.value += digit;
    } else if (action === "clear") {
      $input.value = "";
    } else if (action === "back") {
      $input.value = $input.value.slice(0, -1);
    }
    $input.focus();
  });

  $secondary?.addEventListener("click", () => handlers.onSecondary?.());

  $input.focus();

  return setError;
}