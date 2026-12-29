import type { Creator, DashboardData, Product, ProductDateSource } from "./dashboard.js";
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
  const link = externalLink(document, product.url, "group min-w-0 bg-ink-900 transition hover:bg-ink-800");
  const media = element(document, "div", "relative aspect-square overflow-hidden bg-ink-800");
  media.append(image(document, product.thumbnail, product.name, "size-full object-cover transition duration-300 group-hover:scale-[1.03]", 640,
    product.preview && `${origin}/images/${product.preview}.webp`, !!creator));
  if (creator) {
    const avatar = element(document, "span", "absolute right-2 bottom-2 grid size-10 place-items-center overflow-hidden rounded-full border-2 border-ink-900 bg-ink-800 text-xs font-semibold text-indigo-200 shadow-lg");
    avatar.title = creator.name;
    avatar.append(image(document, creator.profileImage, creator.name, "size-full object-cover", 192,
      creator.profilePreview && `${origin}/images/${creator.profilePreview}.webp`));
    media.append(avatar);
  }
  link.append(media);
  const copy = element(document, "div", "px-3 py-3");
  const heading = element(document, "h3", "truncate text-sm font-medium text-zinc-200 transition group-hover:text-white");
  heading.textContent = product.name;
  copy.append(heading);
  if (date) {
    const paragraph = element(document, "p", "mt-1 truncate text-[11px] text-zinc-500");
    paragraph.title = `Date (${dateLabels[date.source]}): ${date.value}`;
    const time = element(document, "time");
    time.dateTime = date.value;
    time.textContent = dateFormatter.format(new Date(date.value));
    paragraph.append(time);
    copy.append(paragraph);
  }
  link.append(copy);
  return link;
}

function creatorCard(document: Document, creator: Creator, origin: string): HTMLElement {
  const article = element(document, "article", "overflow-hidden rounded-2xl border border-white/8 bg-ink-900/80 shadow-2xl shadow-black/20 backdrop-blur-sm");
  const header = element(document, "header", "flex items-center gap-4 border-b border-white/7 px-5 py-4 sm:px-6");
  const avatarLink = externalLink(document, creator.url, "shrink-0 rounded-full");
  avatarLink.ariaLabel = `Open ${creator.name}'s storefront`;
  avatarLink.append(image(document, creator.profileImage, creator.name, "size-14 overflow-hidden rounded-full border border-white/10 bg-ink-800 object-cover", 192,
    creator.profilePreview && `${origin}/images/${creator.profilePreview}.webp`));
  header.append(avatarLink);
  const copy = element(document, "div", "min-w-0 flex-1");
  const titleRow = element(document, "div", "flex items-center gap-2");
  const title = element(document, "h2", "truncate text-lg font-semibold text-white");
  title.textContent = creator.name;
  titleRow.append(title);
  if (creator.stale) {
    const stale = element(document, "span", "rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-300 uppercase");
    stale.textContent = "Cached";
    titleRow.append(stale);
  }
  copy.append(titleRow);
  const source = element(document, "p", "mt-0.5 text-xs font-medium tracking-wide text-zinc-500 uppercase");
  source.textContent = sourceLabels[creator.source];
  copy.append(source);
  header.append(copy);
  const visit = externalLink(document, creator.url, "inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-zinc-400 transition hover:border-indigo-300/50 hover:bg-indigo-400/10 hover:text-indigo-200");
  visit.ariaLabel = `Visit ${creator.name}`;
  visit.textContent = "↗";
  header.append(visit);
  article.append(header);
  const products = element(document, "div", "grid grid-cols-2 gap-px bg-white/7 sm:grid-cols-4");
  const start = trackingStart(creator);
  for (const product of creator.products) products.append(productCard(document, product, origin, productDate(product, start)));
  article.append(products);
  return article;
}

export function renderDashboard(document: Document, root: HTMLElement, dashboard: DashboardData, origin: string): void {
  const latest = dashboard.creators
    .flatMap((creator) => {
      const start = trackingStart(creator);
      return creator.products.flatMap((product) => {
        const date = productDate(product, start);
        return date ? [{ creator, product, date }] : [];
      });
    })
    .sort((left, right) => Date.parse(right.date.value) - Date.parse(left.date.value))
    .slice(0, 8);

  root.replaceChildren();
  if (dashboard.creators.length === 0) {
    const empty = element(document, "p", "rounded-2xl border border-white/8 bg-ink-900/80 px-6 py-12 text-center text-zinc-400");
    empty.textContent = "No creators have been published yet.";
    root.append(empty);
    return;
  }
  if (latest.length > 0) {
    const section = element(document, "section", "mb-10 overflow-hidden rounded-2xl border border-white/8 bg-ink-900/80 shadow-2xl shadow-black/20 backdrop-blur-sm lg:mb-14");
    section.ariaLabel = "Latest avatars";
    const heading = element(document, "h2", "border-b border-white/7 px-5 py-4 text-xl font-semibold text-white sm:px-6");
    heading.textContent = "Latest avatars";
    section.append(heading);
    const grid = element(document, "div", "grid grid-cols-2 gap-px bg-white/7 sm:grid-cols-4 lg:grid-cols-8");
    for (const item of latest) grid.append(productCard(document, item.product, origin, item.date, item.creator));
    section.append(grid);
    root.append(section);
  }
  const creators = element(document, "section", "grid grid-cols-1 gap-5 xl:grid-cols-2");
  creators.ariaLabel = "Avatar creators";
  for (const creator of dashboard.creators) creators.append(creatorCard(document, creator, origin));
  root.append(creators);
  const footer = element(document, "footer", "mt-10 flex flex-col gap-2 border-t border-white/8 pt-6 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between");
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
