import { pancake, signed, deliver } from "@/lib/waffo";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ mode: string }> },
) {
  const c = pancake();
  if (!c || c.mode !== (await params).mode)
    return new Response(null, { status: 404 });
  let event;
  try {
    event = signed(c, await req.text(), req.headers.get("x-waffo-signature"));
  } catch {
    return new Response(null, { status: 401 });
  }
  try {
    await deliver(c, event);
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
