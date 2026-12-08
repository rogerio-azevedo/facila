import { ImageResponse } from "next/og";

import { SYMBOL_PATH } from "@/components/brand/facila-logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#003366",
        }}
      >
        <svg width="116" height="142" viewBox="0 0 226 278">
          <path d={SYMBOL_PATH} fill="#ffffff" />
        </svg>
      </div>
    ),
    size,
  );
}
