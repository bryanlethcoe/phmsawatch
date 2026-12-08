import { runFoiaCrawl, type FoiaCrawlResume } from "@/lib/foia-refresh";

async function main() {
  let resume: FoiaCrawlResume | null = null;
  let result = await runFoiaCrawl({ maxRequests: 20, resume });
  while (!result.done && result.resume) {
    resume = result.resume;
    result = await runFoiaCrawl({ maxRequests: 20, resume });
  }
  console.log(JSON.stringify(result));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "FOIA refresh failed");
  process.exitCode = 1;
});
