import { load } from "cheerio";
import type { Adapter, Product } from "../types.js";
import { absoluteUrl, cleanText, toIsoDate, uniqueProducts } from "../utils.js";

export const scrapeGeneric: Adapter = async ({ productsHtml, profileHtml, config, limit }) => {
  const selectors = config.selectors;
  if (!selectors) throw new Error("The generic adapter requires a selectors object");

  const profilePage = load(profileHtml);
  const productsPage = load(productsHtml);
  const nameElement = selectors.creatorName
    ? profilePage(selectors.creatorName).first()
    : undefined;
  const profileImageElement = selectors.profileImage
    ? profilePage(selectors.profileImage).first()
    : undefined;
  const products: Product[] = [];

  productsPage(selectors.products).each((_index, element) => {
    const product = productsPage(element);
    const name = product.find(selectors.productName).first();
    const link = product.find(selectors.productUrl).first();
    const thumbnail = product.find(selectors.thumbnail).first();
    const date = selectors.date ? product.find(selectors.date).first() : undefined;

    products.push({
      name: cleanText(name.text() || name.attr("content")),
      url: absoluteUrl(link.attr("href") ?? link.attr("content"), config.productsUrl ?? config.url),
      thumbnail: absoluteUrl(
        thumbnail.attr("data-src") ?? thumbnail.attr("src") ?? thumbnail.attr("content"),
        config.productsUrl ?? config.url,
      ),
      date: toIsoDate(date?.attr("datetime") ?? date?.attr("content") ?? date?.text()),
      dateSource: date ? "published" : undefined,
    });
  });

  return {
    name: config.name ?? cleanText(nameElement?.text() || nameElement?.attr("content")),
    profileImage:
      config.profileImage ??
      absoluteUrl(
        profileImageElement?.attr("data-src") ??
          profileImageElement?.attr("src") ??
          profileImageElement?.attr("content"),
        config.url,
      ),
    products: uniqueProducts(products).slice(0, limit),
  };
};
