import type { Product, ProductDateSource } from "./types.js";

export interface ProductDate {
  value: string;
  source: ProductDateSource;
}

function validDate(value: string | undefined): string | undefined {
  if (!value || Number.isNaN(Date.parse(value))) return undefined;
  return value;
}

/** Select the most trustworthy available date for display and ranking. */
export function productDate(product: Product): ProductDate | undefined {
  const publishedAt = validDate(product.publishedAt);
  if (publishedAt) return { value: publishedAt, source: "published" };

  const thumbnailModifiedAt = validDate(product.thumbnailModifiedAt);
  if (thumbnailModifiedAt) {
    return { value: thumbnailModifiedAt, source: "thumbnail-updated" };
  }

  const firstSeenAt = validDate(product.firstSeenAt);
  if (firstSeenAt) return { value: firstSeenAt, source: "first-seen" };

  return undefined;
}
