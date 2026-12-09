import { describe, expect, it } from "vitest";

import {
  generateOpaqueRefreshToken,
  hashRefreshToken,
  signMobileAccessToken,
  verifyMobileAccessToken,
} from "./jwt";

describe("mobile JWT & refresh token security", () => {
  it("signs and verifies a valid access token", () => {
    const now = 1_700_000_000;
    const token = signMobileAccessToken(
      {
        sub: "user-1",
        cid: "company-1",
        sid: "session-1",
        role: "technician",
      },
      now,
      900,
    );

    const verified = verifyMobileAccessToken(token, now + 60);
    expect(verified).toMatchObject({
      sub: "user-1",
      cid: "company-1",
      sid: "session-1",
      role: "technician",
    });
  });

  it("rejects expired or tampered tokens", () => {
    const now = 1_700_000_000;
    const token = signMobileAccessToken(
      {
        sub: "user-1",
        cid: "company-1",
        sid: "session-1",
        role: "technician",
      },
      now,
      60,
    );

    expect(verifyMobileAccessToken(token, now + 61)).toBeNull();
    expect(verifyMobileAccessToken(`${token}tampered`, now + 10)).toBeNull();
    expect(verifyMobileAccessToken("not.a.valid.jwt.token", now + 10)).toBeNull();
  });

  it("generates high-entropy refresh tokens and deterministic SHA-256 hashes", () => {
    const t1 = generateOpaqueRefreshToken();
    const t2 = generateOpaqueRefreshToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(48);
    expect(hashRefreshToken(t1)).toBe(hashRefreshToken(t1));
    expect(hashRefreshToken(t1)).not.toBe(hashRefreshToken(t2));
  });
});
