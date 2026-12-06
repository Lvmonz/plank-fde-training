import { ImageResponse } from "next/og";

export const alt = "WorkBot — Enterprise AI workflow platform";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: "72px 80px",
        backgroundColor: "#0a0a0a",
        color: "#fafafa",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "64px",
            height: "64px",
            borderRadius: "16px",
            backgroundColor: "#171717",
            border: "2px solid #3f3f46",
            fontSize: "34px",
            fontWeight: 700,
            color: "#fafafa",
          }}
        >
          W
        </div>
        <span
          style={{
            fontSize: "32px",
            fontWeight: 600,
            letterSpacing: "-0.02em",
          }}
        >
          WorkBot
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div
          style={{
            fontSize: "64px",
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: "-0.03em",
          }}
        >
          Enterprise AI Workflow Platform
        </div>
        <div
          style={{
            fontSize: "28px",
            lineHeight: 1.4,
            color: "#a1a1aa",
            maxWidth: "920px",
          }}
        >
          Automate repetitive operations, connect internal tools, and keep team
          processes reliable at scale.
        </div>
      </div>
    </div>,
    {
      ...size,
    },
  );
}
