"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

// Client-side credit balance banner for /pricing. Keeps the page itself
// statically prerenderable; only this small island fetches per-user data
// after hydration.
export default function PricingBalanceBanner() {
  const { status } = useSession();
  const [waffo, setWaffo] = useState<{
    mode: string;
    reserved: number;
    balance: number;
    available: number;
  } | null>(null);
  const [wallet, setWallet] = useState<number | null>(null);
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }
    let cancelled = false;
    fetch("/api/credits/balance")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setWallet(data.paidBalance);
        setWaffo(data.waffo);
        if (typeof data.balance === "number") setBalance(data.balance);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (status !== "authenticated") return null;
  if (!waffo && wallet === null && (!balance || balance <= 0)) return null;
  return (
    <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/20 px-4 py-3 text-sm text-emerald-300 space-y-1">
      <p>
        {waffo && (
          <>
            Waffo{waffo.mode === "test" ? " test" : ""} wallet ·{" "}
            <strong>{waffo.available}</strong> spendable{" "}
            {waffo.available === 1 ? "credit" : "credits"}
            {waffo.reserved > 0 && <> ({waffo.reserved} reserved for review)</>}.{" "}
          </>
        )}
        {wallet !== null && (
          <>
            Creem wallet · <strong>{wallet}</strong>{" "}
            {wallet === 1 ? "credit" : "credits"}.{" "}
          </>
        )}
        {balance !== null && balance > 0 && (
          <>
            Legacy record (read-only) · <strong>{balance}</strong>{" "}
            {balance === 1 ? "credit" : "credits"}.{" "}
          </>
        )}
        <Link href="/generate" className="underline hover:text-emerald-200">
          Open generator &amp; history
        </Link>
        {" · "}
        <a className="underline hover:text-emerald-200" href="/pricing#orders">
          Recent orders
        </a>
      </p>
    </div>
  );
}
