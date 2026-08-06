import { createHash } from "node:crypto";
import { access, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import type {
  Creator,
  DashboardData,
  OptimizedImage,
  Product,
} from "./scrape/types.js";
import { errorMessage } from "./scrape/utils.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dashboardPath = resolve(root, ".generated/dashboard.json");
const imageDirectory = resolve(root, ".generated/images");
const productImageWidth = 640;
const profileImageWidth = 192;
const concurrency = 4;
const imageRequests = new Map<string, Promise<OptimizedImage>>();

const imageHeaders = {
  Accept: "image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8",
  "User-Agent":
    "Mozilla/5.0 (compatible; VRC-Creator-Dashboard/1.0; +https://github.com/TuTiDore/VRC)",
};

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function absoluteImagePath(path: string): string {
  return resolve(root, ".generated", path);
}

async function optimizedImageExists(image: OptimizedImage | undefined): Promise<boolean> {
  return Boolean(
    image &&
      (await fileExists(absoluteImagePath(image.avif))) &&
      (await fileExists(absoluteImagePath(image.webp))),
  );
}

async function fetchImage(url: string): Promise<Buffer> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: imageHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, attempt * 500));
      }
    }
  }

  throw new Error(`Could not download ${url}: ${errorMessage(lastError)}`);
}

async function writeOptimizedImage(
  input: Buffer,
  outputPath: string,
  format: "avif" | "webp",
  width: number,
): Promise<void> {
  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  const pipeline = sharp(input, { animated: false })
    .rotate()
    .resize({ width, height: width, fit: "inside", withoutEnlargement: true });

  try {
    if (format === "avif") await pipeline.avif({ quality: 52, effort: 4 }).toFile(temporaryPath);
    else await pipeline.webp({ quality: 80, effort: 4 }).toFile(temporaryPath);

    await rename(temporaryPath, outputPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}

async function createOptimizedImage(
  url: string,
  width: number,
  previous: OptimizedImage | undefined,
): Promise<OptimizedImage> {
  const digest = createHash("sha256").update(`${width}:${url}`).digest("hex").slice(0, 24);
  const optimized = {
    avif: `images/${digest}.avif`,
    webp: `images/${digest}.webp`,
  };

  try {
    const input = await fetchImage(url);
    await mkdir(imageDirectory, { recursive: true });
    await Promise.all([
      writeOptimizedImage(input, absoluteImagePath(optimized.avif), "avif", width),
      writeOptimizedImage(input, absoluteImagePath(optimized.webp), "webp", width),
    ]);
    return optimized;
  } catch (error) {
    if (await optimizedImageExists(previous)) return previous as OptimizedImage;
    if (await optimizedImageExists(optimized)) return optimized;
    throw error;
  }
}

function mirrorImage(
  url: string,
  width: number,
  previous: OptimizedImage | undefined,
): Promise<OptimizedImage> {
  const key = `${width}:${url}`;
  const existingRequest = imageRequests.get(key);
  if (existingRequest) return existingRequest;

  const request = createOptimizedImage(url, width, previous);
  imageRequests.set(key, request);
  return request;
}

async function mapConcurrent<T, U>(items: T[], worker: (item: T) => Promise<U>): Promise<U[]> {
  const results = new Array<U>(items.length);
  let nextIndex = 0;

  async function run(): Promise<void> {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

async function mirrorProduct(product: Product): Promise<Product> {
  try {
    return {
      ...product,
      optimizedThumbnail: await mirrorImage(
        product.thumbnail,
        productImageWidth,
        product.optimizedThumbnail,
      ),
    };
  } catch (error) {
    throw new Error(`${product.name}: ${errorMessage(error)}`);
  }
}

async function mirrorCreator(creator: Creator): Promise<Creator> {
  let optimizedProfileImage = creator.optimizedProfileImage;
  if (creator.profileImage) {
    try {
      optimizedProfileImage = await mirrorImage(
        creator.profileImage,
        profileImageWidth,
        creator.optimizedProfileImage,
      );
    } catch (error) {
      console.warn(`${creator.name} profile image was skipped: ${errorMessage(error)}`);
    }
  }

  return {
    ...creator,
    optimizedProfileImage,
    products: await mapConcurrent(creator.products, mirrorProduct),
  };
}

export async function mirrorImages(): Promise<void> {
  await mkdir(imageDirectory, { recursive: true });
  const existingFiles = await readdir(imageDirectory);
  await Promise.all(
    existingFiles
      .filter((name) => name.endsWith(".tmp"))
      .map((name) => rm(resolve(imageDirectory, name), { force: true })),
  );

  const dashboard = JSON.parse(await readFile(dashboardPath, "utf8")) as DashboardData;
  const creators = await mapConcurrent(dashboard.creators, async (creator) => {
    const mirrored = await mirrorCreator(creator);
    console.log(`Mirrored ${mirrored.name} (${mirrored.products.length} thumbnails)`);
    return mirrored;
  });

  const temporaryPath = `${dashboardPath}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify({ ...dashboard, creators }, null, 2)}\n`);
  await rename(temporaryPath, dashboardPath);

  const referencedImages = new Set(
    creators.flatMap((creator) => [
      ...(creator.optimizedProfileImage
        ? [creator.optimizedProfileImage.avif, creator.optimizedProfileImage.webp]
        : []),
      ...creator.products.flatMap((product) =>
        product.optimizedThumbnail
          ? [product.optimizedThumbnail.avif, product.optimizedThumbnail.webp]
          : [],
      ),
    ]),
  );
  await Promise.all(
    (await readdir(imageDirectory))
      .filter(
        (name) =>
          (name.endsWith(".avif") || name.endsWith(".webp")) &&
          !referencedImages.has(`images/${name}`),
      )
      .map((name) => rm(resolve(imageDirectory, name), { force: true })),
  );

  console.log(`Optimized images into .generated/images`);
}
