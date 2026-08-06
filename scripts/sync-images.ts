import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const source = resolve(".generated/images");
const destination = resolve("public/images");

await rm(destination, { force: true, recursive: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, {
  recursive: true,
  filter: (path) => path === source || path.endsWith(".avif") || path.endsWith(".webp"),
});
console.log("Copied optimized images into Astro's public directory");
