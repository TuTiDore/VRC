import { DomainWorkerPool } from "../async-workers.js";
import type { Product } from "./types.js";

const requestHeaders = {
  Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.8",
  "User-Agent":
    "Mozilla/5.0 (compatible; VRC-Creator-Dashboard/1.0; +https://github.com/TuTiDore/VRC)",
};

const requestWorkers = new DomainWorkerPool(16, 750);
const wait = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function fetchHtml(url: string): Promise<string> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await requestWorkers.run(url, () =>
        fetch(url, {
          headers: requestHeaders,
          redirect: "follow",
          signal: AbortSignal.timeout(30_000),
        }),
      );

      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }

      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        const retryDelay = attempt * 750;
        console.warn(
          `Request to ${new URL(url).hostname} failed (attempt ${attempt}/3); retrying in ${retryDelay}ms: ${errorMessage(error)}`,
        );
        await wait(retryDelay);
      }
    }
  }

  throw new Error(`Could not fetch ${url}: ${errorMessage(lastError)}`);
}

export function extractJsonObject<T>(html: string, marker: string): T {
  const markerIndex = html.indexOf(marker);
  if (markerIndex === -1) throw new Error(`Could not find data marker: ${marker}`);

  const start = html.indexOf("{", markerIndex + marker.length);
  if (start === -1) throw new Error(`Could not find JSON after marker: ${marker}`);

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < html.length; index += 1) {
    const character = html[index];

    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }

    if (character === '"') inString = true;
    else if (character === "{") depth += 1;
    else if (character === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(html.slice(start, index + 1)) as T;
    }
  }

  throw new Error(`JSON after marker was incomplete: ${marker}`);
}

export function cleanText(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function absoluteUrl(value: string | undefined, base: string): string {
  if (!value) return "";
  try {
    return new URL(value, base).toString();
  } catch {
    return "";
  }
}

export function toIsoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function originalPayhipImageUrl(url: string): string {
  const embeddedS3Url = url.match(/https:\/\/pe56d\.s3\.amazonaws\.com\/[^?"']+/)?.[0];
  if (embeddedS3Url) return embeddedS3Url;

  const payhipImage = new URL(url);
  if (payhipImage.hostname === "images.payhip.com") {
    return `https://pe56d.s3.amazonaws.com${payhipImage.pathname}`;
  }

  return url;
}

export async function getImageModifiedDate(url: string): Promise<string | undefined> {
  try {
    const requestUrl = originalPayhipImageUrl(url);
    const response = await requestWorkers.run(requestUrl, () =>
      fetch(requestUrl, {
        method: "HEAD",
        headers: requestHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      }),
    );
    if (!response.ok) return undefined;
    return toIsoDate(response.headers.get("last-modified") ?? undefined);
  } catch {
    return undefined;
  }
}

export async function addImageDates(products: Product[]): Promise<Product[]> {
  return Promise.all(
    products.map(async (product) => {
      if (product.publishedAt || product.thumbnailModifiedAt) return product;
      const date = await getImageModifiedDate(product.thumbnail);
      return date ? { ...product, thumbnailModifiedAt: date } : product;
    }),
  );
}

export function uniqueProducts(products: Product[]): Product[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (!product.name || !product.url || !product.thumbnail || seen.has(product.url)) return false;
    seen.add(product.url);
    return true;
  });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
