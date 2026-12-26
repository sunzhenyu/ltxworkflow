import { auth } from "@/auth";
import { principal } from "@/lib/creem";
import { paused } from "@/lib/service";
import { pancake, createSession, validRef } from "@/lib/waffo";

export async function POST(req: Request) {
  const c = pancake();
  if (!c) return paused();
  if (req.headers.get("origin") !== c.origin)
    return new Response(null, { status: 403 });
  const user = principal(await auth());
  if (!user) return new Response(null, { status: 401 });
  try {
    const form = await req.formData();
    const ref = form.get("ref"),
      tier = form.get("tier");
    if (
      !validRef(ref) ||
      typeof tier !== "string" ||
      form.get("mode") !== c.mode
    )
      return new Response(null, { status: 400 });
    return await createSession(c, user, tier, ref);
  } catch {
    return paused();
  }
}
