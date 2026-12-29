import type { Product } from "./dashboard.js";

export interface StorefrontConfig {
  url: string;
  productsUrl?: string;
  releaseDates?: Record<string, string>;
}

// Jinxxy's profile cards omit creation dates. Keep the profile URL as the cache key.
export function storefrontUrl(config: StorefrontConfig): string {
  const url = new URL(config.url);
  if (!config.productsUrl && url.hostname === "jinxxy.com" && /^\/[^/]+\/?$/.test(url.pathname)) {
    url.pathname = `${url.pathname.replace(/\/$/, "")}/products`;
    return url.href;
  }
  return config.url;
}

export function applyReleaseDates<T extends Product>(products: T[], config: StorefrontConfig): T[] {
  return products.map(product => {
    const date = config.releaseDates?.[product.url];
    if (!date || product.publishedAt) return product;
    return { ...product, publishedAt: new Date(date).toISOString() };
  });
}
