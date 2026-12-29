import type { Creator, DashboardData, Product, ProductDateSource } from "./dashboard.js";
import { avatarName } from "./avatar-name.js";
import { productDate, trackingStart } from "./dashboard.js";

const sourceLabels = { generic: "Website", gumroad: "Gumroad", jinxxy: "Jinxxy", payhip: "Payhip" };
const dateLabels: Record<ProductDateSource, string> = {
  published: "Released",
  "first-seen": "First seen",
  "thumbnail-updated": "Image updated",
};
const dateFormatter = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function element<K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, classes?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  return node;
}

function externalLink(document: Document, href: string, classes: string): HTMLAnchorElement {
  const link = element(document, "a", classes);
  link.href = href;
  link.target = "_blank";
  link.rel = "noreferrer";
  return link;
}

function image(document: Document, src: string | undefined, alt: string, classes: string, size: number, preview?: string, eager = false): HTMLElement {
  if (!src) {
    const fallback = element(document, "span", `${classes} grid place-items-center text-lg font-semibold text-indigo-200`);
    fallback.textContent = alt.slice(0, 1).toUpperCase();
    return fallback;
  }
  const img = element(document, "img", classes);
  img.alt = alt;
  img.width = size;
  img.height = size;
  img.loading = eager ? "eager" : "lazy";
  img.referrerPolicy = "no-referrer";
  if (preview) img.addEventListener("error", () => { img.src = src; }, { once: true });
  img.src = preview ?? src;
  return img;
}

function productCard(document: Document, product: Product, origin: string, date: ReturnType<typeof productDate>, creator?: Creator): HTMLAnchorElement {
  const link = externalLink(document, product.url, "group block min-w-0");
  link.title = product.name;
  const media = element(document, "div", "aspect-square overflow-hidden rounded-lg bg-ink-800");
  media.append(image(document, product.thumbnail, product.name, "size-full object-cover transition group-hover:brightness-110", 640,
    product.preview && `${origin}/images/${product.preview}.webp`, !!creator));
  link.append(media);
  const heading = element(document, "h3", `mt-2 truncate font-medium text-zinc-100 group-hover:underline ${creator ? "text-base" : "text-sm"}`);
  heading.textContent = avatarName(product.name);
  link.append(heading);
  if (creator) {
    const byline = element(document, "p", "mt-1 flex items-center gap-2 text-sm text-zinc-300");
    byline.append(image(document, creator.profileImage, creator.name, "size-5 shrink-0 rounded-full bg-ink-800 object-cover", 192,
      creator.profilePreview && `${origin}/images/${creator.profilePreview}.webp`));
    const name = element(document, "span", "truncate");
    name.textContent = creator.name;
    byline.append(name);
    link.append(byline);
  }
  if (date) {
    const paragraph = element(document, "p", `truncate text-zinc-400 ${creator ? "mt-1 text-sm" : "text-xs"}`);
    paragraph.title = `Date (${dateLabels[date.source]}): ${date.value}`;
    const time = element(document, "time");
    time.dateTime = date.value;
    time.textContent = dateFormatter.format(new Date(date.value));
    paragraph.append(time);
    link.append(paragraph);
  }
  return link;
}

function creatorSection(document: Document, creator: Creator, origin: string): HTMLElement {
  const article = element(document, "article", "grid gap-4 border-t border-white/10 py-6 md:grid-cols-[200px_minmax(0,1fr)] md:gap-8");
  const header = externalLink(document, creator.url, "group flex w-fit max-w-full min-w-0 items-center gap-3 self-center");
  header.append(image(document, creator.profileImage, creator.name, "size-14 shrink-0 rounded-full bg-ink-800 object-cover", 192,
    creator.profilePreview && `${origin}/images/${creator.profilePreview}.webp`));
  const copy = element(document, "div", "min-w-0");
  const title = element(document, "h2", "truncate text-lg font-semibold text-white group-hover:underline");
  title.textContent = creator.name;
  const source = element(document, "p", "text-sm text-zinc-400");
  source.textContent = `${sourceLabels[creator.source]} ↗`;
  copy.append(title, source);
  if (creator.stale) {
    const stale = element(document, "p", "text-sm text-amber-300");
    stale.textContent = "Cached";
    copy.append(stale);
  }
  header.append(copy);
  article.append(header);
  const products = element(document, "div", "grid grid-cols-4 gap-2 sm:gap-4");
  const start = trackingStart(creator);
  for (const product of creator.products) products.append(productCard(document, product, origin, productDate(product, start)));
  article.append(products);
  return article;
}

export function renderDashboard(document: Document, root: HTMLElement, dashboard: DashboardData, origin: string): void {
  const releases = dashboard.creators
    .flatMap((creator) => {
      const start = trackingStart(creator);
      return creator.products.flatMap((product) => {
        const date = productDate(product, start);
        return date ? [{ creator, product, date }] : [];
      });
    })
    .sort((left, right) => Date.parse(right.date.value) - Date.parse(left.date.value));
  const latest = releases.slice(0, 8);
  const latestByCreator = new Map<Creator, number>();
  for (const { creator, date } of releases) {
    if (!latestByCreator.has(creator)) latestByCreator.set(creator, Date.parse(date.value));
  }

  root.replaceChildren();
  if (dashboard.creators.length === 0) {
    const empty = element(document, "p", "rounded-2xl border border-white/8 bg-ink-900/80 px-6 py-12 text-center text-zinc-400");
    empty.textContent = "No creators have been published yet.";
    root.append(empty);
    return;
  }
  if (latest.length > 0) {
    const section = element(document, "section", "mb-16");
    section.ariaLabel = "Latest releases";
    const heading = element(document, "h2", "mb-5 text-2xl font-semibold text-white");
    heading.textContent = "Latest releases";
    section.append(heading);
    const grid = element(document, "div", "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-4");
    for (const item of latest) grid.append(productCard(document, item.product, origin, item.date, item.creator));
    section.append(grid);
    root.append(section);
  }
  const creators = element(document, "section");
  creators.ariaLabel = "Creators";
  const creatorsHeading = element(document, "h2", "mb-6 text-2xl font-semibold text-white");
  creatorsHeading.textContent = "Creators";
  creators.append(creatorsHeading);
  // Most recently active first, matching the section above; creators without dates keep their order at the end.
  const newest = (creator: Creator) => latestByCreator.get(creator) ?? 0;
  for (const creator of [...dashboard.creators].sort((left, right) => newest(right) - newest(left))) {
    creators.append(creatorSection(document, creator, origin));
  }
  root.append(creators);
  const footer = element(document, "footer", "mt-6 flex flex-col gap-2 border-t border-white/10 pt-6 text-sm text-zinc-400 sm:flex-row sm:items-center sm:justify-between");
  const count = element(document, "p");
  count.textContent = `${dashboard.creators.length} creators · refreshed daily`;
  if (Date.now() - Date.parse(dashboard.generatedAt) > 72 * 60 * 60 * 1_000) {
    count.textContent += " · data may be out of date";
    count.className = "text-amber-300";
  }
  const generated = element(document, "p");
  generated.textContent = `Data generated ${timeFormatter.format(new Date(dashboard.generatedAt))} UTC`;
  footer.append(count, generated);
  root.append(footer);
}
