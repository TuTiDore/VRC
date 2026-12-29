import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/",
  vite: {
    plugins: [tailwindcss()],
    // Lets `pnpm dev:live` use live data, which the Worker's CORS policy denies to localhost.
    server: {
      proxy: Object.fromEntries(["/dashboard.json", "/images/"].map((path) =>
        [path, { target: "https://vrc-dashboard.tutidore.workers.dev", changeOrigin: true }])),
    },
  },
});
