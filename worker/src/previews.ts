import type { DashboardData } from "../../src/lib/dashboard.js";

const sources = new Set(["jinxxy-c.jinxxy-cdn.com", "pe56d.s3.amazonaws.com", "public-files.gumroad.com"]);
const week = 7 * 86400;

export async function preparePreviews(data: DashboardData, env: CloudflareEnv, previous: DashboardData | null, fetcher = fetch): Promise<void> {
  // Renew weekly even when a storefront replaces an image at the same URL.
  const version = Math.floor(Date.parse(data.generatedAt) / (week * 1000));
  // Published IDs already have a KV entry valid for at least the entire week.
  const published = new Set(previous?.creators.flatMap(creator => [
    creator.profilePreview, ...creator.products.map(product => product.preview),
  ]));
  const jobs: (() => Promise<void>)[] = [];
  let failures = 0;

  function queue(src: string, size: number, assign: (id: string) => void) {
    const url = new URL(src);
    if (url.protocol !== "https:" || url.port || !sources.has(url.hostname)) return;
    jobs.push(async () => {
      try {
        const input = new TextEncoder().encode(`${version}:${size}:${src}`);
        const digest = await crypto.subtle.digest("SHA-256", input);
        const id = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
        const key = `images/${id}.webp`;
        if (!published.has(id)) {
          const original = await fetcher(src, { redirect: "manual", signal: AbortSignal.timeout(15000) });
          if (!original.ok || !original.body) throw new Error("Image unavailable");
          const result = await env.IMAGES.input(original.body)
            .transform({ width: size, height: size, fit: "cover" })
            .output({ format: "image/webp", quality: 80, anim: false });
          const response = result.response();
          if (!response.ok || !response.body) throw new Error("Conversion failed");
          await env.DASHBOARD.put(key, await response.arrayBuffer(), { expirationTtl: 2 * week });
        }
        assign(id);
      } catch {
        // A missing preview must never prevent publication of the original.
        failures++;
      }
    });
  }

  for (const creator of data.creators) {
    if (creator.profileImage) queue(creator.profileImage, 128, id => { creator.profilePreview = id; });
    for (const product of creator.products) {
      queue(product.thumbnail, 400, id => { product.preview = id; });
    }
  }
  const pending = jobs.values();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const job of pending) await job();
  }));
  if (failures) console.warn(JSON.stringify({ event: "preview_failures", failures, total: jobs.length }));
}
