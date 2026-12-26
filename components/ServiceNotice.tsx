import { waffoOnline, packsFor, pancake } from "@/lib/waffo";
import Link from "next/link";
import { auth } from "@/auth";
import { principal } from "@/lib/creem";
import { online, reviewAllowed, checkout } from "@/lib/service";
import SupportEmail from "./SupportEmail";
export default async function ServiceNotice({
  enabled,
  sales,
}: {
  enabled?: boolean;
  sales?: boolean;
}) {
  if (enabled === undefined || sales === undefined) {
    const owner =
      online() || checkout() || pancake()
        ? principal(await auth())?.id
        : undefined;
    enabled = (online() && reviewAllowed(owner)) || waffoOnline(owner);
    sales =
      (checkout() && reviewAllowed(owner)) ||
      (await packsFor(owner).catch(() => [])).length > 0;
  }
  return (
    <aside className="rounded-2xl border border-violet-900 bg-violet-950/30 p-5 space-y-3 text-sm text-gray-300">
      <strong className="text-lg text-white">
        {enabled
          ? "Online generation requires credits · 6 credits minimum"
          : sales
            ? "One-time packs add credits to your wallet only"
            : "Online generation is paused"}
      </strong>
      {!enabled && !sales && (
        <p className="text-amber-200 font-semibold">
          Your balance is preserved. Credits cannot be used for online
          generation now. There is no confirmed opening date. Buying credits
          does not unlock immediate access.
        </p>
      )}
      {sales && (
        <p>
          One-time packs only for approved accounts. New subscriptions are
          closed.
        </p>
      )}
      {!sales && (
        <p>
          New purchases and subscriptions are closed. Manage or cancel through
          the billing link in your receipt, or{" "}
          <Link className="underline" href="/contact">
            contact support
          </Link>
          .
        </p>
      )}
      <p>
        This independent service uses third-party models for online video.
        Lightricks does not sponsor or endorse it. Local tools are free. ComfyUI
        runs on your hardware at your own compute and power cost.
      </p>
      <p>
        Support &amp; refund requests · <SupportEmail />
      </p>
      <div className="flex flex-wrap gap-4 text-violet-300">
        <Link href="/aup">Acceptable Use Policy</Link>
        <Link href="/pricing">Credits, orders & cancellation</Link>
        <Link href="/workflows">Local workflows →</Link>
        <a href="/workflow-checker">Check JSON →</a>
        <Link href="/resources/showcase">Compare examples →</Link>
        <Link href="/generate">History & balance →</Link>
      </div>
    </aside>
  );
}
