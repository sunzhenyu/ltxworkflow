import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import ServiceNotice from "@/components/ServiceNotice";
import PricingBalanceBanner from "@/components/PricingBalanceBanner";
import { checkout } from "@/lib/service";
import { PRICING_TIERS } from "@/lib/pricing";
import { MODELS, creditCostFor } from "@/lib/credit-cost";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "LTX credits, billing and service status",
  alternates: { canonical: "/pricing" },
  description:
    "Review your credit balance, rollover policy and subscription options.",
};
export default function Pricing() {
  return (
    <main className="max-w-5xl mx-auto p-5 space-y-7">
      <Nav activeHref="/pricing" />
      <h1 className="text-3xl font-bold">Credits & billing</h1>
      <ServiceNotice />
      <PricingBalanceBanner />
      <p>
        Monthly credits carry over. Packs do not expire. Cancel through your
        receipt before renewal to stop future charges. Payments are final. For
        billing or cancellation help,{" "}
        <a className="underline" href="/contact">
          contact support
        </a>
        .
      </p>
      <h2 className="font-bold">
        Reference per clip · 6 seconds, 25 fps, auto aspect
      </h2>
      <p>
        1080p where selectable. 22B uses image dimensions. Only 2.3 Fast at
        1080p costs one credit per second.
      </p>
      {MODELS.map((m) => (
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
      {checkout() &&
        PRICING_TIERS.some(
          (t) => t.id === "pack-small" && t.creemProductId,
        ) && (
          <p>
            Starter Pack · $4.99 for 60 credits. At 1080p that covers ten
            6-second 2.3 Fast clips or three 2.5 Fast clips.
          </p>
        )}
      {checkout() &&
        PRICING_TIERS.filter((t) => !t.hidden && t.creemProductId).map((t) => (
          <a
            className="block rounded-xl bg-violet-800 p-4"
            key={t.id}
            href={
              "/checkout?productId=" + encodeURIComponent(t.creemProductId!)
            }
          >
            {t.name} · {t.credits} credits · ${t.priceUsd}{" "}
            {t.type === "subscription" ? "per month, auto-renews" : "one time"}
          </a>
        ))}
      <Footer />
    </main>
  );
}
