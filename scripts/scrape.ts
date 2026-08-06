import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mirrorImages } from "./mirror-images.js";
import { getAdapter, selectAdapter } from "./scrape/adapters/index.js";
import { mergeCreatorData } from "./scrape/merge.js";
import {
  adapterNames,
  type Creator,
  type CreatorConfig,
  type DashboardData,
} from "./scrape/types.js";
import { errorMessage, fetchHtml, isRecord } from "./scrape/utils.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = resolve(root, "creators.json");
const outputPath = resolve(root, ".generated/dashboard.json");
const defaultProductLimit = 4;
const concurrency = 4;

function parseConfig(value: unknown): CreatorConfig[] {
  if (!Array.isArray(value)) throw new Error("creators.json must contain an array");

  return value.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.url !== "string") {
      throw new Error(`creators.json entry ${index + 1} must have a url`);
    }

    const config = entry as unknown as CreatorConfig;
    const url = new URL(config.url);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error(`creators.json entry ${index + 1} must use an HTTP(S) URL`);
    }
    if (config.productsUrl) new URL(config.productsUrl);
    if (config.adapter && !adapterNames.includes(config.adapter)) {
      throw new Error(`Unknown adapter "${String(config.adapter)}" at entry ${index + 1}`);
    }
    if (config.limit !== undefined && (!Number.isInteger(config.limit) || config.limit < 1)) {
      throw new Error(`Entry ${index + 1} has an invalid limit`);
    }

    return config;
  });
}

async function readCache(): Promise<DashboardData | undefined> {
  try {
    return JSON.parse(await readFile(outputPath, "utf8")) as DashboardData;
  } catch {
    return undefined;
  }
}

async function mapConcurrent<T, U>(
  items: T[],
  worker: (item: T, index: number) => Promise<U>,
): Promise<U[]> {
  const results = new Array<U>(items.length);
  let nextIndex = 0;

  async function run(): Promise<void> {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

async function scrapeCreator(config: CreatorConfig): Promise<Creator> {
  const profileHtml = await fetchHtml(config.url);
  const productsHtml =
    config.productsUrl && config.productsUrl !== config.url
      ? await fetchHtml(config.productsUrl)
      : profileHtml;
  const source = selectAdapter(config, profileHtml);
  const scrape = getAdapter(source);
  const limit = Math.min(config.limit ?? defaultProductLimit, 12);
  const result = await scrape({ config, profileHtml, productsHtml, limit });

  if (!result.name) throw new Error("Creator name was not found");
  if (result.products.length === 0) throw new Error("No products were found");

  return {
    ...result,
    url: config.url,
    source,
    fetchedAt: new Date().toISOString(),
  };
}

async function main(): Promise<void> {
  const runStartedAt = new Date().toISOString();
  const configs = parseConfig(JSON.parse(await readFile(configPath, "utf8")));
  const cache = await readCache();
  const cachedByUrl = new Map(cache?.creators.map((creator) => [creator.url, creator]) ?? []);
  const uncachedFailures: string[] = [];

  const creators = await mapConcurrent(configs, async (config, index) => {
    const label = `[${index + 1}/${configs.length}] ${config.url}`;
    try {
      const creator = mergeCreatorData(
        await scrapeCreator(config),
        cachedByUrl.get(config.url),
        runStartedAt,
        cache?.generatedAt,
      );
      console.log(`${label} -> ${creator.name} (${creator.products.length} avatars)`);
      return creator;
    } catch (error) {
      const cached = cachedByUrl.get(config.url);
      if (cached) {
        console.warn(`${label} -> using cached data: ${errorMessage(error)}`);
        return mergeCreatorData(
          { ...cached, stale: true },
          cached,
          runStartedAt,
          cache?.generatedAt,
        );
      }

      uncachedFailures.push(`${config.url}: ${errorMessage(error)}`);
      console.error(`${label} -> failed: ${errorMessage(error)}`);
      return undefined;
    }
  });

  if (uncachedFailures.length > 0) {
    throw new Error(`Refresh failed:\n${uncachedFailures.map((failure) => `- ${failure}`).join("\n")}`);
  }

  const dashboard: DashboardData = {
    generatedAt: runStartedAt,
    creators: creators.filter((creator): creator is Creator => creator !== undefined),
  };
  const temporaryPath = `${outputPath}.tmp`;
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(temporaryPath, `${JSON.stringify(dashboard, null, 2)}\n`);
  await rename(temporaryPath, outputPath);
  console.log(`Wrote ${dashboard.creators.length} creators to .generated/dashboard.json`);
  await mirrorImages();
}

await main();
