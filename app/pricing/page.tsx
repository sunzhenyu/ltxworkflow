import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import ServiceNotice from "@/components/ServiceNotice";
import PricingBalanceBanner from "@/components/PricingBalanceBanner";
import { auth } from "@/auth";
import Orders from "@/components/Orders";
import { offered, principal } from "@/lib/creem";
import {
  reviewAllowed,
  online,
  billingReady,
  checkout,
  reviewedModel,
} from "@/lib/service";
import { PRICING_TIERS } from "@/lib/pricing";
import { MODELS, creditCostFor } from "@/lib/credit-cost";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "LTX credits, billing and service status",
  alternates: { canonical: "/pricing" },
  description:
    "Review your credit balance, rollover policy and subscription options.",
};
export default async function Pricing() {
  const owner =
    online() || checkout() ? principal(await auth())?.id : undefined;
  const enabled = online() && reviewAllowed(owner);
  const packs = (
    await Promise.all(
      PRICING_TIERS.map(async (t) => ((await offered(t, owner)) ? t : null)),
    )
  ).filter((t) => t !== null);
  const sales = packs.length > 0;
  return (
    <>
      <header className="mx-auto max-w-6xl px-4 pt-8">
        <Nav activeHref="/pricing" />
      </header>
      <main className="max-w-5xl mx-auto p-5 space-y-7">
        <h1 className="text-3xl font-bold">Credits & billing</h1>
        <ServiceNotice enabled={enabled} sales={sales} />
        <PricingBalanceBanner />
        <Orders />
        <p>
          Monthly credits carry over. Packs do not expire. Cancel before renewal
          through the portal or your Creem receipt. For refunds, missing
          deliveries or cancellation help,{" "}
          <a className="underline" href="/contact">
            contact support
          </a>
          .
        </p>
        {billingReady() && (
          <form method="post" action="/api/billing">
            <button className="underline text-violet-300">
              Manage or cancel in Creem with verified Google sign-in
            </button>
          </form>
        )}
        <p>
          Only pre-approved stills are eligible for online generation. See{" "}
          <a className="underline" href="/terms">
            terms and refund handling
          </a>
          .
        </p>
        <h2 className="font-bold">One-time pack prices · USD</h2>
        <p>
          {PRICING_TIERS.filter((t) => !t.hidden && t.type === "one_time")
            .map((t) => t.credits + " credits for $" + t.priceUsd)
            .join(" · ")}
        </p>
        <h2 className="font-bold">
          Reference per clip · 6 seconds, 25 fps, auto aspect
        </h2>
        <p>
          2.3 Fast at 1080p costs one credit per second. 22B estimates use
          aspect and frame count.
        </p>
        {MODELS.filter((m) => reviewedModel(m.key)).map((m) => (
          <div
            key={m.key}
            className="flex justify-between gap-3 border-b border-gray-800 py-2"
          >
            {m.label}
            <span>
              {creditCostFor({
                model: m.key,
                durationSeconds: 6,
                fps: 25,
                resolution: "1080p",
                aspect: "auto",
              })}{" "}
              credits
            </span>
          </div>
        ))}
        {packs.map((t) => (
          <a
            className="block rounded-xl bg-violet-800 p-4"
            key={t.id}
            href={
              "/checkout?productId=" + encodeURIComponent(t.creemProductId!)
            }
          >
            Review {t.name} · {t.credits} credits · ${t.priceUsd} one time
          </a>
        ))}
        <Footer localOnly />
      </main>
    </>
  );
}
