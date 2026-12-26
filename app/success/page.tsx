import { auth } from "@/auth";
import { createClient } from "@supabase/supabase-js";
import ServiceNotice from "@/components/ServiceNotice";
import PricingBalanceBanner from "@/components/PricingBalanceBanner";
import Receipt from "./Receipt";
export const metadata = {
  title: "Check payment status",
  robots: { index: false },
};
export default async function Success({
  searchParams,
}: {
  searchParams: Promise<{ checkout_id?: string; subscription_id?: string }>;
}) {
  const email = (await auth())?.user?.email;
  const { checkout_id, subscription_id } = await searchParams;
  const refs = [
    checkout_id && "creem-checkout-" + checkout_id,
    subscription_id && "creem-sub-init-" + subscription_id,
  ].filter((v): v is string => !!v && /^[a-zA-Z0-9_-]{1,160}$/.test(v));
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  let row =
    email && refs.length
      ? (
          await db
            .from("credit_transactions")
            .select("id,delta,ref_id")
            .eq("user_id", email)
            .eq("reason", "purchase")
            .in("ref_id", refs)
            .limit(1)
            .maybeSingle()
        ).data
      : null;
  if (!row && email && typeof subscription_id === "string" && /^sub_[a-zA-Z0-9_]{1,128}$/.test(subscription_id)) {
    const prefix = ("creem-sub-renew-" + subscription_id + "-").replaceAll("_", "\\_");
    row = (await db.from("credit_transactions").select("id,delta,ref_id")
      .eq("user_id", email).eq("reason", "purchase").like("ref_id", prefix + "%")
      .order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
  }
  return (
    <main className="p-6 max-w-3xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold">
        {row ? "Credits received" : "Payment status unconfirmed"}
      </h1>
      {row ? (
        <Receipt
          id={row.id}
          amount={row.delta}
          subscription={row.ref_id.startsWith("creem-sub-")}
        />
      ) : (
        <p>
          Sign in with the purchasing account and refresh after processing.
          Check your receipt or contact support before retrying payment.
        </p>
      )}
      <PricingBalanceBanner />
      <ServiceNotice />
      <a className="text-violet-300" href="/generate">
        Return to history or draft →
      </a>
      <p>
        When available, restore settings in the same tab within 30 minutes.
        Select your image again and review the cost. Nothing starts
        automatically.
      </p>
    </main>
  );
}
