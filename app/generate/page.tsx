import {
  pancake,
  packsFor,
  waffoWallet,
  waffoOnline,
  waffoPublicOnline,
  waffoPublicSales,
} from "@/lib/waffo";
import { browserQuotes, MODELS } from "@/lib/credit-cost";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { auth } from "@/auth";
import PricingBalanceBanner from "@/components/PricingBalanceBanner";
import { PRICING_TIERS } from "@/lib/pricing";
import { offered, principal, available } from "@/lib/creem";
import { getBalance } from "@/lib/credits";
import { requireReviewedImages } from "@/lib/stills";
import GoogleOneTap from "./GoogleOneTap";
import Generator from "./Generator";
import {
  creemOnline,
  reviewAllowed,
  checkout,
  reviewedModel,
  billingReady,
} from "@/lib/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "LTX Online Image-to-Video Generator & History",
  description:
    "Generate LTX 2.5 and LTX 2.3 videos online from images with one-time credit packs, check your credit balance, and view generation history.",
  alternates: { canonical: "/generate" },
};
export default async function GeneratePage({
  searchParams,
}: {
  searchParams: Promise<{ purchase?: string; wallet?: string }>;
}) {
  // Older product links carry no trusted order reference.
  if ((await searchParams).purchase === "success") redirect("/success");
  const session = await auth();
  const owner = principal(session)?.id;
  const isAuthenticated = !!session?.user?.email;
  const w = await waffoWallet(owner).catch(() => null);
  const creemEnabled = creemOnline(owner);
  const canW = waffoOnline(owner);
  const publicW = waffoPublicOnline();
  const selection = (await searchParams).wallet;
  const useW =
    selection === "waffo" ||
    (!selection &&
      (canW || publicW) &&
      (!creemEnabled || !!w?.available || !owner));
  const serviceOpen = useW ? canW || (!isAuthenticated && publicW) : creemEnabled;
  const needsGoogleVerify = isAuthenticated && !owner && useW && publicW;
  const creemSales = reviewAllowed(owner) && checkout();
  const wSales =
    (canW && (await packsFor(owner).catch(() => [])).length > 0) ||
    (!owner && waffoPublicSales());
  const starter = PRICING_TIERS.find((t) => t.id === "pack-small");
  const cfg = pancake();
  const manualOutputReview = cfg?.get("OUTPUT_REVIEW") === "manual";
  const strictStills = requireReviewedImages();

  let balance: number | null = null;
  const creem =
    billingReady() && owner ? await available(session).catch(() => null) : null;
  const paid = useW ? (w?.available ?? null) : creem;
  if (isAuthenticated) {
    try {
      balance = await getBalance(session!.user!.email!);
    } catch {
      balance = null;
    }
  }

  // A legacy balance can show the explanation but can never authorize generation.
  const showAttempt =
    !serviceOpen &&
    !needsGoogleVerify &&
    ((w?.balance ?? 0) > 0 || (creem ?? 0) > 0 || (balance ?? 0) > 0);

  const generatorEnabled =
    serviceOpen && (!isAuthenticated || (!!owner && paid !== null));
  const upsellSales = useW
    ? wSales
    : creemSales &&
      creemEnabled &&
      !!starter &&
      (await offered(starter, owner));

  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Nav activeHref="/generate" />

      <div className="space-y-2">
        <h1 className="text-3xl font-bold">
          LTX Online Image-to-Video Generator
        </h1>
        <p className="text-sm text-gray-400">
          Animate a still image with LTX 2.5 or LTX 2.3 (powered by fal.ai).
          One-time credit packs start at 60 credits ($4.99) — from 14 credits on
          LTX 2.5 Fast (720p) or 6 credits on LTX 2.3 Fast (1080p).{" "}
          <a className="underline text-violet-300" href="/pricing#packs">
            View credit packs →
          </a>
        </p>
      </div>

      {canW && creemEnabled && w && (
        <nav className="flex flex-wrap items-center gap-4 text-sm">
          <a
            className={useW ? "font-semibold text-violet-300" : "underline text-gray-400"}
            href="/generate?wallet=waffo"
          >
            Waffo ({w.available} credits)
          </a>
          <a
            className={!useW ? "font-semibold text-violet-300" : "underline text-gray-400"}
            href="/generate?wallet=creem"
          >
            Creem ({creem ?? "unavailable"} credits)
          </a>
        </nav>
      )}

      {!serviceOpen && <PricingBalanceBanner />}
      {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && <GoogleOneTap />}

      {needsGoogleVerify && (
        <div className="rounded-xl border border-amber-800/60 bg-amber-950/30 p-4 text-sm text-amber-200 space-y-2">
          <p>
            Verified Google sign-in is required to purchase Waffo credit packs
            and run online video generation.
          </p>
          <a
            className="inline-block rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold px-4 py-2 text-xs transition-colors"
            href="/sign-in?callbackUrl=/generate"
          >
            Continue with Google →
          </a>
        </div>
      )}

      {!isAuthenticated && !serviceOpen && (
        <a className="text-violet-300 underline" href="/sign-in?callbackUrl=/generate">
          Sign in for balance and history →
        </a>
      )}
      {isAuthenticated && balance === null && !owner && (
        <p className="text-sm text-gray-400">
          Balance unavailable. Refresh or contact support.
        </p>
      )}
      {serviceOpen && isAuthenticated && owner && paid === null && (
        <p className="text-sm text-amber-300">
          Generation wallet unavailable. Refresh or{" "}
          <a className="underline" href="/contact">
            contact support
          </a>
          .
        </p>
      )}
      {serviceOpen && (
        <p className="text-xs text-gray-400">
          Upload a {strictStills ? "pre-approved " : ""}PNG or JPEG still (up to
          2 MiB) and describe the motion. Prompts are screened via Waffo Prompt
          Sift before credits are debited.
          {manualOutputReview
            ? " Manual output review precedes delivery."
            : " Upstream safety moderation runs on fal.ai."}
          {" "}Confirmed generation failures are automatically refunded in full.
        </p>
      )}

      <Generator
        key={(session?.user?.id ?? "guest") + useW}
        wallet={useW ? "waffo" : "creem"}
        quotes={browserQuotes()}
        allowedModels={MODELS.filter((m) => reviewedModel(m.key)).map(
          (m) => m.key,
        )}
        showAttempt={showAttempt}
        initialBalance={isAuthenticated ? paid : 0}
        enabled={generatorEnabled}
        sales={upsellSales}
      />
      <Footer localOnly />
    </main>
  );
}
