import assert from "node:assert/strict";
import { test } from "node:test";
import type { DashboardData } from "../src/lib/dashboard.js";
import worker from "../worker/src/index.js";
import { preparePreviews } from "../worker/src/previews.js";

const fixture: DashboardData = {
  generatedAt: "2026-08-07T00:00:00.000Z",
  creators: [{
    name: "Fixture Creator",
    url: "https://example.com/creator",
    source: "payhip",
    fetchedAt: "2026-08-07T00:00:00.000Z",
    products: [{
      name: "Fixture Avatar",
      url: "https://example.com/product",
      thumbnail: "https://example.com/product.png",
    }],
  }],
};

class MemoryCache {
  private readonly responses = new Map<string, Response>();

  async match(request: Request): Promise<Response | undefined> {
    return this.responses.get(request.url)?.clone();
  }

  async put(request: Request, response: Response): Promise<void> {
    this.responses.set(request.url, response.clone());
  }
}

function harness(value: DashboardData | null = fixture) {
  let reads = 0;
  let writes = 0;
  const cache = new MemoryCache();
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: { default: cache },
  });
  const env = {
    PAGES_PROJECT_HOSTNAME: "vrc-9fq.pages.dev",
    DASHBOARD: {
      async get() {
        reads += 1;
        return value;
      },
      async put() {
        writes += 1;
      },
    },
  };
  const fetch = (request: Request) => worker.fetch(request, env as never);
  return { fetch, get reads() { return reads; }, get writes() { return writes; } };
}

test("dashboard endpoint returns validated data and serves repeated requests without another KV read", async () => {
  const app = harness();
  const first = await app.fetch(new Request("https://worker.example/dashboard.json"));
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), fixture);
  assert.equal(first.headers.get("Cache-Control"), "public, max-age=60, s-maxage=300, stale-if-error=86400");
  assert.equal(first.headers.get("ETag"), `"${fixture.generatedAt}"`);

  const second = await app.fetch(new Request("https://worker.example/dashboard.json"));
  assert.equal(second.status, 200);
  assert.equal(app.reads, 1);
});

test("refresh stores static WebPs, reuses them, and serves only prepared keys", async () => {
  const data = structuredClone(fixture);
  const creator = data.creators[0];
  creator.profileImage = "https://public-files.gumroad.com/avatar";
  creator.products[0].thumbnail = "https://pe56d.s3.amazonaws.com/card.gif";
  const files = new Map<string, ArrayBuffer>();
  const widths: number[] = [];
  const env = {
    DASHBOARD: {
      put(key: string, bytes: ArrayBuffer) { files.set(key, bytes); },
      get(key: string) { return files.get(key); },
    },
    IMAGES: {
      input: () => ({
        transform: ({ width }: { width: number }) => {
          widths.push(width);
          return {
            output: (options: unknown) => {
              assert.deepEqual(options, { format: "image/webp", quality: 80, anim: false });
              return { response: () => new Response("preview") };
            },
          };
        },
      }),
    },
  } as never;
  const fetcher = async (_url: unknown, init?: { redirect?: string }) => {
    // Workers only accepts "manual" and "follow"; don't follow untrusted redirects.
    assert.equal(init?.redirect, "manual");
    return new Response("original");
  };
  await preparePreviews(data, env, null, fetcher);
  assert.equal(files.size, 2);
  const next = structuredClone(fixture);
  next.creators[0].profileImage = creator.profileImage;
  next.creators[0].products[0].thumbnail = creator.products[0].thumbnail;
  await preparePreviews(next, env, data, fetcher);
  assert.deepEqual(next, data);
  assert.deepEqual(widths.sort(), [128, 400]);
  const get = (id: string) => worker.fetch(new Request(`https://worker.example/images/${id}.webp`), env);
  const response = await get(creator.products[0].preview!);
  assert.equal(response.headers.get("Content-Type"), "image/webp");
  assert.equal(await response.text(), "preview");
  assert.equal((await get("0".repeat(64))).status, 404);
  assert.equal((await get("current")).status, 404);
});

test("failed previews leave originals available and unknown hosts are skipped", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  const data = structuredClone(fixture);
  data.creators[0].profileImage = "https://public-files.gumroad.com/avatar";
  const original = structuredClone(data);
  const fetcher = t.mock.fn(async () => new Response(null, { status: 404 }));
  await preparePreviews(data, {} as never, null, fetcher);
  assert.equal(fetcher.mock.callCount(), 1);
  assert.deepEqual(data, original);
});

test("dashboard endpoint honors conditional requests", async () => {
  const app = harness();
  const first = await app.fetch(new Request("https://worker.example/dashboard.json"));
  const response = await app.fetch(new Request("https://worker.example/dashboard.json", {
    headers: { "If-None-Match": first.headers.get("ETag") ?? "" },
  }));
  assert.equal(response.status, 304);
  assert.equal(await response.text(), "");
  assert.equal(app.reads, 1);
});

test("dashboard endpoint allows only production and preview Pages origins", async () => {
  const app = harness();
  for (const origin of ["https://vrc-9fq.pages.dev", "https://preview.vrc-9fq.pages.dev"]) {
    const response = await app.fetch(new Request("https://worker.example/dashboard.json", { headers: { Origin: origin } }));
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  }
  const denied = await app.fetch(new Request("https://worker.example/dashboard.json", {
    headers: { Origin: "https://evil.example" },
  }));
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
});

test("dashboard endpoint returns 503 when no dashboard has been published", async () => {
  const app = harness(null);
  const response = await app.fetch(new Request("https://worker.example/dashboard.json"));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Dashboard data has not been published" });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("HTTP routes reject mutations and cannot write KV", async () => {
  const app = harness();
  const mutation = await app.fetch(new Request("https://worker.example/dashboard.json", { method: "POST" }));
  assert.equal(mutation.status, 405);
  assert.equal(mutation.headers.get("Allow"), "GET");
  assert.equal(app.reads, 0);
  assert.equal(app.writes, 0);

  const missing = await app.fetch(new Request("https://worker.example/refresh", { method: "POST" }));
  assert.equal(missing.status, 404);
  assert.equal(app.writes, 0);
});
