import { pancake, packsFor, waffoPublicSales } from "@/lib/waffo";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import PricingBalanceBanner from "@/components/PricingBalanceBanner";
import { auth } from "@/auth";
import Orders from "@/components/Orders";
import { offered, principal } from "@/lib/creem";
import { billingReady, reviewedModel } from "@/lib/service";
import { requireReviewedImages } from "@/lib/stills";
import { oneTimeTiers, PRICING_TIERS, pricePerCredit } from "@/lib/pricing";
import { MODELS, creditCostFor } from "@/lib/credit-cost";
import SupportEmail from "@/components/SupportEmail";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "LTX Credits & Pricing — One-Time Credit Packs",
  alternates: { canonical: "/pricing" },
  description:
    "Buy one-time credit packs for online LTX 2.5 and LTX 2.3 video generation via Waffo checkout, view per-clip credit rates, and check recent orders.",
};
const WAFFO_ERROR_MESSAGES = {
  unavailable: {
    title: "Checkout is temporarily unavailable",
    body: "We could not start your Waffo checkout session. No charge was made. Please try again shortly, or contact support if the issue persists.",
    showSignIn: false,
  },
  auth: {
    title: "Verified Google sign-in required",
    body: "Please sign in with your Google account before purchasing credit packs.",
    showSignIn: true,
  },
  invalid: {
    title: "Checkout request expired",
    body: "Your checkout form was out of date. Please pick a credit pack below to try again — no charge was made.",
    showSignIn: false,
  },
} as const;

export default async function Pricing({
  searchParams,
}: {
  searchParams: Promise<{ waffo_error?: string }>;
}) {
  const rawError = (await searchParams)?.waffo_error;
  const checkoutAlert =
    typeof rawError === "string" && Object.hasOwn(WAFFO_ERROR_MESSAGES, rawError)
      ? WAFFO_ERROR_MESSAGES[rawError as keyof typeof WAFFO_ERROR_MESSAGES]
      : null;
  const session = await auth();
  const owner = principal(session)?.id;
  const waffo = await packsFor(owner).catch(() => []);
  const cfg = pancake();
  const mode = cfg?.mode;
  const publicSales = waffoPublicSales();
  const displayPacks =
    waffo.length > 0 ? waffo : oneTimeTiers();
  const canBuyNow = waffo.length > 0;
  const promptSignInToBuy = !owner && publicSales;
  const manualOutputReview = cfg?.get("OUTPUT_REVIEW") === "manual";
  const strictStills = requireReviewedImages();
  const creemPacks = (
    await Promise.all(
      PRICING_TIERS.map(async (t) => ((await offered(t, owner)) ? t : null)),
    )
  ).filter((t) => t !== null);

  return (
    <>
      <header className="mx-auto max-w-6xl px-4 pt-8">
        <Nav activeHref="/pricing" />
      </header>
      <main className="max-w-5xl mx-auto p-5 space-y-8">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold">Credits &amp; Pricing</h1>
          <p className="text-gray-400 text-sm">
            One-time credit packs for online LTX 2.5 and LTX 2.3 image-to-video
            generation (powered by fal.ai). No subscription required — pack
            credits never expire.
          </p>
        </div>

        <PricingBalanceBanner />

        <section id="packs" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-bold text-white">
              One-Time Credit Packs (USD)
            </h2>
            {mode === "test" && (
              <span className="text-xs rounded-full bg-amber-900/50 border border-amber-700 px-2.5 py-0.5 text-amber-200">
                Waffo Test Mode · simulated credits cannot be spent
              </span>
            )}
          </div>

          {checkoutAlert && (
            <div
              role="alert"
              className="rounded-xl border border-amber-700/70 bg-amber-950/40 px-4 py-3 text-sm text-amber-100 space-y-1.5"
            >
              <p className="font-semibold text-amber-200">
                {checkoutAlert.title}
              </p>
              <p className="text-amber-100/90">
                {checkoutAlert.body}{" "}
                {checkoutAlert.showSignIn ? (
                  <a
                    className="underline font-semibold text-white"
                    href="/sign-in?callbackUrl=/pricing"
                  >
                    Continue with Google →
                  </a>
                ) : (
                  <>
                    Need help? <SupportEmail />
                  </>
                )}
              </p>
            </div>
          )}

          {session?.user && !owner && publicSales && (
            <p className="text-sm text-amber-200 bg-amber-950/30 border border-amber-800/50 rounded-xl px-4 py-3">
              Verified Google sign-in is required for Waffo checkout and online
              generation.{" "}
              <a
                className="underline font-semibold"
                href="/sign-in?callbackUrl=/pricing"
              >
                Continue with Google →
              </a>
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {displayPacks.map((t) => (
              <div
                key={t.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 ${
                  t.id === "pack-medium"
                    ? "border-violet-500/70 bg-violet-950/20"
                    : "border-gray-800 bg-gray-900/70"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-white">{t.name}</h3>
                    {t.id === "pack-medium" && (
                      <span className="text-[11px] bg-violet-700 text-violet-100 px-2 py-0.5 rounded-full font-medium">
                        Popular
                      </span>
                    )}
                    {t.id === "pack-large" && (
                      <span className="text-[11px] bg-emerald-800/80 text-emerald-100 px-2 py-0.5 rounded-full font-medium">
                        Best value
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400">{t.tagline}</p>
                  <div className="pt-2 flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold text-white">
                      ${t.priceUsd}
                    </span>
                    <span className="text-xs text-gray-400">one-time</span>
                  </div>
                  <p className="text-sm text-violet-300 font-semibold">
                    {t.credits} credits · ~{Math.floor(t.credits / 20)} LTX 2.5
                    Fast (1080p) or ~{t.approxClips} LTX 2.3 Fast clips
                  </p>
                  <p className="text-xs text-gray-500">
                    ${pricePerCredit(t).toFixed(3)} / credit · never expires
                  </p>
                </div>

                {canBuyNow ? (
                  <form action="/api/checkout/waffo" method="post">
                    <input type="hidden" name="tier" value={t.id} />
                    <input type="hidden" name="mode" value={mode} />
                    <input
                      type="hidden"
                      name="ref"
                      value={crypto.randomUUID()}
                    />
                    <button className="w-full rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer">
                      Buy {t.credits} credits — ${t.priceUsd}
                    </button>
                  </form>
                ) : promptSignInToBuy ? (
                  <a
                    href="/sign-in?callbackUrl=/pricing"
                    className="block w-full text-center rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold py-2.5 px-4 text-sm transition-colors"
                  >
                    Sign in with Google to buy — ${t.priceUsd}
                  </a>
                ) : (
                  <p className="text-xs text-gray-500 text-center py-2">
                    Checkout currently unavailable
                  </p>
                )}
              </div>
            ))}
          </div>

          <p className="text-xs text-gray-400 leading-relaxed">
            Payments are processed securely via Waffo Pancake. Credits are added
            to your Waffo wallet after verified payment confirmation. Applicable
            taxes are calculated at checkout. All generation prompts are
            screened via Waffo Prompt Sift before debit, and confirmed
            generation failures are automatically refunded.
            {strictStills &&
              " Pre-approved still images are currently required for uploads."}
            {manualOutputReview &&
              " Generated outputs currently require manual review before release."}
            {" "}Review{" "}
            <a className="underline text-violet-300" href="/terms">
              Terms &amp; Refunds
            </a>
            ,{" "}
            <a className="underline text-violet-300" href="/aup">
              Acceptable Use Policy
            </a>{" "}
            and{" "}
            <a className="underline text-violet-300" href="/privacy">
              Privacy Policy
            </a>
            .
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">
            Reference Credit Rates · 6s, 25 fps, 1080p
          </h2>
          <p className="text-sm text-gray-400">
            LTX 2.5 Fast starts at 14 credits for 6s at 720p (20 credits at
            1080p). LTX 2.3 Fast at 1080p costs 1 credit per second (6 credits
            minimum). 22B estimates scale with aspect ratio and frame count.
          </p>
          <div className="rounded-xl border border-gray-800 divide-y divide-gray-800 bg-gray-900/40">
            {MODELS.filter((m) => reviewedModel(m.key)).map((m) => (
              <div
                key={m.key}
                className="flex justify-between gap-3 px-4 py-3 text-sm"
              >
                <span className="text-gray-200 font-medium">{m.label}</span>
                <span className="text-violet-300 font-semibold">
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
          </div>
        </section>

        <Orders />

        <section className="space-y-2 text-sm text-gray-400 border-t border-gray-800 pt-6">
          <h2 className="font-bold text-gray-200">
            Existing Billing &amp; Refunds
          </h2>
          <p>
            Pack credits do not expire and previous Creem monthly balances carry
            over separately (Waffo and Creem wallets cannot be combined). New
            subscriptions are closed; manage or cancel existing Creem
            subscriptions through the billing link in your receipt or{" "}
            <a className="underline text-violet-300" href="/contact">
              contact support
            </a>
            . Refund requests:{" "}
            <SupportEmail />
          </p>
          {billingReady() && (
            <form method="post" action="/api/billing">
              <button className="underline text-violet-300 text-sm cursor-pointer">
                Manage or cancel existing Creem billing with Google sign-in
              </button>
            </form>
          )}
        </section>

        {creemPacks.map((t) => (
          <a
            className="block rounded-xl bg-violet-800 p-4"
            key={t.id}
            href={
              "/checkout?productId=" + encodeURIComponent(t.creemProductId!)
            }
          >
            Creem · Review {t.name} · {t.credits} credits · ${t.priceUsd} one
            time
          </a>
        ))}

        <Footer localOnly />
      </main>
    </>
  );
}
