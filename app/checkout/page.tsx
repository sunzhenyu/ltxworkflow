import { redirect } from "next/navigation";
import { checkout } from "@/lib/service";
import { findTierByProductId } from "@/lib/pricing";
export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string }>;
}) {
  const { productId } = await searchParams;
  const tier = findTierByProductId(productId);
  if (!checkout() || !tier || tier.hidden || !productId) redirect("/pricing");
  return (
    <main className="max-w-lg mx-auto p-8 space-y-6">
      <h1>
        Confirm {tier.name} · {tier.credits} credits · ${tier.priceUsd}{" "}
        {tier.type === "subscription"
          ? "monthly, automatic renewal"
          : "one time"}
      </h1>
      <a
        className="text-violet-300"
        href={"/api/checkout?productId=" + encodeURIComponent(productId)}
      >
        Continue to payment →
      </a>
    </main>
  );
}
