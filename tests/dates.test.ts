import assert from "node:assert/strict";
import { test } from "node:test";
import { productDate } from "../scripts/scrape/dates.js";
import { mergeCreatorData } from "../scripts/scrape/merge.js";
import type { Creator, Product } from "../scripts/scrape/types.js";

const baseProduct: Product = {
  name: "Fixture product",
  url: "https://fixture.example/products/one",
  thumbnail: "https://cdn.example/one.png",
};

function creator(products: Product[], fetchedAt = "2025-01-01T00:00:00.000Z"): Creator {
  return {
    name: "Fixture creator",
    url: "https://fixture.example/",
    source: "generic",
    products,
    fetchedAt,
  };
}

test("product dates prefer store dates before first seen", () => {
  assert.deepEqual(
    productDate({
      ...baseProduct,
      publishedAt: "2025-01-01T00:00:00.000Z",
      firstSeenAt: "2025-02-01T00:00:00.000Z",
      thumbnailModifiedAt: "2025-03-01T00:00:00.000Z",
    }),
    { value: "2025-01-01T00:00:00.000Z", source: "published" },
  );
  assert.deepEqual(
    productDate({
      ...baseProduct,
      firstSeenAt: "2025-02-01T00:00:00.000Z",
      thumbnailModifiedAt: "2025-03-01T00:00:00.000Z",
    }),
    { value: "2025-03-01T00:00:00.000Z", source: "thumbnail-updated" },
  );
  assert.deepEqual(
    productDate({
      ...baseProduct,
      firstSeenAt: "2025-02-01T00:00:00.000Z",
    }),
    { value: "2025-02-01T00:00:00.000Z", source: "first-seen" },
  );
});

test("refreshes persist first-seen dates and stamp newly discovered products", () => {
  const cachedProduct: Product = {
    ...baseProduct,
    firstSeenAt: "2025-01-02T00:00:00.000Z",
    optimizedThumbnail: { avif: "images/old.avif", webp: "images/old.webp" },
  };
  const newProduct: Product = {
    name: "New product",
    url: "https://fixture.example/products/two",
    thumbnail: "https://cdn.example/two.png",
  };
  const runStartedAt = "2025-04-05T00:00:00.000Z";

  const merged = mergeCreatorData(
    creator([{ ...baseProduct }, newProduct], runStartedAt),
    creator([cachedProduct]),
    runStartedAt,
    "2025-01-02T00:00:00.000Z",
  );

  assert.equal(merged.products[0].firstSeenAt, "2025-01-02T00:00:00.000Z");
  assert.deepEqual(merged.products[0].optimizedThumbnail, cachedProduct.optimizedThumbnail);
  assert.equal(merged.products[1].firstSeenAt, runStartedAt);
});

test("legacy cached dates migrate without losing their meaning", () => {
  const legacyProduct = {
    ...baseProduct,
    date: "2024-12-03T00:00:00.000Z",
    dateSource: "thumbnail-updated" as const,
  };
  const cached = creator([legacyProduct as Product], "2025-01-04T00:00:00.000Z");
  const merged = mergeCreatorData(
    { ...cached, products: [legacyProduct as Product] },
    cached,
    "2025-05-01T00:00:00.000Z",
  );

  assert.equal(merged.products[0].firstSeenAt, "2025-01-04T00:00:00.000Z");
  assert.equal(merged.products[0].thumbnailModifiedAt, "2024-12-03T00:00:00.000Z");
  assert.equal("date" in merged.products[0], false);
});
