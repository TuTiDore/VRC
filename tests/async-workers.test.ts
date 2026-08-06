import assert from "node:assert/strict";
import { test } from "node:test";
import { AsyncWorkerPool, DomainWorkerPool } from "../scripts/async-workers.js";

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

test("AsyncWorkerPool bounds concurrent work", async () => {
  const pool = new AsyncWorkerPool(2);
  let active = 0;
  let maximumActive = 0;

  const results = await Promise.all(
    [1, 2, 3, 4, 5].map((value) =>
      pool.run(async () => {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        await wait(10);
        active -= 1;
        return value * 2;
      }),
    ),
  );

  assert.equal(maximumActive, 2);
  assert.deepEqual(results, [2, 4, 6, 8, 10]);
});

test("DomainWorkerPool spaces the same domain without blocking other domains", async () => {
  const domainDelay = 40;
  const pool = new DomainWorkerPool(2, domainDelay);
  const starts: Record<string, number> = {};
  const startedAt = Date.now();

  await Promise.all([
    pool.run("https://same.example/one", async () => {
      starts.first = Date.now();
    }),
    pool.run("https://same.example/two", async () => {
      starts.second = Date.now();
    }),
    pool.run("https://other.example/one", async () => {
      starts.other = Date.now();
    }),
  ]);

  assert.ok(starts.second - starts.first >= domainDelay - 5);
  assert.ok(starts.other - startedAt < domainDelay);
});
