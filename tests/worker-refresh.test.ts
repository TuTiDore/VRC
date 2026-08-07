import assert from "node:assert/strict";
import { test } from "node:test";
import type { Creator, DashboardData } from "../src/lib/dashboard.js";
import type { CreatorConfig } from "../worker/src/config.js";
import { refreshDashboard } from "../worker/src/refresh.js";
import { MemoryDashboardStore } from "../worker/src/store.js";

function creator(url: string, name = "Creator"): Creator {
  return {
    name,
    url,
    source: "payhip",
    fetchedAt: "2026-08-07T00:00:00.000Z",
    products: [{ name: "Avatar", url: `${url}product`, thumbnail: "https://images.example/avatar.png", firstSeenAt: "2026-08-01T00:00:00.000Z" }],
  };
}

function browser() {
  let closes = 0;
  const page = { setDefaultTimeout(_milliseconds: number) {}, async close() {} };
  const instance = { async newPage() { return page; }, async close() { closes += 1; } };
  return { launch: async () => instance, get closes() { return closes; } };
}

const configs: CreatorConfig[] = [{ url: "https://one.example/" }, { url: "https://two.example/" }];
const previous: DashboardData = {
  generatedAt: "2026-08-06T00:00:00.000Z",
  creators: [creator(configs[0].url, "One old"), creator(configs[1].url, "Two old")],
};

test("partial refresh failures preserve cached creators and publish once", async () => {
  const store = new MemoryDashboardStore(previous);
  const fakeBrowser = browser();
  const result = await refreshDashboard(configs, previous, store, fakeBrowser.launch, {
    now: () => Date.parse("2026-08-07T00:00:00.000Z"),
    extract: async (_page, config) => {
      if (config.url === configs[1].url) throw new Error("challenge");
      return creator(config.url, "One fresh");
    },
  });
  assert.equal(result.refreshed, 1);
  assert.equal(result.stale, 1);
  assert.equal(store.writes, 1);
  assert.equal(store.value?.creators[1]?.stale, true);
  assert.equal(fakeBrowser.closes, 1);
});

test("an uncached creator failure prevents publication", async () => {
  const store = new MemoryDashboardStore(null);
  const fakeBrowser = browser();
  await assert.rejects(
    refreshDashboard(configs, null, store, fakeBrowser.launch, {
      extract: async (_page, config) => {
        if (config.url === configs[1].url) throw new Error("challenge");
        return creator(config.url);
      },
    }),
    /uncached failures/,
  );
  assert.equal(store.writes, 0);
  assert.equal(fakeBrowser.closes, 1);
});

test("the browser deadline retains cached creators without opening more storefronts", async () => {
  const store = new MemoryDashboardStore(previous);
  const fakeBrowser = browser();
  let clock = 0;
  let extracts = 0;
  const result = await refreshDashboard(configs, previous, store, fakeBrowser.launch, {
    budgetMs: 10,
    now: () => clock,
    extract: async (_page, config) => {
      extracts += 1;
      clock = 10;
      return creator(config.url);
    },
  });
  assert.equal(extracts, 1);
  assert.equal(result.stale, 1);
  assert.equal(store.writes, 1);
});
