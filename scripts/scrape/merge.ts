import type { Creator, Product } from "./types.js";
import { trackingStart } from "../../src/lib/dashboard.js";

interface LegacyProduct extends Product {
  date?: string;
  dateSource?: "published" | "thumbnail-updated";
}

function legacyDate(
  product: Product | undefined,
  source: LegacyProduct["dateSource"],
): string | undefined {
  const legacy = product as LegacyProduct | undefined;
  return legacy && legacy.dateSource === source ? legacy.date : undefined;
}

function observedAt(value: string | undefined, fallback: string): string {
  return value && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

function mergeProduct(
  fresh: Product,
  cached: Product | undefined,
  runStartedAt: string,
  cachedAt: string | undefined,
): Product {
  const { date: _date, dateSource: _dateSource, ...withoutLegacyDate } = fresh as LegacyProduct;

  return {
    ...withoutLegacyDate,
    publishedAt:
      fresh.publishedAt ??
      legacyDate(fresh, "published") ??
      cached?.publishedAt ??
      legacyDate(cached, "published"),
    firstSeenAt:
      cached?.firstSeenAt ?? (cached ? observedAt(cachedAt, runStartedAt) : runStartedAt),
    thumbnailModifiedAt:
      fresh.thumbnailModifiedAt ??
      legacyDate(fresh, "thumbnail-updated") ??
      cached?.thumbnailModifiedAt ??
      legacyDate(cached, "thumbnail-updated"),
    optimizedThumbnail: fresh.optimizedThumbnail ?? cached?.optimizedThumbnail,
  };
}

/**
 * Carry durable product metadata across refreshes. Product URLs are the stable
 * identity exposed by every supported storefront.
 */
export function mergeCreatorData(
  fresh: Creator,
  cached: Creator | undefined,
  runStartedAt: string,
  cacheGeneratedAt?: string,
): Creator {
  const cachedProducts = new Map(cached?.products.map((product) => [product.url, product]) ?? []);
  const cachedAt = cached ? (cached.fetchedAt ?? cacheGeneratedAt) : undefined;

  return {
    ...fresh,
    trackingStartedAt: cached ? trackingStart(cached) : runStartedAt,
    optimizedProfileImage: fresh.optimizedProfileImage ?? cached?.optimizedProfileImage,
    products: fresh.products.map((product) =>
      mergeProduct(product, cachedProducts.get(product.url), runStartedAt, cachedAt),
    ),
  };
}
