export const adapterNames = ["jinxxy", "gumroad", "payhip", "generic"] as const;

export type AdapterName = (typeof adapterNames)[number];

export interface GenericSelectors {
  creatorName?: string;
  profileImage?: string;
  products: string;
  productName: string;
  productUrl: string;
  thumbnail: string;
  date?: string;
}

export interface CreatorConfig {
  url: string;
  productsUrl?: string;
  adapter?: AdapterName;
  name?: string;
  profileImage?: string;
  limit?: number;
  selectors?: GenericSelectors;
}

export type ProductDateSource = "published" | "first-seen" | "thumbnail-updated";

export interface OptimizedImage {
  avif: string;
  webp: string;
}

export interface Product {
  name: string;
  url: string;
  thumbnail: string;
  publishedAt?: string;
  firstSeenAt?: string;
  thumbnailModifiedAt?: string;
  optimizedThumbnail?: OptimizedImage;
}

export interface Creator {
  name: string;
  url: string;
  profileImage?: string;
  optimizedProfileImage?: OptimizedImage;
  source: AdapterName;
  products: Product[];
  fetchedAt: string;
  stale?: boolean;
}

export interface DashboardData {
  generatedAt: string;
  creators: Creator[];
}

export interface ScrapeContext {
  config: CreatorConfig;
  profileHtml: string;
  productsHtml: string;
  limit: number;
}

export interface ScrapedCreator {
  name: string;
  profileImage?: string;
  products: Product[];
}

export type Adapter = (context: ScrapeContext) => Promise<ScrapedCreator>;
