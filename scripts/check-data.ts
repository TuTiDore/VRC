import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const dataPath = resolve(".generated/dashboard.json");

try {
  const data = JSON.parse(await readFile(dataPath, "utf8")) as { creators?: unknown[] };
  if (!Array.isArray(data.creators) || data.creators.length === 0) {
    throw new Error("the creator list is empty");
  }
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(
    [
      "\nMissing or invalid generated storefront data.",
      `Expected: ${dataPath}`,
      `Reason: ${reason}`,
      "\nRun `pnpm scrape` once, then start the site again.\n",
    ].join("\n"),
  );
  process.exit(1);
}
