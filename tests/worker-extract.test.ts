import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import type { CreatorConfig } from "../worker/src/config.js";
import { extractInPage } from "../worker/src/extract.js";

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
