import type { Adapter, AdapterName, CreatorConfig } from "../types.js";
import { scrapeGeneric } from "./generic.js";
import { scrapeGumroad } from "./gumroad.js";
import { scrapeJinxxy } from "./jinxxy.js";
import { scrapePayhip } from "./payhip.js";

const adapters: Record<AdapterName, Adapter> = {
  generic: scrapeGeneric,
  gumroad: scrapeGumroad,
  jinxxy: scrapeJinxxy,
  payhip: scrapePayhip,
};

export function selectAdapter(config: CreatorConfig, html: string): AdapterName {
  if (config.adapter) return config.adapter;

  const hostname = new URL(config.url).hostname.toLowerCase();
  if (hostname === "jinxxy.com" || hostname.endsWith(".jinxxy.com")) return "jinxxy";
  if (hostname === "gumroad.com" || hostname.endsWith(".gumroad.com")) return "gumroad";
  if (html.includes("window.payhipShop =")) return "payhip";
  if (config.selectors) return "generic";

  throw new Error(
    `Could not detect an adapter for ${config.url}; set adapter and selectors in creators.json`,
  );
}

export function getAdapter(name: AdapterName): Adapter {
  return adapters[name];
}
