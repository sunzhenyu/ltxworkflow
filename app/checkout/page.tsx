import { redirect } from "next/navigation";
import { auth } from "@/auth";
import SupportEmail from "@/components/SupportEmail";
import { offered, principal } from "@/lib/creem";
import { checkout } from "@/lib/service";
import { findTierByProductId } from "@/lib/pricing";
export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string }>;
}) {
  const { productId } = await searchParams;
  const tier = findTierByProductId(productId);
  if (
    !checkout() ||
    !tier ||
    tier.hidden ||
    !(await offered(tier, principal(await auth())?.id)) ||
    !productId
  )
    redirect("/pricing");
  return (
    <main className="max-w-lg mx-auto p-8 space-y-6">
      <h1 className="text-xl font-semibold">
        Confirm {tier.name} · {tier.credits} credits · ${tier.priceUsd} one time
      </h1>
      <p>
        This one-time purchase adds credits to your generation wallet. It does
        not include a video or change your access level.
      </p>
      <p>
        Support and refund requests · <SupportEmail />
      </p>
      <p>
        Verified Google sign-in required. Online generation accepts pre-approved
        stills only. Pack credits do not expire. Review{" "}
        <a href="/terms" className="underline">
          terms and refunds
        </a>
        ,{" "}
        <a href="/aup" className="underline">
          acceptable use
        </a>{" "}
        and{" "}
        <a href="/privacy" className="underline">
          privacy
        </a>
        .
      </p>
      <form
        method="post"
        className="text-violet-300"
        action={"/api/checkout?productId=" + encodeURIComponent(productId)}
      >
        <button className="rounded-lg bg-violet-700 p-3 text-white">
          Continue to payment →
        </button>
      </form>
    </main>
  );
}
