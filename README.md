# VRC creator dashboard

A static Astro dashboard backed by a scheduled Cloudflare Worker. The Worker uses Browser Rendering to refresh storefront data once per day, stores one last-known-good document in KV, and serves it from `GET /dashboard.json`.

## Local development

```sh
pnpm install
cp .env.example .env
pnpm test
pnpm dev
```

Run the Worker separately with `pnpm worker:dev`. Wrangler exposes scheduled-handler testing at `http://localhost:8787/__scheduled`.

A clean Astro build does not need `.generated/` or mirrored images:

```sh
pnpm check
pnpm build
```

The old `pnpm scrape`, `pnpm data:check`, and `pnpm images:sync` commands remain available only for producing/verifying an emergency bootstrap snapshot.

## Cloudflare setup

1. Create the free KV namespace with `pnpm worker:kv:create`, then replace the placeholder namespace ID in `worker/wrangler.jsonc` with the returned ID.
2. The Pages project is named `tutidore-vrc`; its original assigned hostname remains `vrc-9fq.pages.dev`.
3. Run `pnpm worker:types`, `pnpm check`, then `pnpm worker:deploy`.
4. Prepare bootstrap data with `pnpm worker:seed:prepare [snapshot-path]`, then upload it with:
   ```sh
   pnpm exec wrangler kv bulk put --remote --namespace-id <KV_NAMESPACE_ID> worker/dashboard-seed.json
   ```
5. Test one refresh locally with `pnpm worker:dev` and `/__scheduled`, or use Cloudflare's scheduled-handler tooling after deployment. There is intentionally no public refresh route.
6. Connect the repository to Cloudflare Pages with production branch `main`, build command `pnpm install --frozen-lockfile && pnpm test && pnpm exec astro check && pnpm build`, and output directory `dist`.
7. The production dashboard URL is `https://vrc-dashboard.tutidore.workers.dev/dashboard.json`. It is the production build fallback; `PUBLIC_DASHBOARD_URL` can override it in Pages production or preview environments.
8. Connect Workers Builds to `main` for the Worker, with the root build command `pnpm install --frozen-lockfile && pnpm check` and deploy command `pnpm worker:deploy`.

The Worker uses only Browser Rendering, Workers KV, Cron Triggers, and the Worker itself. It does not expose a scrape endpoint or use R2, Images, Queues, Durable Objects, or other metered products.

## Cutover

Compare the seeded and refreshed data for all configured creators, observe one successful automatic cron refresh, and verify the Pages production and preview deployments. Cloudflare Pages and the scheduled Worker replace the former GitHub Pages workflow.
