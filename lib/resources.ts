import { createClient } from "@/lib/supabase/server";
import {
  getStaticResourceItem,
  getStaticResourceItems,
} from "@/lib/static-resources";

export type ResourceItem = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  tags: string[];
  author_name: string;
  source_url: string | null;
  source_title: string | null;
  source_published_at: string | null;
  video_url: string | null;
  created_at: string;
  is_published: boolean;
  seo_title: string | null;
  seo_description: string | null;
};

export const RESOURCE_SECTIONS = [
  "tutorials",
  "community",
  "showcase",
  "research",
  "tools",
] as const;

export type ResourceSection = (typeof RESOURCE_SECTIONS)[number];

export type ResourceListResult = {
  items: ResourceItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

const PAGE_SIZE = 12;

// Omit heavy markdown `content` column on list queries to keep payload small.
const LIST_COLUMNS =
  "id, slug, title, excerpt, tags, author_name, source_url, source_title, source_published_at, video_url, created_at, is_published, seo_title, seo_description";

export function normalizePage(page: number | string | undefined): number {
  const parsed = typeof page === "string" ? Number.parseInt(page, 10) : page;
  if (typeof parsed !== "number" || !Number.isFinite(parsed) || parsed < 1) {
    return 1;
  }
  return Math.floor(parsed);
}

function normalizeRemoteListRow(row: Partial<ResourceItem>): ResourceItem | null {
  if (!row || typeof row.slug !== "string" || !row.slug) return null;
  return {
    id: String(row.id ?? row.slug),
    slug: row.slug,
    title: String(row.title ?? ""),
    excerpt: String(row.excerpt ?? ""),
    content: typeof row.content === "string" ? row.content : "",
    tags: Array.isArray(row.tags) ? row.tags : [],
    author_name: String(row.author_name ?? ""),
    source_url: row.source_url ?? null,
    source_title: row.source_title ?? null,
    source_published_at: row.source_published_at ?? null,
    video_url: row.video_url ?? null,
    created_at: String(row.created_at ?? ""),
    is_published: row.is_published !== false,
    seo_title: row.seo_title ?? null,
    seo_description: row.seo_description ?? null,
  };
}

/**
 * Pure merge helper: deduplicates static (Git) + remote (Supabase) items by `slug`,
 * preferring static items on conflict, filtering out unpublished items, and sorting
 * newest-first by `created_at` with deterministic tie-breakers.
 */
export function mergeResourceItems(
  staticItems: readonly ResourceItem[],
  remoteItems: readonly ResourceItem[],
): ResourceItem[] {
  const bySlug = new Map<string, { item: ResourceItem; isStatic: boolean }>();

  for (const item of remoteItems) {
    if (!item || !item.is_published || !item.slug) continue;
    if (!bySlug.has(item.slug)) {
      bySlug.set(item.slug, { item, isStatic: false });
    }
  }

  for (const item of staticItems) {
    if (!item || !item.is_published || !item.slug) continue;
    bySlug.set(item.slug, { item, isStatic: true });
  }

  return [...bySlug.values()]
    .sort((a, b) => {
      const timeA = Date.parse(a.item.created_at);
      const timeB = Date.parse(b.item.created_at);
      const safeA = Number.isFinite(timeA) ? timeA : 0;
      const safeB = Number.isFinite(timeB) ? timeB : 0;
      if (safeB !== safeA) return safeB - safeA;
      if (a.isStatic !== b.isStatic) return a.isStatic ? -1 : 1;
      return a.item.slug.localeCompare(b.item.slug);
    })
    .map((entry) => entry.item);
}

/**
 * Pure pagination helper returning exact page slice, total, and totalPages.
 */
export function paginateResourceItems(
  mergedItems: readonly ResourceItem[],
  page: number = 1,
  pageSize: number = PAGE_SIZE,
): ResourceListResult {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const safePage = normalizePage(page);
  const total = mergedItems.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safePageSize);
  const start = (safePage - 1) * safePageSize;
  const items = mergedItems.slice(start, start + safePageSize);
  return {
    items,
    total,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
  };
}

export function mergeAndPaginateResources(
  staticItems: readonly ResourceItem[],
  remoteItems: readonly ResourceItem[],
  page: number = 1,
  pageSize: number = PAGE_SIZE,
): ResourceListResult {
  return paginateResourceItems(
    mergeResourceItems(staticItems, remoteItems),
    page,
    pageSize,
  );
}

async function fetchRemoteResourceList(
  section: ResourceSection,
): Promise<ResourceItem[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from(section)
      .select(LIST_COLUMNS)
      .eq("is_published", true)
      .order("created_at", { ascending: false });

    if (error || !Array.isArray(data)) return [];
    return data
      .map((row) => normalizeRemoteListRow(row as Partial<ResourceItem>))
      .filter((row): row is ResourceItem => row !== null);
  } catch {
    return [];
  }
}

export async function getResourceItems(
  section: ResourceSection,
  page: number = 1,
  pageSize: number = PAGE_SIZE,
): Promise<ResourceListResult> {
  const staticItems = getStaticResourceItems(section);
  const remoteItems = await fetchRemoteResourceList(section);
  return mergeAndPaginateResources(staticItems, remoteItems, page, pageSize);
}

export async function getResourceItem(
  section: ResourceSection,
  slug: string,
): Promise<ResourceItem | null> {
  const staticItem = getStaticResourceItem(section, slug);
  if (staticItem) return staticItem;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from(section)
      .select("*")
      .eq("slug", slug)
      .eq("is_published", true)
      .single();

    if (error || !data) return null;
    const item = data as ResourceItem;
    return {
      ...item,
      tags: Array.isArray(item.tags) ? item.tags : [],
    };
  } catch {
    return null;
  }
}

export async function getResourceSectionCounts(): Promise<
  Record<ResourceSection, number>
> {
  const entries = await Promise.all(
    RESOURCE_SECTIONS.map(async (section) => {
      const slugs = new Set(
        getStaticResourceItems(section).map((item) => item.slug),
      );
      try {
        const supabase = await createClient();
        const { data, error } = await supabase
          .from(section)
          .select("slug")
          .eq("is_published", true);
        if (!error && Array.isArray(data)) {
          for (const row of data as Array<{ slug?: string }>) {
            if (typeof row?.slug === "string" && row.slug) {
              slugs.add(row.slug);
            }
          }
        }
      } catch {
        // Gracefully degrade to static counts when Supabase is unavailable.
      }
      return [section, slugs.size] as const;
    }),
  );

  return Object.fromEntries(entries) as Record<ResourceSection, number>;
}

export const sectionMeta: Record<
  ResourceSection,
  { label: string; description: string; color: string }
> = {
  tutorials: {
    label: "Tutorials",
    description:
      "Step-by-step guides for LTX 2.5, LTX 2.3, and ComfyUI video generation.",
    color: "bg-blue-700 text-blue-100",
  },
  community: {
    label: "Community",
    description: "Hot discussions from Reddit, Discord, and the LTX community.",
    color: "bg-green-700 text-green-100",
  },
  showcase: {
    label: "Showcase",
    description:
      "Outstanding video generations and creative examples from the community.",
    color: "bg-orange-700 text-orange-100",
  },
  research: {
    label: "Research",
    description:
      "Academic papers and technical research on LTX and video generation.",
    color: "bg-red-700 text-red-100",
  },
  tools: {
    label: "Tools",
    description:
      "ComfyUI nodes, extensions, and related tools for LTX 2.5 and LTX 2.3.",
    color: "bg-violet-700 text-violet-100",
  },
};

export const PAGE_SIZE_EXPORT = PAGE_SIZE;
