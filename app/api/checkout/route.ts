import { findTierByProductId } from "@/lib/pricing";
import { reviewAllowed, checkout, paused } from "@/lib/service";
import {
  api,
  binding,
  check,
  principal,
  product,
  db,
  store,
  safeId,
  redirectToCreem,
  site,
} from "@/lib/creem";
import { auth } from "@/auth";

export async function POST(req: Request) {
  if (!checkout()) return paused();
  if (req.headers.get("origin") !== site)
    return new Response(null, { status: 403 });
  const id = new URL(req.url).searchParams.get("productId");
  const tier = findTierByProductId(id);
  if (!tier || tier.hidden || tier.type !== "one_time")
    return new Response(null, { status: 400 });
  const user = principal(await auth());
  if (!user)
    return Response.redirect(
      site +
        "/sign-in?callbackUrl=" +
        encodeURIComponent("/checkout?productId=" + id),
      303,
    );
  if (!id || !reviewAllowed(user.id, id)) return paused();
  try {
    await product(tier);
    check(checkout() && reviewAllowed(user.id, id));
    const row = await binding(user, true);
    check(row && checkout() && reviewAllowed(user.id, id));
    const request_id = crypto.randomUUID();
    const session = await api("checkouts", {
      request_id,
      product_id: id,
      customer: { id: row.customer },
      success_url: site + "/success?request=" + request_id,
      metadata: { referenceId: user.id },
    });
    check(
      session.mode === "prod" &&
        safeId(session.id) &&
        session.request_id === request_id &&
        // Creem can omit the customer until the hosted checkout is paid.
        ((session.customer?.id ?? session.customer) === row.customer ||
          (session.customer === undefined &&
            session.status === "pending" &&
            session.metadata?.referenceId === user.id &&
            !session.order)) &&
        (session.product?.id ?? session.product) === id,
    );
    const redirect = redirectToCreem(session.checkout_url);
    const saved = await db.from("creem_orders").insert({
      request_id,
      checkout_id: session.id,
      owner: user.id,
      account: row.account,
      store,
      product: id,
      credits: tier.credits,
      cents: Math.round(tier.priceUsd * 100),
      deferred_ack: false,
    });
    check(!saved.error && checkout() && reviewAllowed(user.id, id));
    return redirect;
  } catch {
    return paused();
  }
}
