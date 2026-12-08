import { describe, expect, it } from "vitest";
import { detectAllowedAttachmentMime } from "./attachment-mime";

describe("detectAllowedAttachmentMime", () => {
  it("identifies PDF, PNG, JPEG and WebP magic bytes", () => {
    expect(detectAllowedAttachmentMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toBe(
      "application/pdf",
    );
    expect(
      detectAllowedAttachmentMime(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe("image/png");
    expect(detectAllowedAttachmentMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      "image/jpeg",
    );
    expect(
      detectAllowedAttachmentMime(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toBe("image/webp");
  });

  it("rejects arbitrary or executable files", () => {
    expect(detectAllowedAttachmentMime(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
    expect(detectAllowedAttachmentMime(new TextEncoder().encode("<svg></svg>"))).toBeNull();
    expect(detectAllowedAttachmentMime(new Uint8Array([0x01, 0x02]))).toBeNull();
  });
});
