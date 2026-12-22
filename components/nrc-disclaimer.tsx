import { SiteLink } from "@/components/site-link";
import { NRC_DISCLAIMER, NRC_SOURCE_URL } from "@/lib/nrc-display";

export function NrcDisclaimer() {
  return (
    <aside className="nrc-disclaimer">
      <p>{NRC_DISCLAIMER}</p>
      <p>
        Source:{" "}
        <SiteLink href={NRC_SOURCE_URL}>
          National Response Center
        </SiteLink>
      </p>
    </aside>
  );
}
