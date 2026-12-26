import pages from "@/lib/public-pages.json";
import { MetadataRoute } from "next";
import { createClient } from "@/lib/supabase/server";
import { MODELS } from "@/lib/models";

const RESOURCE_SECTIONS = [
  "tutorials",
  "community",
  "showcase",
  "research",
  "tools",
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    ...pages.map((path) => ({ url: "https://ltxworkflow.com" + path })),
    ...MODELS.map((m) => ({ url: "https://ltxworkflow.com/models/" + m.id })),
  ];
  function date(value: string | null) {
    if (value && Number.isFinite(Date.parse(value))) return new Date(value);
  }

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
        const lastMod = date(post.updated_at || post.published_at);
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
        lastModified: date(p.updated_at || p.created_at),
        changeFrequency: "monthly" as const,
        priority: 0.75,
      }),
    );

    const resourceRoutes: MetadataRoute.Sitemap = resourceResults.flatMap(
      (result, i) =>
        (result.data || []).map((item) => ({
          url: `https://ltxworkflow.com/resources/${RESOURCE_SECTIONS[i]}/${item.slug}`,
          lastModified: date(item.updated_at || item.created_at),
          changeFrequency: "monthly" as const,
          priority: 0.65,
        })),
    );

    return [
      ...staticRoutes,
      ...blogRoutes,
      ...packRoutes,
      ...resourceRoutes,
    ].sort((a, b) => a.url.localeCompare(b.url));
  } catch {
    return staticRoutes;
  }
}
