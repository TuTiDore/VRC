import { load } from "cheerio";
import type { Adapter, Product } from "../types.js";
import { absoluteUrl, addImageDates, uniqueProducts } from "../utils.js";

interface GumroadCreator {
  avatar_url?: string;
  name?: string;
}

interface GumroadProduct {
  name?: string;
  thumbnail_url?: string;
  url?: string;
}

interface GumroadSection {
  search_results?: {
    products?: GumroadProduct[];
  };
}

interface GumroadPage {
  props?: {
    title?: string;
    creator_profile?: GumroadCreator;
    sections?: GumroadSection[];
  };
}

export const scrapeGumroad: Adapter = async ({ profileHtml, config, limit }) => {
  const $ = load(profileHtml);
  const serializedPage = $("[data-page]").first().attr("data-page");
  if (!serializedPage) throw new Error("Gumroad page data was not found");

  const page = JSON.parse(serializedPage) as GumroadPage;
  const props = page.props;
  if (!props) throw new Error("Gumroad page data did not contain props");

  const products: Product[] = (props.sections ?? []).flatMap((section) =>
    (section.search_results?.products ?? []).map((product) => ({
      name: product.name ?? "",
      url: absoluteUrl(product.url, config.url),
      thumbnail: absoluteUrl(product.thumbnail_url, config.url),
    })),
  );
  const selectedProducts = uniqueProducts(products).slice(0, limit);

  return {
    name: config.name ?? props.creator_profile?.name ?? props.title ?? "",
    profileImage: config.profileImage ?? props.creator_profile?.avatar_url,
    products: await addImageDates(selectedProducts),
  };
};
