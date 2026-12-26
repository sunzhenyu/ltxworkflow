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
import GoogleOneTap from "./GoogleOneTap";
import Generator from "./Generator";
import ServiceNotice from "@/components/ServiceNotice";
import {
  reviewAllowed,
  online,
  checkout,
  reviewedModel,
  billingReady,
} from "@/lib/service";

export const metadata: Metadata = {
  title: "LTX online generation status & history",
  description:
    "Check availability, review your credits and retrieve existing clips.",
  alternates: { canonical: "/generate" },
};
export default async function GeneratePage({
  searchParams,
}: {
  searchParams: Promise<{ purchase?: string }>;
}) {
  // Older product links carry no trusted order reference.
  if ((await searchParams).purchase === "success") redirect("/success");
  const session = await auth();
  const owner = principal(session)?.id;
  const enabled = online() && reviewAllowed(owner);
  const sales = reviewAllowed(owner) && checkout();
  const starter = PRICING_TIERS.find((t) => t.id === "pack-small");
  const isAuthenticated = !!session?.user?.email;

  let balance: number | null = null;
  const paid =
    billingReady() && owner ? await available(session).catch(() => null) : 0;
  if (isAuthenticated) {
    try {
      balance = await getBalance(session!.user!.email!);
    } catch {
      balance = null;
    }
  }

  // A legacy balance can show the explanation but can never authorize generation.
  const showAttempt = !enabled && ((paid ?? 0) > 0 || (balance ?? 0) > 0);
  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Nav activeHref="/generate" />

      <h1 className="text-3xl font-bold">LTX image to video · History</h1>
      {!showAttempt && <ServiceNotice enabled={enabled} sales={sales} />}
      {!enabled && <PricingBalanceBanner />}
      {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && <GoogleOneTap />}
      {!isAuthenticated && (
        <a className="text-violet-300" href="/sign-in?callbackUrl=/generate">
          Sign in for balance and history →
        </a>
      )}
      {isAuthenticated && balance === null && (
        <p>Balance unavailable. Refresh or contact support.</p>
      )}
      {enabled && paid === null && (
        <p>Generation wallet unavailable. Check billing or contact support.</p>
      )}
      {enabled && isAuthenticated && paid !== null && paid < 6 && (
        <p>
          Online requests require verified Google sign-in and at least 6 Creem
          credits. Previous credits stay on your account.{" "}
          <a className="underline" href="/pricing">
            Billing and support
          </a>
        </p>
      )}
      {enabled && balance !== null && paid !== null && paid >= 6 && (
        <p>
          Only Creem generation credits can be spent. Use a pre-approved still
          (PNG or JPEG up to 2 MiB).{" "}
          <a className="underline" href="/contact">
            Ask support about source image approval
          </a>
          .
        </p>
      )}
      <Generator
        key={session?.user?.id ?? "guest"}
        quotes={browserQuotes()}
        allowedModels={MODELS.filter((m) => reviewedModel(m.key)).map(
          (m) => m.key,
        )}
        showAttempt={showAttempt}
        initialBalance={enabled ? paid : null}
        enabled={enabled && isAuthenticated && paid !== null && paid >= 6}
        sales={sales && enabled && !!starter && (await offered(starter, owner))}
      />
      <Footer localOnly />
    </main>
  );
}
