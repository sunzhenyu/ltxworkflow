import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { auth } from "@/auth";
import { billingReady } from "@/lib/service";
import { principal } from "@/lib/creem";
import { reconcile } from "@/lib/jobs";
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const userId = session.user.email;
  const { id } = await params;

  const { data: gen, error } = await supabase
    .from("generations")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();

  if (
    error ||
    !gen ||
    ((gen.waffo_owner || gen.wallet_owner) &&
      (gen.waffo_owner || gen.wallet_owner) !== principal(session)?.id)
  ) {
    return NextResponse.json(
      { error: "Generation not found" },
      { status: 404 },
    );
  }

  if (
    !gen.phase ||
    (!gen.waffo_owner &&
      (!billingReady() || gen.wallet_owner !== principal(session)?.id))
  )
    return NextResponse.json(serialize(gen));
  try {
    return NextResponse.json(serialize(await reconcile(gen)));
  } catch {
    return NextResponse.json(serialize(gen));
  }
}

function serialize(
  gen: Record<string, unknown>,
  liveStatus?: { status: string; queue_position?: number },
) {
  return {
    id: gen.id,
    status: gen.status,
    mode: gen.mode,
    model: gen.model,
    prompt: gen.prompt,
    imageUrl: gen.image_url,
    resolution: gen.resolution,
    durationSeconds: gen.duration_seconds,
    videoUrl: gen.video_url,
    creditsCharged: gen.credits_charged,
    errorMessage: gen.error_message,
    createdAt: gen.created_at,
    completedAt: gen.completed_at,
    expiresAt: gen.expires_at,
    queueStatus: liveStatus?.status,
    queuePosition: liveStatus?.queue_position,
  };
}
