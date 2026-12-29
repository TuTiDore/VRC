import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { loadDashboard } from "../src/lib/dashboard-client.js";
import type { DashboardData } from "../src/lib/dashboard.js";
import { mergeCreator } from "../worker/src/refresh.js";

const fixture: DashboardData = {
  generatedAt: "2026-08-07T00:00:00.000Z",
  creators: [{
    name: "Fixture Creator",
    url: "https://example.com/creator",
    profileImage: "https://example.com/avatar.png",
    source: "payhip",
    fetchedAt: "2026-08-07T00:00:00.000Z",
    stale: true,
    products: [{ name: "Fixture Avatar", url: "https://example.com/product", thumbnail: "https://example.com/product.png", firstSeenAt: "2026-08-07T00:00:00.000Z" }],
  }],
};

function shell(): Document {
  return parseHTML('<div id="dashboard-status"></div><div id="dashboard"></div>').document;
}

test("dashboard client renders loading, success, and stale creator states", async () => {
  const document = shell();
  let sawLoading = false;
  const fetcher: typeof fetch = async () => {
    sawLoading = document.querySelector("#dashboard-status")?.getAttribute("data-state") === "loading";
    return Response.json(fixture);
  };
  await loadDashboard(document, "https://worker.example/dashboard.json", fetcher);
  assert.equal(sawLoading, true);
  assert.equal(document.querySelector("#dashboard-status")?.getAttribute("data-state"), "loaded");
  assert.match(document.querySelector("#dashboard")?.textContent ?? "", /Fixture Creator/);
  assert.match(document.querySelector("#dashboard")?.textContent ?? "", /Cached/);
});

test("latest cards request prepared previews first and fall back once to originals", async () => {
  const document = shell();
  const data = structuredClone(fixture);
  const creator = data.creators[0];
  const id = "a".repeat(64);
  Object.assign(creator, { profilePreview: id });
  Object.assign(creator.products[0], { preview: id, publishedAt: fixture.generatedAt });
  await loadDashboard(document, "https://worker.example/dashboard.json", async () => Response.json(data));
  const images = [...document.querySelectorAll("img")];
  assert.equal(images.length, 4);
  for (const image of images) assert.equal(image.src, `https://worker.example/images/${id}.webp`);
  assert.equal(images[0].loading, "eager");
  assert.equal(images[3].loading, "lazy");
  images[0].dispatchEvent(new document.defaultView!.Event("error"));
  assert.equal(images[0].src, creator.products[0].thumbnail);
});

test("initial undated avatars stay in the catalog while later discoveries rank in Latest", async () => {
  const document = shell();
  const data = structuredClone(fixture);
  const creator = data.creators[0];
  const original = creator.products[0];
  creator.products.push(
    { ...original, url: `${original.url}/2`, name: "Another undated avatar" },
    { ...original, url: `${original.url}/3`, name: "Known release", publishedAt: "2026-07-01" },
    { ...original, url: `${original.url}/4`, name: "New discovery", firstSeenAt: "2026-08-08" },
  );
  const render = () => loadDashboard(document, "https://worker.example/dashboard.json", async () => Response.json(data));
  await render();
  assert.deepEqual([...document.querySelectorAll("section:first-child h3")].map(node => node.textContent),
    ["New discovery", "Known release"]);
  assert.equal(document.querySelectorAll("article h3").length, 4);
  assert.equal(document.querySelectorAll("article time").length, 2);

  // The original batch can rotate out of the storefront's listing limit.
  data.creators = [mergeCreator({ ...creator, products: creator.products.slice(-1) }, creator, "2026-08-09")];
  await render();
  assert.match(document.querySelector("#dashboard")!.textContent!, /Latest releases/);
});

test("dashboard client renders an empty dashboard", async () => {
  const document = shell();
  await loadDashboard(document, "https://worker.example/dashboard.json", async () => Response.json({ ...fixture, creators: [] }));
  assert.match(document.querySelector("#dashboard")?.textContent ?? "", /No creators/);
});

test("dashboard client exposes API failures without replacing the shell", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const document = shell();
  await loadDashboard(document, "https://worker.example/dashboard.json", async () => new Response(null, { status: 503 }));
  assert.equal(document.querySelector("#dashboard-status")?.getAttribute("data-state"), "error");
  assert.match(document.querySelector("#dashboard-status")?.textContent ?? "", /temporarily unavailable/);
});
