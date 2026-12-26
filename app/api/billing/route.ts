import { auth } from "@/auth";
import {
  api,
  binding,
  check,
  principal,
  redirectToCreem,
  site,
} from "@/lib/creem";
import { billingReady, paused } from "@/lib/service";

export async function POST(req: Request) {
  if (!billingReady()) return paused();
  if (req.headers.get("origin") !== site)
    return new Response(null, { status: 403 });
  const user = principal(await auth());
  if (!user)
    return Response.redirect(site + "/sign-in?callbackUrl=/pricing", 303);
  try {
    const row = await binding(user, false, true);
    if (!row) return Response.redirect(site + "/contact", 303);
    const data = await api("customers/billing", { customer_id: row.customer });
    check(Date.parse(data.expires_at) > Date.now());
    return redirectToCreem(data.customer_portal_link);
  } catch {
    return Response.redirect(site + "/contact", 303);
  }
}
