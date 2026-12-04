import { NRC_DISCLAIMER, NRC_SOURCE_URL } from "@/lib/nrc-display";

export function NrcDisclaimer() {
  return (
    <aside className="nrc-disclaimer">
      <p>{NRC_DISCLAIMER}</p>
      <p>
        Source:{" "}
        <a href={NRC_SOURCE_URL} rel="noopener noreferrer">
          National Response Center
        </a>
      </p>
    </aside>
  );
}
