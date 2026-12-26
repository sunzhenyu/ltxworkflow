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
  return (
    <p className="text-sm text-emerald-300">
      {waffo && (
        <>
          Waffo {waffo.mode} · {waffo.balance} credits ·{" "}
          {waffo.reserved > 0 && <>{waffo.reserved} reserved · </>}
          {waffo.available} spendable.{" "}
        </>
      )}
      Creem wallet · {wallet ?? "unavailable"}. Legacy record (read-only) ·{" "}
      <strong>{balance ?? "unavailable"}</strong>{" "}
      {balance === 1 ? "credit" : "credits"}.{" "}
      <Link href="/generate" className="underline hover:text-emerald-200">
        View generation history
      </Link>
      {" · "}
      <a className="underline" href="/pricing#orders">
        Orders and refund help
      </a>
    </p>
  );
}
