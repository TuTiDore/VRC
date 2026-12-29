import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { loadDashboard } from "../src/lib/dashboard-client.js";
import type { DashboardData } from "../src/lib/dashboard.js";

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
  Object.assign(creator.products[0], { preview: id });
  await loadDashboard(document, "https://worker.example/dashboard.json", async () => Response.json(data));
  const images = [...document.querySelectorAll("img")];
  assert.equal(images.length, 4);
  for (const image of images) assert.equal(image.src, `https://worker.example/images/${id}.webp`);
  assert.equal(images[0].loading, "eager");
  assert.equal(images[3].loading, "lazy");
  images[0].dispatchEvent(new document.defaultView!.Event("error"));
  assert.equal(images[0].src, creator.products[0].thumbnail);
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
