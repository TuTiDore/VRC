import type { Page } from "@cloudflare/puppeteer";
import type { AdapterName, Creator, Product } from "../../src/lib/dashboard.js";
import type { CreatorConfig } from "./config.js";
import { applyReleaseDates, storefrontUrl } from "../../src/lib/storefront.js";

interface ExtractedPage {
  name: string;
  profileImage?: string;
  source: AdapterName;
  products: Product[];
}

/** This function is serialized into Chromium. Keep every helper inside it. */
export function extractInPage(config: CreatorConfig): ExtractedPage {
  const clean = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();
  const absolute = (value: string | null | undefined, base = location.href): string => {
    if (!value) return "";
    try { return new URL(value, base).toString(); } catch { return ""; }
  };
  const iso = (value: string | null | undefined): string | undefined => {
    if (!value) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  };
  const imageSource = (image: Element | null): string => {
    if (!image) return "";
    const srcset = image.getAttribute("srcset")?.trim().split(/\s+/)[0];
    return image.getAttribute("data-src") ?? image.getAttribute("src") ?? image.getAttribute("content") ?? srcset ?? "";
  };
  const unique = (products: Product[]): Product[] => {
    const seen = new Set<string>();
    return products.filter((product) => {
      if (!product.name || !product.url || !product.thumbnail || seen.has(product.url)) return false;
      seen.add(product.url);
      return true;
    });
  };
  const jsonAfter = <T>(marker: string): T => {
    const html = document.documentElement.innerHTML;
    const markerIndex = html.indexOf(marker);
    const start = html.indexOf("{", markerIndex + marker.length);
    if (markerIndex < 0 || start < 0) throw new Error(`Missing page data: ${marker}`);
    let depth = 0, inString = false, escaped = false;
    for (let index = start; index < html.length; index += 1) {
      const character = html[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') inString = false;
      } else if (character === '"') inString = true;
      else if (character === "{") depth += 1;
      else if (character === "}" && --depth === 0) return JSON.parse(html.slice(start, index + 1)) as T;
    }
    throw new Error(`Incomplete page data: ${marker}`);
  };

  const hostname = new URL(config.url).hostname.toLowerCase();
  const source: AdapterName = config.adapter ??
    (hostname === "jinxxy.com" || hostname.endsWith(".jinxxy.com") ? "jinxxy" :
      hostname === "gumroad.com" || hostname.endsWith(".gumroad.com") ? "gumroad" :
        document.documentElement.innerHTML.includes("window.payhipShop =") ? "payhip" : "generic");
  const limit = Math.min(config.limit ?? 4, 12);
  let name = config.name ?? "";
  let profileImage = config.profileImage;
  let products: Product[] = [];

  if (source === "payhip") {
    const shop = jsonAfter<{ user?: { shopName?: string; username?: string; resizedLogo?: { recommended?: { src?: string }; original?: { src?: string } } } }>("window.payhipShop =");
    name ||= shop.user?.shopName ?? shop.user?.username ?? "";
    profileImage ??= shop.user?.resizedLogo?.recommended?.src ?? shop.user?.resizedLogo?.original?.src;
    const cards = [...document.querySelectorAll(".grid-item.js-grid-item, .card-wrapper.product-card-wrapper")];
    products = cards.map((card) => {
      const link = card.querySelector("a.grid-item-link, h3.card__heading a");
      const image = card.querySelector("img.section-image:not(.section-image-second-hover), .card__media img");
      return { name: clean(card.querySelector("h4.name .text, h4.name, h3.card__heading")?.textContent), url: absolute(link?.getAttribute("href")), thumbnail: absolute(imageSource(image)) };
    });
  } else if (source === "gumroad") {
    const serialized = document.querySelector("[data-page]")?.getAttribute("data-page");
    if (!serialized) throw new Error("Gumroad page data was not found");
    const page = JSON.parse(serialized) as { props?: { title?: string; creator_profile?: { name?: string; avatar_url?: string }; sections?: Array<{ search_results?: { products?: Array<{ name?: string; url?: string; thumbnail_url?: string }> } }> } };
    const props = page.props;
    name ||= props?.creator_profile?.name ?? props?.title ?? "";
    profileImage ??= props?.creator_profile?.avatar_url;
    products = (props?.sections ?? []).flatMap((section) => (section.search_results?.products ?? []).map((product) => ({ name: product.name ?? "", url: absolute(product.url), thumbnail: absolute(product.thumbnail_url) })));
  } else if (source === "jinxxy") {
    const user = jsonAfter<{ name?: string; username?: string; profile_image?: { url?: string } | null }>('"user":');
    name ||= user.name ?? user.username ?? "";
    profileImage ??= user.profile_image?.url;
    if (document.documentElement.innerHTML.includes('"listings":')) {
      const listings = jsonAfter<{ products?: Array<{ name?: string; url?: string; category?: string; created_at?: string; thumbnails?: Array<{ url?: string }>; user_username?: string }> }>('"listings":').products ?? [];
      const avatars = listings.filter((listing) => listing.category === "avatars");
      products = (avatars.length ? avatars : listings).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")).map((listing) => ({
        name: listing.name ?? "",
        url: listing.url?.startsWith("https://")
          ? listing.url
          : new URL(`/${listing.user_username ?? user.username ?? ""}/${listing.url ?? ""}`, "https://jinxxy.com").toString(),
        thumbnail: listing.thumbnails?.[0]?.url ?? "",
        publishedAt: iso(listing.created_at),
      }));
    } else {
      const publicProducts = jsonAfter<{ payload?: Array<{ id?: string; name?: string; url?: string; cover?: { url?: string } | null; user?: { username?: string } }> }>('"products":').payload ?? [];
      products = publicProducts.sort((a, b) => (b.id ?? "").localeCompare(a.id ?? "")).map((product) => ({ name: product.name ?? "", url: new URL(`/${product.user?.username ?? user.username ?? ""}/${product.url ?? ""}`, "https://jinxxy.com").toString(), thumbnail: product.cover?.url ?? "" }));
    }
  } else {
    const selectors = config.selectors;
    if (!selectors) throw new Error("The generic adapter requires selectors");
    const nameNode = selectors.creatorName ? document.querySelector(selectors.creatorName) : null;
    const profileNode = selectors.profileImage ? document.querySelector(selectors.profileImage) : null;
    name ||= clean(nameNode?.textContent ?? nameNode?.getAttribute("content"));
    profileImage ??= absolute(imageSource(profileNode), config.url);
    products = [...document.querySelectorAll(selectors.products)].map((card) => {
      const nameNode = card.querySelector(selectors.productName);
      const link = card.querySelector(selectors.productUrl);
      const image = card.querySelector(selectors.thumbnail);
      const date = selectors.date ? card.querySelector(selectors.date) : null;
      return { name: clean(nameNode?.textContent ?? nameNode?.getAttribute("content")), url: absolute(link?.getAttribute("href") ?? link?.getAttribute("content")), thumbnail: absolute(imageSource(image)), publishedAt: iso(date?.getAttribute("datetime") ?? date?.getAttribute("content") ?? date?.textContent) };
    });
  }

  return { name: clean(name), ...(profileImage ? { profileImage: absolute(profileImage, config.url) } : {}), source, products: unique(products).slice(0, limit) };
}

function originalPayhipImage(url: string): string {
  const decoded = decodeURIComponent(url);
  const embedded = decoded.match(/https:\/\/pe56d\.s3\.amazonaws\.com\/[^?"']+/)?.[0];
  if (embedded) return embedded;
  const parsed = new URL(url);
  return parsed.hostname === "images.payhip.com" ? `https://pe56d.s3.amazonaws.com${parsed.pathname}` : url;
}

function normalizeProduct(product: Product): Product {
  const url = new URL(product.url);
  url.searchParams.delete("locale");
  return { ...product, name: product.name.trim(), url: url.toString(), thumbnail: originalPayhipImage(product.thumbnail) };
}

async function navigate(page: Page, url: string, productsSelector?: string): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForFunction(
    (selector) => document.readyState !== "loading" && (
      document.documentElement.innerHTML.includes("window.payhipShop =") ||
      document.querySelector("[data-page], .grid-item, .product-card-wrapper") !== null ||
      document.documentElement.innerHTML.includes('"listings":') ||
      document.documentElement.innerHTML.includes('"products":') ||
      (selector.length > 0 && document.querySelector(selector) !== null)
    ),
    { timeout: 30_000 },
    productsSelector ?? "",
  );
}

export async function extractCreator(page: Page, config: CreatorConfig, _previous?: Creator): Promise<Creator> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await navigate(page, attempt === 0 ? storefrontUrl(config) : config.url, config.selectors?.products);
      const profile = await page.evaluate(extractInPage, config);
      let extracted = profile;
      if (config.productsUrl && config.productsUrl !== config.url) {
        await navigate(page, config.productsUrl, config.selectors?.products);
        const productPage = await page.evaluate(extractInPage, config);
        extracted = { ...productPage, name: profile.name || productPage.name, profileImage: profile.profileImage ?? productPage.profileImage };
      }
      if (!extracted.name || extracted.products.length === 0) throw new Error("Creator or products were not found");
      return {
        ...extracted,
        ...(extracted.profileImage ? { profileImage: originalPayhipImage(extracted.profileImage) } : {}),
        url: config.url,
        products: applyReleaseDates(extracted.products.map(normalizeProduct), config),
        fetchedAt: new Date().toISOString(),
      };
    } catch (error) {
      lastError = error;
      if (attempt === 0) await page.reload({ waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => undefined);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
