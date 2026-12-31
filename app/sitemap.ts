import pages from "@/lib/public-pages.json";
import { MetadataRoute } from "next";
import { createClient } from "@/lib/supabase/server";
import { MODELS } from "@/lib/models";
import { getAllStaticResources } from "@/lib/static-resources";

const RESOURCE_SECTIONS = [
  "tutorials",
  "community",
  "showcase",
  "research",
  "tools",
] as const;

function parseSitemapDate(value: string | null | undefined) {
  if (value && Number.isFinite(Date.parse(value))) return new Date(value);
}

/**
 * Merges sitemap entries deduplicated by `url`. Earlier lists take precedence,
 * so static Git resources win over overlapping Supabase rows.
 */
export function mergeSitemapEntries(
  ...lists: MetadataRoute.Sitemap[]
): MetadataRoute.Sitemap {
  const byUrl = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const list of lists) {
    for (const entry of list) {
      if (!entry?.url || byUrl.has(entry.url)) continue;
      byUrl.set(entry.url, entry);
    }
  }
  return [...byUrl.values()].sort((a, b) => a.url.localeCompare(b.url));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    ...pages.map((path) => ({ url: "https://ltxworkflow.com" + path })),
    ...MODELS.map((m) => ({ url: "https://ltxworkflow.com/models/" + m.id })),
  ];

  const staticResourceRoutes: MetadataRoute.Sitemap = getAllStaticResources().map(
    ({ section, item }) => ({
      url: `https://ltxworkflow.com/resources/${section}/${item.slug}`,
      lastModified: parseSitemapDate(item.created_at),
      changeFrequency: "monthly" as const,
      priority: 0.65,
    }),
  );

  try {
    const supabase = await createClient();

    const [blogResult, packResult, ...resourceResults] = await Promise.all([
      supabase
        .from("blog_posts")
        .select("slug, published_at, updated_at")
        .eq("is_published", true)
        .order("published_at", { ascending: false }),
      supabase
        .from("workflow_packs")
        .select("slug, updated_at, created_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false }),
      ...RESOURCE_SECTIONS.map((s) =>
        supabase
          .from(s)
          .select("slug, created_at, updated_at")
          .eq("is_published", true)
          .order("created_at", { ascending: false }),
      ),
    ]);

    const blogRoutes: MetadataRoute.Sitemap = (blogResult.data || []).map(
      (post) => {
        const lastMod = parseSitemapDate(post.updated_at || post.published_at);
        return {
          url: `https://ltxworkflow.com/blog/${post.slug}`,
          lastModified: lastMod,
          changeFrequency: "monthly" as const,
        };
      },
    );

    const packRoutes: MetadataRoute.Sitemap = (packResult?.data || []).map(
      (p) => ({
        url: `https://ltxworkflow.com/pack/${p.slug}`,
        lastModified: parseSitemapDate(p.updated_at || p.created_at),
        changeFrequency: "monthly" as const,
        priority: 0.75,
      }),
    );

    const resourceRoutes: MetadataRoute.Sitemap = resourceResults.flatMap(
      (result, i) =>
        (result.data || []).map((item) => ({
          url: `https://ltxworkflow.com/resources/${RESOURCE_SECTIONS[i]}/${item.slug}`,
          lastModified: parseSitemapDate(item.updated_at || item.created_at),
          changeFrequency: "monthly" as const,
          priority: 0.65,
        })),
    );

    return mergeSitemapEntries(
      staticRoutes,
      staticResourceRoutes,
      blogRoutes,
      packRoutes,
      resourceRoutes,
    );
  } catch {
    return mergeSitemapEntries(staticRoutes, staticResourceRoutes);
  }
}
