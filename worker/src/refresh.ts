import { parseDashboardData, trackingStart, type Creator, type DashboardData, type Product } from "../../src/lib/dashboard.js";
import type { CreatorConfig } from "./config.js";
import type { DashboardStore } from "./store.js";

const DEFAULT_BUDGET_MS = 8 * 60 * 1_000;

export interface RefreshResult {
  dashboard: DashboardData;
  refreshed: number;
  stale: number;
  failed: number;
  elapsedMs: number;
}

export interface RefreshBrowser<PageType> {
  newPage(): Promise<PageType>;
  close(): Promise<void>;
}

export interface RefreshPage {
  setDefaultTimeout(milliseconds: number): void;
  close(): Promise<void>;
}

export interface RefreshOptions<PageType extends RefreshPage> {
  extract: (page: PageType, config: CreatorConfig, previous?: Creator) => Promise<Creator>;
  budgetMs?: number;
  now?: () => number;
}

function mergeProduct(fresh: Product, previous: Product | undefined, runStartedAt: string, trackingStartedAt: string): Product {
  return {
    ...fresh,
    publishedAt: fresh.publishedAt ?? previous?.publishedAt,
    firstSeenAt: previous?.firstSeenAt ?? (previous ? trackingStartedAt : runStartedAt),
    thumbnailModifiedAt:
      fresh.thumbnailModifiedAt ??
      (previous?.thumbnail === fresh.thumbnail ? previous.thumbnailModifiedAt : undefined),
  };
}

async function beforeDeadline<T>(work: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("browser budget expired")), milliseconds);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function mergeCreator(fresh: Creator, previous: Creator | undefined, runStartedAt: string): Creator {
  const products = new Map(previous?.products.map((product) => [product.url, product]) ?? []);
  const trackingStartedAt = previous ? trackingStart(previous) : runStartedAt;
  return {
    ...fresh,
    stale: undefined,
    trackingStartedAt,
    products: fresh.products.map((product) => mergeProduct(product, products.get(product.url), runStartedAt, trackingStartedAt)),
  };
}

export async function refreshDashboard<PageType extends RefreshPage>(
  configs: CreatorConfig[],
  previous: DashboardData | null,
  store: DashboardStore,
  launchBrowser: () => Promise<RefreshBrowser<PageType>>,
  options: RefreshOptions<PageType>,
): Promise<RefreshResult> {
  const now = options.now ?? Date.now;
  const started = now();
  const runStartedAt = new Date(started).toISOString();
  const deadline = started + (options.budgetMs ?? DEFAULT_BUDGET_MS);
  const extract = options.extract;
  const cached = new Map(previous?.creators.map((creator) => [creator.url, creator]) ?? []);
  const creators: Creator[] = [];
  const failures: string[] = [];
  let refreshed = 0;
  let stale = 0;
  let browser: RefreshBrowser<PageType> | undefined;
  let page: PageType | undefined;

  try {
    browser = await launchBrowser();
    page = await browser.newPage();
    page.setDefaultTimeout(30_000);
    for (const config of configs) {
      const prior = cached.get(config.url);
      if (now() >= deadline) {
        if (prior) {
          creators.push({ ...prior, stale: true });
          stale += 1;
        } else failures.push(`${config.url}: browser budget expired`);
        continue;
      }
      try {
        const fresh = await beforeDeadline(extract(page, config, prior), Math.max(1, deadline - now()));
        creators.push(mergeCreator(fresh, prior, runStartedAt));
        refreshed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (prior) {
          creators.push({ ...prior, stale: true });
          stale += 1;
        } else failures.push(`${config.url}: ${message}`);
      }
    }
  } finally {
    if (page) await page.close().catch(() => undefined);
    if (browser) await browser.close().catch(() => undefined);
  }

  if (failures.length > 0) throw new Error(`Refresh has uncached failures:\n${failures.join("\n")}`);
  if (creators.length !== configs.length) throw new Error("Refresh did not retain every configured creator");
  const dashboard = parseDashboardData({ generatedAt: runStartedAt, creators });
  const bytes = new TextEncoder().encode(JSON.stringify(dashboard)).byteLength;
  if (bytes > 24 * 1024 * 1024) throw new Error(`Dashboard document is too large (${bytes} bytes)`);
  await store.publish(dashboard);
  return { dashboard, refreshed, stale, failed: failures.length, elapsedMs: now() - started };
}
