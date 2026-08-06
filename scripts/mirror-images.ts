import { createHash } from "node:crypto";
import { access, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { AsyncWorkerPool, DomainWorkerPool } from "./async-workers.js";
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
const imageWorkers = new AsyncWorkerPool(16);
const imageProcessingWorkers = new AsyncWorkerPool(16);
const imageDownloadWorkers = new DomainWorkerPool(16, 500);
const imageRequests = new Map<string, Promise<OptimizedImage>>();
let activeImages = 0;
let completedImages = 0;
let totalImages = 0;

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
      const response = await imageDownloadWorkers.run(url, () =>
        fetch(url, {
          headers: imageHeaders,
          redirect: "follow",
          signal: AbortSignal.timeout(30_000),
        }),
      );
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        const retryDelay = attempt * 500;
        console.warn(
          `Image download from ${new URL(url).hostname} failed (attempt ${attempt}/3); retrying in ${retryDelay}ms: ${errorMessage(error)}`,
        );
        await new Promise((resolvePromise) => setTimeout(resolvePromise, retryDelay));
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
      imageProcessingWorkers.run(() =>
        writeOptimizedImage(input, absoluteImagePath(optimized.avif), "avif", width),
      ),
      imageProcessingWorkers.run(() =>
        writeOptimizedImage(input, absoluteImagePath(optimized.webp), "webp", width),
      ),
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
  label: string,
): Promise<OptimizedImage> {
  const key = `${width}:${url}`;
  const existingRequest = imageRequests.get(key);
  if (existingRequest) return existingRequest;

  const request = imageWorkers.run(async () => {
    const host = new URL(url).hostname;
    let result = "finished";
    activeImages += 1;
    console.log(
      `[images ${completedImages}/${totalImages} | active ${activeImages} | queued ${totalImages - activeImages - completedImages}] optimizing ${label} from ${host}`,
    );

    try {
      return await createOptimizedImage(url, width, previous);
    } catch (error) {
      result = `failed: ${errorMessage(error)}`;
      throw error;
    } finally {
      activeImages -= 1;
      completedImages += 1;
      console.log(
        `[images ${completedImages}/${totalImages} | active ${activeImages} | queued ${totalImages - activeImages - completedImages}] ${result} ${label}`,
      );
    }
  });
  imageRequests.set(key, request);
  return request;
}

async function mirrorProduct(product: Product, label: string): Promise<Product> {
  try {
    return {
      ...product,
      optimizedThumbnail: await mirrorImage(
        product.thumbnail,
        productImageWidth,
        product.optimizedThumbnail,
        label,
      ),
    };
  } catch (error) {
    throw new Error(`${label}: ${errorMessage(error)}`);
  }
}

async function mirrorCreator(creator: Creator): Promise<Creator> {
  const profileImage = creator.profileImage
    ? mirrorImage(
        creator.profileImage,
        profileImageWidth,
        creator.optimizedProfileImage,
        `${creator.name} profile image`,
      ).catch((error: unknown) => {
        console.warn(`${creator.name} profile image was skipped: ${errorMessage(error)}`);
        return creator.optimizedProfileImage;
      })
    : Promise.resolve(creator.optimizedProfileImage);

  const [optimizedProfileImage, products] = await Promise.all([
    profileImage,
    Promise.all(
      creator.products.map((product) =>
        mirrorProduct(product, `${creator.name} / ${product.name}`),
      ),
    ),
  ]);

  return {
    ...creator,
    optimizedProfileImage,
    products,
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
  imageRequests.clear();
  activeImages = 0;
  completedImages = 0;
  totalImages = new Set(
    dashboard.creators.flatMap((creator) => [
      ...(creator.profileImage ? [`${profileImageWidth}:${creator.profileImage}`] : []),
      ...creator.products.map((product) => `${productImageWidth}:${product.thumbnail}`),
    ]),
  ).size;
  console.log(
    `Processing ${totalImages} unique images with up to 16 download and conversion workers (500ms between same-host downloads)...`,
  );

  const creators = await Promise.all(
    dashboard.creators.map(async (creator) => {
      const mirrored = await mirrorCreator(creator);
      return mirrored;
    }),
  );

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

  console.log(
    `Image processing complete: handled ${completedImages}/${totalImages} jobs; output is in .generated/images.`,
  );
}
