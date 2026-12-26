import { waffoOnline, waffoOnlineReady, waffoWallet } from "@/lib/waffo";
import {
  creemOnline,
  creemSpendReady,
  online,
  paused,
  reviewAllowed,
} from "@/lib/service";
import { available, principal, site } from "@/lib/creem";
import { requireReviewedImages, reviewed } from "@/lib/stills";
import { auth } from "@/auth";

export async function POST(req: Request) {
  const wallet = req?.url ? new URL(req.url).searchParams.get("wallet") : null;
  const useW = wallet === "waffo";
  const wReady =
    typeof waffoOnlineReady === "function" ? waffoOnlineReady() : true;
  const cReady =
    typeof creemSpendReady === "function" ? creemSpendReady() : online();
  if (
    (wallet !== null && !["creem", "waffo"].includes(wallet)) ||
    (useW ? !wReady : !cReady)
  )
    return paused();
  if (req.headers.get("origin") !== site)
    return new Response(null, { status: 403 });
  const session = await auth();
  const user = principal(session);
  if (!user)
    return Response.json({ error: "Verified login required" }, { status: 401 });
  const cAllowed =
    typeof creemOnline === "function"
      ? creemOnline(user.id)
      : reviewAllowed(user.id);
  if (useW ? !waffoOnline(user.id) : !cAllowed) return paused();
  try {
    if (
      (useW
        ? ((await waffoWallet(user.id))?.available ?? 0)
        : await available(session)) < 6
    )
      return Response.json({ error: "Insufficient credits" }, { status: 402 });
    const file = (await req.formData()).get("file");
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > 2097152 ||
      !["image/png", "image/jpeg"].includes(file.type)
    )
      return Response.json(
        { error: "Please upload a JPEG or PNG image up to 2 MiB." },
        { status: 400 },
      );
    const url =
      "data:" +
      file.type +
      ";base64," +
      Buffer.from(await file.arrayBuffer()).toString("base64");
    if (!(await reviewed(url))) {
      const strict =
        typeof requireReviewedImages === "function" && requireReviewedImages();
      return Response.json(
        {
          error: strict
            ? "Only pre-approved stills are accepted."
            : "Please upload a valid still JPEG or PNG image up to 2 MiB.",
        },
        { status: strict ? 403 : 400 },
      );
    }
    return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return paused();
  }
}
