import { describe, expect, it } from "vitest";

import { docsBaseForCompanionHost } from "../src/lib/config.js";

describe("docsBaseForCompanionHost", () => {
  it("maps official dev and prod app hosts", () => {
    expect(docsBaseForCompanionHost("app.dev.piwalletsv.com")).toBe(
      "https://dev.piwalletsv.com",
    );
    expect(docsBaseForCompanionHost("app.piwalletsv.com")).toBe(
      "https://piwalletsv.com",
    );
  });

  it("is case-insensitive", () => {
    expect(docsBaseForCompanionHost("APP.DEV.PIWALLETSV.COM")).toBe(
      "https://dev.piwalletsv.com",
    );
  });

  it("returns null for localhost and unknown hosts", () => {
    expect(docsBaseForCompanionHost("localhost")).toBeNull();
    expect(docsBaseForCompanionHost("127.0.0.1")).toBeNull();
  });
});