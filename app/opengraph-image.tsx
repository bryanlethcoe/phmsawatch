import { ImageResponse } from "next/og";

export const alt = "PHMSA Watch — enforcement actions and incident filings";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#f3eee4",
          color: "#1a1714",
          padding: "56px 64px",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, letterSpacing: 3, textTransform: "uppercase", color: "#3e3933" }}>
          <span>Public data</span>
          <span>49 CFR Parts 190–195</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 86, lineHeight: 0.95, letterSpacing: -2 }}>PHMSA Watch</div>
          <div style={{ display: "flex", fontSize: 34, marginTop: 18 }}>Enforcement actions and incident filings</div>
        </div>
        <div style={{ display: "flex", height: 8, background: "#13241c" }} />
        <div style={{ display: "flex", fontSize: 24, color: "#3e3933" }}>
          Pipeline safety orders, proposed penalties, and operator incident reports.
        </div>
      </div>
    ),
    { ...size },
  );
}
