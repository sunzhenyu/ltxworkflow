import { waffoOnline, waffoWallet } from "@/lib/waffo";
import { reviewAllowed, online, paused } from "@/lib/service";
import { available, principal, site } from "@/lib/creem";
import { reviewed } from "@/lib/stills";
import { auth } from "@/auth";

export async function POST(req: Request) {
  const wallet = req?.url ? new URL(req.url).searchParams.get("wallet") : null;
  const useW = wallet === "waffo";
  if (
    (wallet !== null && !["creem", "waffo"].includes(wallet)) ||
    (!useW && !online())
  )
    return paused();
  if (req.headers.get("origin") !== site)
    return new Response(null, { status: 403 });
  const session = await auth();
  const user = principal(session);
  if (!user)
    return Response.json({ error: "Verified login required" }, { status: 401 });
  if (useW ? !waffoOnline(user.id) : !reviewAllowed(user.id)) return paused();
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
        { error: "Use a reviewed JPEG or PNG up to 2 MiB." },
        { status: 400 },
      );
    const url =
      "data:" +
      file.type +
      ";base64," +
      Buffer.from(await file.arrayBuffer()).toString("base64");
    if (!(await reviewed(url)))
      return Response.json(
        { error: "Only pre-approved stills are accepted." },
        { status: 403 },
      );
    return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return paused();
  }
}
