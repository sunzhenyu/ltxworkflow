import { billingReady, paused } from "@/lib/service";
import { db, store } from "@/lib/creem";
import { reconcile } from "@/lib/jobs";

export async function POST(req: Request) {
  const key = process.env.LTX_SWEEP_SECRET;
  if (
    !billingReady() ||
    !key ||
    key.length < 32 ||
    req.headers.get("authorization") !== "Bearer " + key
  )
    return paused();
  const { data, error } = await db
    .from("generations")
    .select("*")
    .eq("wallet_store", store)
    .in("phase", ["queued", "reversing", "debiting", "screening", "submitting"])
    .order("id")
    .gt(
      "id",
      new URL(req.url).searchParams.get("after") ||
        "00000000-0000-0000-0000-000000000000",
    )
    .limit(5);
  if (error) return paused();
  const review: string[] = [];
  await Promise.all(
    data.map(async (job) => {
      try {
        const next = await reconcile(job);
        if (
          !["completed", "failed"].includes(next.phase) &&
          Date.now() - Date.parse(job.created_at) > 900000
        )
          review.push(job.id);
      } catch {
        review.push(job.id);
      }
    }),
  );
  return Response.json({
    review,
    after: data.length === 5 ? data[4].id : null,
  });
}
