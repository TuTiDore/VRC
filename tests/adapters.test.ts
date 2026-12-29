import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test, type TestContext } from "node:test";
import type { CreatorConfig, ScrapeContext } from "../scripts/scrape/types.js";
import { scrapeGeneric } from "../scripts/scrape/adapters/generic.js";
import { scrapeGumroad } from "../scripts/scrape/adapters/gumroad.js";
import { scrapeJinxxy } from "../scripts/scrape/adapters/jinxxy.js";
import { scrapePayhip } from "../scripts/scrape/adapters/payhip.js";

async function fixture(name: string): Promise<string> {
  return readFile(new URL(`./fixtures/${name}.html`, import.meta.url), "utf8");
}

function context(config: CreatorConfig, html: string): ScrapeContext {
  return { config, profileHtml: html, productsHtml: html, limit: 4 };
}

function mockImageDates(testContext: TestContext): void {
  testContext.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(null, {
        status: 200,
        headers: { "last-modified": "Wed, 05 Mar 2025 14:30:00 GMT" },
      }),
  );
}

test("Jinxxy fixture extracts creator, products, thumbnails, and publish dates", async () => {
  const html = await fixture("jinxxy");
  const result = await scrapeJinxxy(
    context({ url: "https://jinxxy.com/fixture-jinxxy" }, html),
  );

  assert.equal(result.name, "Fixture Jinxxy");
  assert.equal(result.profileImage, "https://cdn.example/avatar.png");
  assert.deepEqual(
    result.products.map(({ name, url, thumbnail, publishedAt }) => ({
      name,
      url,
      thumbnail,
      publishedAt,
    })),
    [
      {
        name: "Nova",
        url: "https://jinxxy.com/fixture-jinxxy/nova",
        thumbnail: "https://cdn.example/nova.png",
        publishedAt: "2025-02-03T12:00:00.000Z",
      },
      {
        name: "Comet",
        url: "https://jinxxy.com/fixture-jinxxy/comet",
        thumbnail: "https://cdn.example/comet.jpg",
        publishedAt: "2025-01-02T08:30:00.000Z",
      },
    ],
  );
});

test("Jinxxy preserves external storefront links", async () => {
  const html = await fixture("jinxxy-external");
  const result = await scrapeJinxxy(context({ url: "https://jinxxy.com/external/products" }, html));
  assert.equal(result.products[0]?.url, "https://store.example/b/star");
});

test("Gumroad fixture extracts creator, products, thumbnails, and image dates", async (t) => {
  mockImageDates(t);
  const html = await fixture("gumroad");
  const result = await scrapeGumroad(context({ url: "https://fixture.gumroad.com/" }, html));

  assert.equal(result.name, "Fixture Gumroad");
  assert.equal(result.profileImage, "https://cdn.example/gumroad-avatar.png");
  assert.deepEqual(
    result.products.map(({ name, url, thumbnail, thumbnailModifiedAt }) => ({
      name,
      url,
      thumbnail,
      thumbnailModifiedAt,
    })),
    [
      {
        name: "Orbit",
        url: "https://fixture.gumroad.com/l/orbit",
        thumbnail: "https://fixture.gumroad.com/images/orbit.png",
        thumbnailModifiedAt: "2025-03-05T14:30:00.000Z",
      },
      {
        name: "Solar",
        url: "https://fixture.gumroad.com/l/solar",
        thumbnail: "https://cdn.example/solar.jpg",
        thumbnailModifiedAt: "2025-03-05T14:30:00.000Z",
      },
    ],
  );
});

test("Payhip fixture extracts creator, products, thumbnails, and image dates", async (t) => {
  mockImageDates(t);
  const html = await fixture("payhip");
  const result = await scrapePayhip(context({ url: "https://fixture.payhip.test/" }, html));

  assert.equal(result.name, "Fixture Payhip");
  assert.equal(result.profileImage, "https://cdn.example/payhip-avatar.png");
  assert.deepEqual(
    result.products.map(({ name, url, thumbnail, thumbnailModifiedAt }) => ({
      name,
      url,
      thumbnail,
      thumbnailModifiedAt,
    })),
    [
      {
        name: "Moon",
        url: "https://fixture.payhip.test/b/moon",
        thumbnail: "https://fixture.payhip.test/images/moon.png",
        thumbnailModifiedAt: "2025-03-05T14:30:00.000Z",
      },
      {
        name: "Star",
        url: "https://fixture.payhip.test/b/star",
        thumbnail: "https://cdn.example/star.jpg",
        thumbnailModifiedAt: "2025-03-05T14:30:00.000Z",
      },
    ],
  );
});

test("generic fixture extracts creator, products, thumbnails, and publish dates", async () => {
  const html = await fixture("generic");
  const result = await scrapeGeneric(
    context(
      {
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
      },
      html,
    ),
  );

  assert.equal(result.name, "Fixture Generic");
  assert.equal(result.profileImage, "https://fixture.example/images/avatar.png");
  assert.deepEqual(
    result.products.map(({ name, url, thumbnail, publishedAt }) => ({
      name,
      url,
      thumbnail,
      publishedAt,
    })),
    [
      {
        name: "Eclipse",
        url: "https://fixture.example/products/eclipse",
        thumbnail: "https://fixture.example/images/eclipse.jpg",
        publishedAt: "2025-03-04T10:15:00.000Z",
      },
      {
        name: "Aurora",
        url: "https://fixture.example/products/aurora",
        thumbnail: "https://cdn.example/aurora.png",
        publishedAt: "2025-02-01T09:00:00.000Z",
      },
    ],
  );
});
