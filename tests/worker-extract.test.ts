import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import type { CreatorConfig } from "../worker/src/config.js";
import { extractInPage } from "../worker/src/extract.js";
import { applyReleaseDates, storefrontUrl } from "../src/lib/storefront.js";
import { productDate } from "../src/lib/dashboard.js";

test("Jinxxy profiles use dated listings without changing explicit product paths", () => {
  const url = "https://jinxxy.com/fixture/";
  assert.equal(storefrontUrl({ url }), `${url}products`);
  assert.equal(storefrontUrl({ url: `${url}products` }), `${url}products`);
  assert.equal(storefrontUrl({ url, productsUrl: url }), url);
});

test("verified dates qualify on first import without replacing store dates", () => {
  const url = "https://payhip.com/b/example";
  const product = { url, name: "Avatar", thumbnail: "https://example.com/image.png", firstSeenAt: "2026-12-28" };
  const products = applyReleaseDates([product, { ...product, url: `${url}2`, publishedAt: "2026-12-25" }], {
    url: "https://payhip.com/shop",
    releaseDates: { [url]: "2026-12-26", [`${url}2`]: "2026-12-27" },
  });
  assert.deepEqual(productDate(products[0], product.firstSeenAt), { source: "published", value: "2026-12-26T00:00:00.000Z" });
  assert.equal(productDate(products[1], product.firstSeenAt)?.value, "2026-12-25");
});

async function extract(name: string, config: CreatorConfig) {
  const html = await readFile(new URL(`./fixtures/${name}.html`, import.meta.url), "utf8");
  const parsed = parseHTML(html);
  Object.defineProperty(globalThis, "document", { value: parsed.document, configurable: true });
  Object.defineProperty(globalThis, "location", { value: new URL(config.url), configurable: true });
  return extractInPage(config);
}

test("Browser Run Jinxxy adapter extracts fixture data", async () => {
  const result = await extract("jinxxy", { url: "https://jinxxy.com/fixture-jinxxy" });
  assert.equal(result.source, "jinxxy");
  assert.equal(result.name, "Fixture Jinxxy");
  assert.deepEqual(result.products.map((product) => product.name), ["Nova", "Comet"]);
});

test("Browser Run preserves external Jinxxy listing links", async () => {
  const result = await extract("jinxxy-external", { url: "https://jinxxy.com/external/products" });
  assert.equal(result.products[0]?.url, "https://store.example/b/star");
});

test("Browser Run Gumroad adapter extracts fixture data", async () => {
  const result = await extract("gumroad", { url: "https://fixture.gumroad.com/" });
  assert.equal(result.source, "gumroad");
  assert.equal(result.name, "Fixture Gumroad");
  assert.equal(result.products.length, 2);
});

test("Browser Run Payhip adapter extracts fixture data", async () => {
  const result = await extract("payhip", { url: "https://fixture.payhip.test/" });
  assert.equal(result.source, "payhip");
  assert.equal(result.name, "Fixture Payhip");
  assert.equal(result.products[0]?.name, "Moon");
});

test("Browser Run generic adapter extracts fixture data", async () => {
  const result = await extract("generic", {
    url: "https://fixture.example/avatars",
    adapter: "generic",
    selectors: {
      creatorName: ".creator-name",
      profileImage: ".creator-avatar",
      products: ".product",
      productName: "h2",
      productUrl: ".product-link",
      thumbnail: ".thumbnail",
      date: "time",
    },
  });
  assert.equal(result.source, "generic");
  assert.equal(result.name, "Fixture Generic");
  assert.equal(result.products[0]?.name, "Eclipse");
});
