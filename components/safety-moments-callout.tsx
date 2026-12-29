import { SiteLink } from "@/components/site-link";
import { regulatorySafetyMomentsName, regulatorySafetyMomentsUrl } from "@/lib/site";

export function SafetyMomentsCallout() {
  return (
    <section className="safety-moments-callout" aria-labelledby="safety-moments-heading">
      <p className="kicker">Related videos</p>
      <h2 id="safety-moments-heading" className="safety-moments-title">
        {regulatorySafetyMomentsName}
      </h2>
      <p className="safety-moments-copy">
        {regulatorySafetyMomentsName} publishes a new video every day in English and Spanish, drawn from PHMSA Watch data.
      </p>
      <p className="safety-moments-link">
        <SiteLink href={regulatorySafetyMomentsUrl}>Watch on YouTube</SiteLink>
      </p>
    </section>
  );
}
