import { ImageResponse } from "next/og";

export const alt = "BriefReady: a clear brief from a vague request";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        background: "#262626",
        color: "#ffffff",
      }}
    >
      <div style={{ display: "flex", fontSize: 112, fontWeight: 700 }}>
        <span>Brief</span>
        <span style={{ color: "#ecb93e" }}>Ready</span>
      </div>
      <div style={{ width: 160, height: 10, background: "#ecb93e" }} />
      <div style={{ marginTop: 32, fontSize: 40 }}>
        A vague client request in, a brief you can trust out.
      </div>
    </div>,
    size,
  );
}
