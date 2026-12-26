// Read-only legacy history.
import "server-only";

import { createClient } from "@supabase/supabase-js";

// Re-export pure helpers so existing server callers don't need to change imports.
export {
  creditCostFor,
  falCostUsd,
  getModel,
  MODELS,
  aspectsForModel,
  isAspectSupported,
  resolutionsForModel,
  isResolutionSupported,
  allowedFpsForModel,
  aspectTo22BVideoSize,
  type ModelKey,
  type Resolution,
  type Fps,
  type AspectRatio,
  type Duration,
  ALLOWED_DURATIONS,
} from "./credit-cost";

const adminClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export { WELCOME_CREDITS } from "./credits-constants";

export type DeductReason = "spend";
export type GrantReason = "purchase" | "refund";

// A read must never invoke the legacy bonus RPC, even before migration.
export async function getBalance(userId: string): Promise<number> {
  const { data, error } = await adminClient
    .from("user_credits")
    .select("balance")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {

    throw new Error("Failed to fetch credit balance");
  }
  return data?.balance ?? 0;
}
