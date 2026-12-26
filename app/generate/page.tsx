import { browserQuotes } from "@/lib/credit-cost";
import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { auth } from "@/auth";
import { getBalance, hasPurchased } from "@/lib/credits";
import Generator from "./Generator";
import ServiceNotice from "@/components/ServiceNotice";
import { online, checkout } from "@/lib/service";

export const metadata: Metadata = {
  title: "LTX online generation status & history",
  description:
    "Check availability, review your credits and retrieve existing clips.",
  alternates: { canonical: "/generate" },
};
export default async function GeneratePage() {
  const session = await auth();
  const isAuthenticated = !!session?.user?.email;

  let balance: number | null = null;
  const paid =
    online() && isAuthenticated && (await hasPurchased(session!.user!.email!));
  if (isAuthenticated) {
    try {
      balance = await getBalance(session!.user!.email!);
    } catch (e) {
      console.error("[/generate] balance load failed:", e);
    }
  }

  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Nav activeHref="/generate" />

      <h1 className="text-3xl font-bold">LTX image to video · History</h1>
      <ServiceNotice />
      {!isAuthenticated && (
        <a className="text-violet-300" href="/sign-in?callbackUrl=/generate">
          Sign in for balance and history →
        </a>
      )}
      {isAuthenticated && balance === null && (
        <p>Balance unavailable. Refresh or contact support.</p>
      )}
      {online() && isAuthenticated && !paid && (
        <p>
          Online requests require a paid purchase. Previous credits stay on your
          account.{" "}
          <a className="underline" href="/pricing">
            Billing and support
          </a>
        </p>
      )}
      <Generator
        key={session?.user?.id ?? "guest"}
        quotes={browserQuotes()}
        initialBalance={balance}
        enabled={online() && (!isAuthenticated || (paid && balance !== null))}
        sales={checkout()}
      />
      <Footer />
    </main>
  );
}
