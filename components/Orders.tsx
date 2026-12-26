import { auth } from "@/auth";
import { principal } from "@/lib/creem";
import { billingReady } from "@/lib/service";
import { recentOrders } from "@/lib/orders";
import SupportEmail from "./SupportEmail";
export default async function Orders({ request }: { request?: string }) {
  const owner = principal(await auth());
  const rows =
    owner && billingReady()
      ? await recentOrders(owner, request).catch(() => null)
      : null;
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
      ) : !rows ? (
        <p>Order lookup unavailable. Check your Creem receipt.</p>
      ) : !rows.length ? (
        <p>
          No matching site checkout. Check your receipt for older purchases.
        </p>
      ) : (
        rows.map((row) => (
          <div key={row.request} className="border-t border-gray-800 pt-2">
            <p>
              {row.date} UTC · {row.credits} credits · Ref{" "}
              {row.request.slice(0, 8)}
            </p>
            <strong>{row.state}</strong>
          </div>
        ))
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
