/** After Previous / Next, bring the catalog count back into view. */
export function scrollCatalogCount(countId: string): void {
  document.getElementById(countId)?.scrollIntoView({ block: "start" });
}
