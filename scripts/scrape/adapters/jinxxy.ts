import type { Adapter, Product } from "../types.js";
import { addImageDates, extractJsonObject, toIsoDate, uniqueProducts } from "../utils.js";

interface JinxxyImage {
  url?: string;
}

interface JinxxyUser {
  name?: string;
  username?: string;
  profile_image?: JinxxyImage | null;
}

interface JinxxyListing {
  name?: string;
  url?: string;
  category?: string;
  created_at?: string;
  thumbnails?: JinxxyImage[];
  user_username?: string;
}

interface JinxxyListings {
  products?: JinxxyListing[];
}

interface JinxxyPublicProduct {
  id?: string;
  name?: string;
  url?: string;
  cover?: JinxxyImage | null;
  user?: JinxxyUser;
}

interface JinxxyPublicProducts {
  payload?: JinxxyPublicProduct[];
}

export const scrapeJinxxy: Adapter = async ({ profileHtml, config, limit }) => {
  const user = extractJsonObject<JinxxyUser>(profileHtml, '"user":');
  let products: Product[];

  if (profileHtml.includes('"listings":')) {
    const listings = extractJsonObject<JinxxyListings>(profileHtml, '"listings":');
    const allListings = listings.products ?? [];
    const avatarListings = allListings.filter((listing) => listing.category === "avatars");
    const selectedListings = avatarListings.length > 0 ? avatarListings : allListings;

    products = selectedListings
      .toSorted((left, right) => (right.created_at ?? "").localeCompare(left.created_at ?? ""))
      .map((listing) => {
        const username = listing.user_username ?? user.username ?? "";
        return {
          name: listing.name ?? "",
          url: listing.url?.startsWith("https://")
            ? listing.url
            : new URL(`/${username}/${listing.url ?? ""}`, "https://jinxxy.com").toString(),
          thumbnail: listing.thumbnails?.[0]?.url ?? "",
          publishedAt: toIsoDate(listing.created_at),
        };
      });
  } else {
    const publicProducts = extractJsonObject<JinxxyPublicProducts>(
      profileHtml,
      '"products":',
    );
    products = (publicProducts.payload ?? [])
      .toSorted((left, right) => (right.id ?? "").localeCompare(left.id ?? ""))
      .map((product) => {
        const username = product.user?.username ?? user.username ?? "";
        return {
          name: product.name ?? "",
          url: new URL(`/${username}/${product.url ?? ""}`, "https://jinxxy.com").toString(),
          thumbnail: product.cover?.url ?? "",
        };
      });
  }

  const selectedProducts = uniqueProducts(products).slice(0, limit);
  return {
    name: config.name ?? user.name ?? user.username ?? "",
    profileImage: config.profileImage ?? user.profile_image?.url,
    products: await addImageDates(selectedProducts),
  };
};
