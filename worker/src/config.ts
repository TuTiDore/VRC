import creatorConfig from "../../creators.json";
import type { AdapterName } from "../../src/lib/dashboard.js";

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

export const creators = creatorConfig as CreatorConfig[];
