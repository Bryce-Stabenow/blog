import rss from "@astrojs/rss";
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

export const GET: APIRoute = async ({ site }) => {
  if (!site) throw new Error("Set the Astro site URL to generate the RSS feed.");

  const posts = (await getCollection("blogs")).sort(
    (a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime()
  );

  return rss({
    title: "Bryce Stabenow’s Blog",
    description: "Notes on software and what I learn making things.",
    site,
    items: posts.map(({ data, slug }) => ({
      title: data.title,
      description: data.description,
      pubDate: data.pubDate,
      link: `/blog/${slug}/`,
    })),
  });
};
