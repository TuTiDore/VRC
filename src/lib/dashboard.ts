export const adapterNames = ["jinxxy", "gumroad", "payhip", "generic"] as const;

export type AdapterName = (typeof adapterNames)[number];
export type ProductDateSource = "published" | "first-seen" | "thumbnail-updated";

export interface Product {
  name: string;
  url: string;
  thumbnail: string;
  preview?: string;
  publishedAt?: string;
  firstSeenAt?: string;
  thumbnailModifiedAt?: string;
}

export interface Creator {
  name: string;
  url: string;
  profileImage?: string;
  profilePreview?: string;
  source: AdapterName;
  products: Product[];
  trackingStartedAt?: string;
  fetchedAt: string;
  stale?: boolean;
}

export interface DashboardData {
  generatedAt: string;
  creators: Creator[];
}

export interface ProductDate {
  value: string;
  source: ProductDateSource;
}

function validDate(value: string | undefined): string | undefined {
  return value && !Number.isNaN(Date.parse(value)) ? value : undefined;
}

// Older snapshots only recorded observation times on individual products.
export function trackingStart(creator: Creator): string {
  if (creator.trackingStartedAt) return creator.trackingStartedAt;
  let earliest: string | undefined;
  for (const { firstSeenAt } of creator.products) {
    if (firstSeenAt && (!earliest || Date.parse(firstSeenAt) < Date.parse(earliest))) {
      earliest = firstSeenAt;
    }
  }
  return earliest ?? creator.fetchedAt;
}

export function productDate(product: Product, trackingStartedAt?: string): ProductDate | undefined {
  const publishedAt = validDate(product.publishedAt);
  if (publishedAt) return { value: publishedAt, source: "published" };
  const thumbnailModifiedAt = validDate(product.thumbnailModifiedAt);
  if (thumbnailModifiedAt) return { value: thumbnailModifiedAt, source: "thumbnail-updated" };
  const firstSeenAt = validDate(product.firstSeenAt);
  // The initial catalog could have been on sale for years before we saw it.
  if (firstSeenAt && trackingStartedAt && Date.parse(firstSeenAt) <= Date.parse(trackingStartedAt)) return undefined;
  return firstSeenAt ? { value: firstSeenAt, source: "first-seen" } : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function isPreview(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** Validate untrusted API/KV data at the boundary. */
export function parseDashboardData(value: unknown): DashboardData {
  if (!isRecord(value) || !isDate(value.generatedAt) || !Array.isArray(value.creators)) {
    throw new Error("Dashboard document has an invalid root");
  }
  const creatorUrls = new Set<string>();
  const creators = value.creators.map((candidate, creatorIndex): Creator => {
    if (
      !isRecord(candidate) ||
      typeof candidate.name !== "string" ||
      !candidate.name.trim() ||
      !isHttpUrl(candidate.url) ||
      !adapterNames.includes(candidate.source as AdapterName) ||
      !isDate(candidate.fetchedAt) ||
      (candidate.trackingStartedAt !== undefined && !isDate(candidate.trackingStartedAt)) ||
      !Array.isArray(candidate.products) ||
      candidate.products.length === 0
    ) {
      throw new Error(`Creator ${creatorIndex + 1} is invalid`);
    }
    if (creatorUrls.has(candidate.url)) throw new Error(`Duplicate creator URL: ${candidate.url}`);
    creatorUrls.add(candidate.url);
    if (candidate.profileImage !== undefined && !isHttpUrl(candidate.profileImage)) {
      throw new Error(`Creator ${candidate.url} has an invalid profile image`);
    }

    const productUrls = new Set<string>();
    const products = candidate.products.map((product, productIndex): Product => {
      if (
        !isRecord(product) ||
        typeof product.name !== "string" ||
        !product.name.trim() ||
        !isHttpUrl(product.url) ||
        !isHttpUrl(product.thumbnail)
      ) {
        throw new Error(`Product ${productIndex + 1} for ${candidate.url} is invalid`);
      }
      if (productUrls.has(product.url)) throw new Error(`Duplicate product URL: ${product.url}`);
      productUrls.add(product.url);
      for (const field of ["publishedAt", "firstSeenAt", "thumbnailModifiedAt"] as const) {
        if (product[field] !== undefined && !isDate(product[field])) {
          throw new Error(`Product ${product.url} has an invalid ${field}`);
        }
      }
      return {
        name: product.name.trim(),
        url: product.url,
        thumbnail: product.thumbnail,
        ...(isPreview(product.preview) ? { preview: product.preview } : {}),
        ...(typeof product.publishedAt === "string" ? { publishedAt: product.publishedAt } : {}),
        ...(typeof product.firstSeenAt === "string" ? { firstSeenAt: product.firstSeenAt } : {}),
        ...(typeof product.thumbnailModifiedAt === "string"
          ? { thumbnailModifiedAt: product.thumbnailModifiedAt }
          : {}),
      };
    });

    return {
      name: candidate.name.trim(),
      url: candidate.url,
      ...(typeof candidate.profileImage === "string" ? { profileImage: candidate.profileImage } : {}),
      ...(isPreview(candidate.profilePreview) ? { profilePreview: candidate.profilePreview } : {}),
      source: candidate.source as AdapterName,
      products,
      ...(typeof candidate.trackingStartedAt === "string" ? { trackingStartedAt: candidate.trackingStartedAt } : {}),
      fetchedAt: candidate.fetchedAt,
      ...(candidate.stale === true ? { stale: true } : {}),
    };
  });

  return { generatedAt: value.generatedAt, creators };
}
