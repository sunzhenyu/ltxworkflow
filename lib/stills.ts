import { createHash } from "crypto";
import { db } from "./creem";

// The digest covers the exact data URI (including its MIME type) sent to fal.
export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export async function reviewed(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 2800000 ||
    !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(value)
  )
    return false;
  const { data, error } = await db
    .from("reviewed_stills")
    .select("digest")
    .eq("digest", digest(value))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return !error && !!data;
}
