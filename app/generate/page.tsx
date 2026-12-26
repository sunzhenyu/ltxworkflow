import { browserQuotes } from "@/lib/credit-cost";
import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { auth } from "@/auth";
import { getBalance, getPaidBalance } from "@/lib/credits";
import GoogleOneTap from "./GoogleOneTap";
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
    online() && session?.user?.email ? await getPaidBalance(session.user.email) : 0;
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
      {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && <GoogleOneTap />}
      {!isAuthenticated && (
        <a className="text-violet-300" href="/sign-in?callbackUrl=/generate">
          Sign in for balance and history →
        </a>
      )}
      {isAuthenticated && balance === null && (
        <p>Balance unavailable. Refresh or contact support.</p>
      )}
      {online() && isAuthenticated && paid < 6 && (
        <p>
          Online requests require at least 6 verified paid credits. Previous credits stay on your
          account.{" "}
          <a className="underline" href="/pricing">
            Billing and support
          </a>
        </p>
      )}
      {online() && balance !== null && paid >= 6 && (
        <p>Only verified paid credits are available for generation. See billing for the total.</p>
      )}
      <Generator
        key={session?.user?.id ?? "guest"}
        quotes={browserQuotes()}
        initialBalance={paid >= 6 ? paid : balance}
        enabled={online() && (!isAuthenticated || (paid >= 6 && balance !== null))}
        sales={checkout()}
      />
      <Footer />
    </main>
  );
}
