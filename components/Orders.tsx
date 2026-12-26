import { waffoOrders } from "@/lib/waffo";
import { auth } from "@/auth";
import { principal } from "@/lib/creem";
import { billingReady } from "@/lib/service";
import { recentOrders } from "@/lib/orders";
import SupportEmail from "./SupportEmail";
export default async function Orders({
  request,
  waffo = false,
}: {
  request?: string;
  waffo?: boolean;
}) {
  const owner = principal(await auth());
  const creem =
    owner && !waffo && billingReady()
      ? await recentOrders(owner, request).catch(() => null)
      : [];
  const other =
    owner && (!request || waffo)
      ? await waffoOrders(owner.id, request).catch(() => null)
      : [];
  const rows = [
    ...(other ?? []),
    ...(creem ?? []).map((r) => ({ ...r, state: "Creem · " + r.state })),
  ];
  return (
    <section
      id="orders"
      className="space-y-3 rounded-xl border border-gray-800 p-4 text-sm"
    >
      <h2 className="font-bold text-lg">
        {request ? "Checkout status" : "Recent pack checkouts"}
      </h2>
      {!owner ? (
        <a className="underline" href="/sign-in?callbackUrl=/pricing">
          Sign in with the verified purchasing account to check orders.
        </a>
      ) : !rows.length ? (
        <p>
          No matching site checkout. Check your receipt for older purchases.
        </p>
      ) : (
        rows.map((row) => (
          <div
            key={row.state + row.request}
            className="border-t border-gray-800 pt-2"
          >
            <p>
              {row.date} UTC · {row.credits} credits · Ref{" "}
              {row.request.slice(0, 8)}
            </p>
            <strong>{row.state}</strong>
          </div>
        ))
      )}
      {(!other || !creem) && (
        <p>Some orders are unavailable. Check your receipt.</p>
      )}
      <p>
        Refresh to check again. A redirect or existing balance cannot confirm a
        new purchase. For a refund request, a failed or canceled payment, or
        missing credits, email <SupportEmail /> with your order reference. Never
        include card details.
      </p>
    </section>
  );
}
