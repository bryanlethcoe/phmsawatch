import { runFoiaCrawl } from "@/lib/foia-refresh";

runFoiaCrawl()
  .then((result) => {
    console.log(JSON.stringify(result));
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "FOIA refresh failed");
    process.exitCode = 1;
  });
