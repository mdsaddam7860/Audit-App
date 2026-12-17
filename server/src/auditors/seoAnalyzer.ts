import * as cheerio from "cheerio";

export function analyzeSeo(html: string, url: string) {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim();
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || "";
  const h1Tags = $("h1")
    .map((_, el) => $(el).text().trim())
    .get();
  const images = $("img");
  let imagesMissingAlt = 0;
  images.each((_, el) => {
    if (!$(el).attr("alt")?.trim()) imagesMissingAlt += 1;
  });

  return {
    url,
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    h1Count: h1Tags.length,
    h1Sample: h1Tags.slice(0, 3),
    totalImages: images.length,
    imagesMissingAlt,
    hasCanonical: Boolean($('link[rel="canonical"]').attr("href")),
    hasMobileViewport: Boolean($('meta[name="viewport"]').attr("content")),
    https: url.startsWith("https://"),
  };
}
