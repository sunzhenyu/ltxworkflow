import { createHash } from "crypto";
import { db } from "./creem";

const MAX_STILL_BYTES = 2097152;
const MAX_STILL_URI_CHARS = 2800000;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function requireReviewedImages() {
  return process.env.LTX_REVIEWED_IMAGES === "enabled";
}

// The digest covers the exact data URI (including its MIME type) sent to fal.
export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function validStillDataUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_STILL_URI_CHARS)
    return false;
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    value,
  );
  if (!match) return false;
  const [, format, b64] = match;
  if (b64.length % 4 !== 0) return false;
  const buf = Buffer.from(b64, "base64");
  if (!buf.length || buf.length > MAX_STILL_BYTES) return false;
  if (format === "png") {
    return (
      buf.length >= 8 &&
      buf.subarray(0, 8).equals(PNG_MAGIC) &&
      !buf.includes("acTL")
    );
  }
  return (
    buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  );
}

export async function reviewed(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > MAX_STILL_URI_CHARS ||
    !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(value)
  )
    return false;
  if (!requireReviewedImages()) {
    return validStillDataUri(value);
  }
  const { data, error } = await db
    .from("reviewed_stills")
    .select("digest")
    .eq("digest", digest(value))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return !error && !!data;
}
