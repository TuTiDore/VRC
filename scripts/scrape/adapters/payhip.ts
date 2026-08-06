import { load } from "cheerio";
import type { Adapter, Product } from "../types.js";
import {
  absoluteUrl,
  addImageDates,
  cleanText,
  extractJsonObject,
  uniqueProducts,
} from "../utils.js";

interface PayhipImageSize {
  src?: string;
}

interface PayhipData {
  user?: {
    shopName?: string;
    username?: string;
    resizedLogo?: {
      recommended?: PayhipImageSize;
      original?: PayhipImageSize;
    };
  };
}

function imageSource(image: { attr(name: string): string | undefined }): string {
  const srcset = image.attr("srcset")?.trim().split(/\s+/)[0];
  return image.attr("data-src") ?? image.attr("src") ?? srcset ?? "";
}

function gridProducts(html: string, base: string): Product[] {
  const $ = load(html);
  const products: Product[] = [];

  $(".grid-item.js-grid-item").each((_index, element) => {
    const card = $(element);
    products.push({
      name: cleanText(card.find("h4.name .text, h4.name").first().text()),
      url: absoluteUrl(card.find("a.grid-item-link").first().attr("href"), base),
      thumbnail: absoluteUrl(
        imageSource(card.find("img.section-image:not(.section-image-second-hover)").first()),
        base,
      ),
    });
  });

  $(".card-wrapper.product-card-wrapper").each((_index, element) => {
    const card = $(element);
    const productLink = card.find("h3.card__heading a").first();
    products.push({
      name: cleanText(productLink.text()),
      url: absoluteUrl(productLink.attr("href"), base),
      thumbnail: absoluteUrl(imageSource(card.find(".card__media img").first()), base),
    });
  });

  return uniqueProducts(products);
}

export const scrapePayhip: Adapter = async ({ profileHtml, productsHtml, config, limit }) => {
  const data = extractJsonObject<PayhipData>(profileHtml, "window.payhipShop =");
  const user = data.user;
  const products = gridProducts(productsHtml, config.productsUrl ?? config.url).slice(0, limit);

  return {
    name: config.name ?? user?.shopName ?? user?.username ?? "",
    profileImage:
      config.profileImage ?? user?.resizedLogo?.recommended?.src ?? user?.resizedLogo?.original?.src,
    products: await addImageDates(products),
  };
};
