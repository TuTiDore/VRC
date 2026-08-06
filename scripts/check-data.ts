import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const dataPath = resolve(".generated/dashboard.json");

interface GeneratedImage {
  avif?: unknown;
  webp?: unknown;
}

interface GeneratedProduct {
  optimizedThumbnail?: GeneratedImage;
}

interface GeneratedCreator {
  products?: GeneratedProduct[];
}

async function checkImage(image: GeneratedImage | undefined): Promise<void> {
  if (typeof image?.avif !== "string" || typeof image.webp !== "string") {
    throw new Error("one or more products do not have optimized thumbnails");
  }
  await Promise.all([
    access(resolve(".generated", image.avif)),
    access(resolve(".generated", image.webp)),
  ]);
}

try {
  const data = JSON.parse(await readFile(dataPath, "utf8")) as {
    creators?: GeneratedCreator[];
  };
  if (!Array.isArray(data.creators) || data.creators.length === 0) {
    throw new Error("the creator list is empty");
  }

  const products = data.creators.flatMap((creator) => creator.products ?? []);
  if (products.length === 0) throw new Error("the product list is empty");
  await Promise.all(products.map((product) => checkImage(product.optimizedThumbnail)));
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(
    [
      "\nMissing or invalid generated storefront data.",
      `Expected: ${dataPath} and its optimized images`,
      `Reason: ${reason}`,
      "\nRun `pnpm scrape` once, then start the site again.\n",
    ].join("\n"),
  );
  process.exit(1);
}
