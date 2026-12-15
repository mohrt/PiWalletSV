/**
 * Optional companion app lock (casual-access screen gate).
 *
 * Stores a PIN verifier in localStorage — never the Pi vault PIN or
 * plaintext companion PIN. Unlocked state is in-memory only.
 */
import { isTermsAccepted } from "./terms.js";

export const KEY_VERIFIER = "piwallet.appLock.verifier";
export const KEY_ONBOARDING = "piwallet.appLock.onboarding";
export const KEY_AUTO_LOCK_SECONDS = "piwallet.appLock.autoLockSeconds";

export type AppLockOnboarding = "set" | "skipped";

export const DEFAULT_AUTO_LOCK_SECONDS = 300;

/** Auto-lock after background; -1 = cold start only. */
export const AUTO_LOCK_CHOICES: { seconds: number; label: string }[] = [
  { seconds: 0, label: "Immediately when you leave the app" },
  { seconds: 60, label: "1 minute" },
  { seconds: 300, label: "5 minutes" },
  { seconds: 900, label: "15 minutes" },
  { seconds: -1, label: "Never (until you close the tab)" },
];

const VERIFIER_VERSION = 1;
const PBKDF2_ITERATIONS = 120_000;

interface StoredVerifier {
  v: number;
  saltB64: string;
  hashB64: string;
  iterations: number;
}

let sessionUnlocked = false;
let hiddenAt: number | null = null;
let failStreak = 0;
let lockoutUntil = 0;

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

async function derivePinHash(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const saltBytes = new Uint8Array(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );
  return new Uint8Array(bits);
}

function readVerifier(): StoredVerifier | null {
  const raw = storage()?.getItem(KEY_VERIFIER);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as StoredVerifier;
    if (
      v.v !== VERIFIER_VERSION ||
      typeof v.saltB64 !== "string" ||
      typeof v.hashB64 !== "string" ||
      typeof v.iterations !== "number"
    ) {
      return null;
    }
    return v;
  } catch {
    return null;
  }
}

/** True when a PIN verifier is on this device. */
export function isAppLockEnabled(): boolean {
  return readVerifier() !== null;
}

export function getOnboardingState(): AppLockOnboarding | null {
  const v = storage()?.getItem(KEY_ONBOARDING);
  return v === "set" || v === "skipped" ? v : null;
}

export function setOnboardingState(state: AppLockOnboarding): void {
  storage()?.setItem(KEY_ONBOARDING, state);
}

/**
 * Existing profiles that accepted terms before app lock shipped: skip
 * first-run onboarding without showing a modal.
 */
export function migrateLegacyAppLockOnboarding(): void {
  if (getOnboardingState() !== null) return;
  if (!isTermsAccepted()) return;
  setOnboardingState("skipped");
}

export function needsAppLockOnboarding(): boolean {
  return getOnboardingState() === null;
}

export function getAutoLockSeconds(): number {
  const raw = storage()?.getItem(KEY_AUTO_LOCK_SECONDS) ?? null;
  if (raw === null) return DEFAULT_AUTO_LOCK_SECONDS;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return DEFAULT_AUTO_LOCK_SECONDS;
  if (AUTO_LOCK_CHOICES.some((c) => c.seconds === n)) return n;
  return DEFAULT_AUTO_LOCK_SECONDS;
}

export function setAutoLockSeconds(seconds: number): void {
  if (!AUTO_LOCK_CHOICES.some((c) => c.seconds === seconds)) {
    throw new Error("invalid auto-lock value");
  }
  storage()?.setItem(KEY_AUTO_LOCK_SECONDS, String(seconds));
}

/** Companion PIN: 6–12 digits; not the Pi vault PIN. */
export function validateCompanionPin(pin: string): string | null {
  if (!/^\d{6,12}$/.test(pin)) {
    return "Use 6–12 digits. This is not your Pi device PIN.";
  }
  return null;
}

export function isSessionUnlocked(): boolean {
  return !isAppLockEnabled() || sessionUnlocked;
}

export function markSessionUnlocked(): void {
  sessionUnlocked = true;
  failStreak = 0;
  lockoutUntil = 0;
}

export function lockSession(): void {
  if (!isAppLockEnabled()) return;
  sessionUnlocked = false;
}

/** Settings → Lock now; main.ts shows the unlock gate on this event. */
export const APP_LOCK_NOW_EVENT = "piwallet:app-lock-now";

/** Immediately require PIN again (ignores auto-lock timeout). */
export function requestCompanionLockNow(): boolean {
  if (!isAppLockEnabled()) return false;
  lockSession();
  window.dispatchEvent(new Event(APP_LOCK_NOW_EVENT));
  return true;
}

export function lockoutRemainingMs(): number {
  return Math.max(0, lockoutUntil - Date.now());
}

export async function setAppLockPin(pin: string): Promise<void> {
  const err = validateCompanionPin(pin);
  if (err) throw new Error(err);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, salt);
  const stored: StoredVerifier = {
    v: VERIFIER_VERSION,
    saltB64: bytesToB64(salt),
    hashB64: bytesToB64(hash),
    iterations: PBKDF2_ITERATIONS,
  };
  storage()?.setItem(KEY_VERIFIER, JSON.stringify(stored));
  markSessionUnlocked();
}

export async function verifyAppLockPin(pin: string): Promise<boolean> {
  if (lockoutRemainingMs() > 0) return false;

  const stored = readVerifier();
  if (!stored) {
    markSessionUnlocked();
    return true;
  }

  const salt = b64ToBytes(stored.saltB64);
  const expected = b64ToBytes(stored.hashB64);
  const got = await derivePinHash(pin, salt);
  const ok = timingSafeEqual(got, expected);
  if (ok) {
    markSessionUnlocked();
    return true;
  }

  failStreak += 1;
  if (failStreak >= 3) {
    const backoffMs = Math.min(30_000, 1000 * 2 ** (failStreak - 3));
    lockoutUntil = Date.now() + backoffMs;
  }
  return false;
}

/** Remove PIN lock from this browser (Settings or forgot-PIN flow). */
export function clearAppLock(): void {
  storage()?.removeItem(KEY_VERIFIER);
  sessionUnlocked = false;
  failStreak = 0;
  lockoutUntil = 0;
}

export function noteDocumentHidden(): void {
  hiddenAt = Date.now();
}

/**
 * When returning from background, should we require PIN again?
 * Call only when a verifier exists and the session was unlocked.
 */
export function shouldLockOnResume(): boolean {
  if (!isAppLockEnabled() || !sessionUnlocked) return false;
  const timeout = getAutoLockSeconds();
  if (timeout < 0) return false;
  if (hiddenAt === null) return false;
  if (timeout === 0) return true;
  return Date.now() - hiddenAt >= timeout * 1000;
}

export function resetHiddenTracking(): void {
  hiddenAt = null;
}

/** For backup export: whether lock was enabled on this device. */
export function appLockEnabledForBackup(): boolean {
  return isAppLockEnabled();
}

/** Reset in-memory session (unit tests). */
export function _resetAppLockSessionForTests(): void {
  sessionUnlocked = false;
  hiddenAt = null;
  failStreak = 0;
  lockoutUntil = 0;
}