import { beforeEach, describe, expect, it, vi } from "vitest";

class MemoryStorage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
  key(i: number): string | null {
    return Array.from(this.map.keys())[i] ?? null;
  }
}
(globalThis as unknown as { localStorage: Storage }).localStorage =
  new MemoryStorage() as unknown as Storage;

import { CURRENT_TERMS_VERSION } from "../src/lib/terms.js";
import {
  AUTO_LOCK_CHOICES,
  KEY_AUTO_LOCK_SECONDS,
  KEY_ONBOARDING,
  KEY_VERIFIER,
  _resetAppLockSessionForTests,
  clearAppLock,
  getAutoLockSeconds,
  getOnboardingState,
  isAppLockEnabled,
  isSessionUnlocked,
  migrateLegacyAppLockOnboarding,
  needsAppLockOnboarding,
  noteDocumentHidden,
  setAppLockPin,
  setAutoLockSeconds,
  APP_LOCK_NOW_EVENT,
  requestCompanionLockNow,
  setOnboardingState,
  shouldLockOnResume,
  validateCompanionPin,
  verifyAppLockPin,
} from "../src/lib/app-lock.js";

beforeEach(() => {
  localStorage.clear();
  _resetAppLockSessionForTests();
});

describe("companion PIN validation", () => {
  it("accepts 6–12 digits only", () => {
    expect(validateCompanionPin("12345")).not.toBeNull();
    expect(validateCompanionPin("123456")).toBeNull();
    expect(validateCompanionPin("123456789012")).toBeNull();
    expect(validateCompanionPin("12ab56")).not.toBeNull();
  });
});

describe("verifier", () => {
  it("round-trips verify after setAppLockPin", async () => {
    await setAppLockPin("654321");
    expect(isAppLockEnabled()).toBe(true);
    expect(isSessionUnlocked()).toBe(true);
    _resetAppLockSessionForTests();
    expect(await verifyAppLockPin("000000")).toBe(false);
    expect(await verifyAppLockPin("654321")).toBe(true);
  });

  it("clearAppLock removes verifier", async () => {
    await setAppLockPin("111222");
    clearAppLock();
    expect(isAppLockEnabled()).toBe(false);
    expect(localStorage.getItem(KEY_VERIFIER)).toBeNull();
  });
});

describe("onboarding migration", () => {
  it("silently skips legacy profiles that already accepted terms", () => {
    localStorage.setItem("piwallet.termsAcceptedVersion", String(CURRENT_TERMS_VERSION));
    localStorage.setItem("piwallet.termsAcceptedAt", new Date().toISOString());
    migrateLegacyAppLockOnboarding();
    expect(getOnboardingState()).toBe("skipped");
    expect(needsAppLockOnboarding()).toBe(false);
  });

  it("does not skip before terms are accepted", () => {
    migrateLegacyAppLockOnboarding();
    expect(getOnboardingState()).toBeNull();
    expect(needsAppLockOnboarding()).toBe(true);
  });
});

describe("resume locking", () => {
  it("locks immediately when timeout is 0", async () => {
    await setAppLockPin("123456");
    setAutoLockSeconds(0);
    _resetAppLockSessionForTests();
    await verifyAppLockPin("123456");
    noteDocumentHidden();
    expect(shouldLockOnResume()).toBe(true);
  });

  it("respects never while session", async () => {
    await setAppLockPin("123456");
    setAutoLockSeconds(-1);
    _resetAppLockSessionForTests();
    await verifyAppLockPin("123456");
    noteDocumentHidden();
    expect(shouldLockOnResume()).toBe(false);
  });
});

describe("auto-lock choices", () => {
  it("persists valid values", () => {
    for (const c of AUTO_LOCK_CHOICES) {
      setAutoLockSeconds(c.seconds);
      expect(getAutoLockSeconds()).toBe(c.seconds);
      expect(localStorage.getItem(KEY_AUTO_LOCK_SECONDS)).toBe(String(c.seconds));
    }
  });

  it("rejects invalid values", () => {
    expect(() => setAutoLockSeconds(42)).toThrow();
  });
});

describe("lock now", () => {
  it("dispatches event and clears session when enabled", async () => {
    const dispatch = vi.fn();
    vi.stubGlobal("window", { dispatchEvent: dispatch } as unknown as Window);
    await setAppLockPin("123456");
    expect(requestCompanionLockNow()).toBe(true);
    expect(dispatch).toHaveBeenCalledOnce();
    expect((dispatch.mock.calls[0]![0] as Event).type).toBe(APP_LOCK_NOW_EVENT);
    expect(isSessionUnlocked()).toBe(false);
    vi.unstubAllGlobals();
  });

  it("is a no-op when app lock is off", () => {
    vi.stubGlobal("window", { dispatchEvent: vi.fn() } as unknown as Window);
    expect(requestCompanionLockNow()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("onboarding state", () => {
  it("stores set and skipped", () => {
    setOnboardingState("set");
    expect(localStorage.getItem(KEY_ONBOARDING)).toBe("set");
    setOnboardingState("skipped");
    expect(getOnboardingState()).toBe("skipped");
  });
});