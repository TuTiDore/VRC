import {
  adapterNames,
  type AdapterName,
  type Creator as RuntimeCreator,
  type DashboardData as RuntimeDashboardData,
  type Product as RuntimeProduct,
  type ProductDateSource,
} from "../../src/lib/dashboard.js";
import type { StorefrontConfig } from "../../src/lib/storefront.js";

export { adapterNames };
export type { AdapterName, ProductDateSource };

export interface GenericSelectors {
  creatorName?: string;
  profileImage?: string;
  products: string;
  productName: string;
  productUrl: string;
  thumbnail: string;
  date?: string;
}

export interface CreatorConfig extends StorefrontConfig {
  adapter?: AdapterName;
  name?: string;
  profileImage?: string;
  limit?: number;
  selectors?: GenericSelectors;
}

export interface OptimizedImage {
  avif: string;
  webp: string;
}

export interface Product extends RuntimeProduct {
  optimizedThumbnail?: OptimizedImage;
}

export interface Creator extends Omit<RuntimeCreator, "products"> {
  optimizedProfileImage?: OptimizedImage;
  products: Product[];
}

export interface DashboardData extends Omit<RuntimeDashboardData, "creators"> {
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
