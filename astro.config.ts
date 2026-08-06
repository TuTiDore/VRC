import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

const [owner = "TuTiDore", repository = "VRC"] = (
  process.env.GITHUB_REPOSITORY ?? "TuTiDore/VRC"
).split("/");
const isUserSite = repository.toLowerCase() === `${owner.toLowerCase()}.github.io`;
const isGitHubActions = process.env.GITHUB_ACTIONS === "true";

export default defineConfig({
  site: `https://${owner}.github.io`,
  base: isGitHubActions && !isUserSite ? `/${repository}` : "/",
  vite: {
    plugins: [tailwindcss()],
  },
});
