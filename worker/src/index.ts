import puppeteer from "@cloudflare/puppeteer";
import { creators } from "./config.js";
import { extractCreator } from "./extract.js";
import { refreshDashboard } from "./refresh.js";
import { KvDashboardStore } from "./store.js";
import { preparePreviews } from "./previews.js";

const CACHE_TTL_SECONDS = 300;

function isAllowedOrigin(origin: string, projectHostname: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" &&
      (url.hostname === projectHostname || url.hostname.endsWith(`.${projectHostname}`));
  } catch {
    return false;
  }
}

function withCors(response: Response, origin: string | null, env: CloudflareEnv): Response {
  const headers = new Headers(response.headers);
  headers.set("Vary", "Origin");
  if (origin && isAllowedOrigin(origin, env.PAGES_PROJECT_HOSTNAME)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function dashboardResponse(request: Request, env: CloudflareEnv): Promise<Response> {
  const cache = (caches as CacheStorage & { readonly default: Cache }).default;
  const cacheKey = new Request(new URL("/dashboard.json", request.url), { method: "GET" });
  let response = await cache.match(cacheKey);

  if (!response) {
    const dashboard = await new KvDashboardStore(env.DASHBOARD).read();
    if (!dashboard) {
      return Response.json(
        { error: "Dashboard data has not been published" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const etag = `"${dashboard.generatedAt}"`;
    response = Response.json(dashboard, {
      headers: {
        "Cache-Control": `public, max-age=60, s-maxage=${CACHE_TTL_SECONDS}, stale-if-error=86400`,
        ETag: etag,
        "Content-Type": "application/json; charset=utf-8",
      },
    });
    await cache.put(cacheKey, response.clone());
  }

  if (request.headers.get("If-None-Match") === response.headers.get("ETag")) {
    return new Response(null, { status: 304, headers: response.headers });
  }
  return response;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const preview = /^\/images\/[a-f0-9]{64}\.webp$/.test(url.pathname);
    if (!preview && url.pathname !== "/dashboard.json") return Response.json({ error: "Not found" }, { status: 404 });
    if (request.method !== "GET") {
      return Response.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "GET" } });
    }
    try {
      if (preview) {
        const bytes = await env.DASHBOARD.get(url.pathname.slice(1), { type: "arrayBuffer", cacheTtl: 86400 });
        if (!bytes) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
        return new Response(bytes, {
          headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=604800, immutable" },
        });
      }
      return withCors(await dashboardResponse(request, env), request.headers.get("Origin"), env);
    } catch (error) {
      console.error(JSON.stringify({ event: "dashboard_read_failed", message: error instanceof Error ? error.message : String(error) }));
      return withCors(Response.json({ error: "Dashboard data is unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }), request.headers.get("Origin"), env);
    }
  },

  async scheduled(_controller, env): Promise<void> {
    const startedAt = Date.now();
    const store = new KvDashboardStore(env.DASHBOARD);
    try {
      const previous = await store.read();
      const result = await refreshDashboard(
        creators,
        previous,
        {
          read: () => store.read(),
          async publish(data) {
            await preparePreviews(data, env, previous);
            await store.publish(data);
          },
        },
        () => puppeteer.launch(env.BROWSER),
        { extract: extractCreator },
      );
      console.log(JSON.stringify({
        event: "dashboard_refresh",
        status: "published",
        refreshed: result.refreshed,
        stale: result.stale,
        failed: result.failed,
        refreshElapsedMs: result.elapsedMs,
        handlerElapsedMs: Date.now() - startedAt,
        closeReason: "normal",
      }));
    } catch (error) {
      console.error(JSON.stringify({ event: "dashboard_refresh", status: "failed", message: error instanceof Error ? error.message : String(error), browserElapsedMs: Date.now() - startedAt, closeReason: "error" }));
      throw error;
    }
  },
} satisfies ExportedHandler<CloudflareEnv>;

export { dashboardResponse, isAllowedOrigin };
