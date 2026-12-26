import Link from "next/link";
import { online, checkout } from "@/lib/service";
export default function ServiceNotice() {
  return (
    <aside className="rounded-2xl border border-violet-900 bg-violet-950/30 p-5 space-y-3 text-sm text-gray-300">
      <strong className="text-lg text-white">
        {online()
          ? "Online generation requires credits · 6 credits minimum"
          : "Online generation is paused"}
      </strong>
      {!checkout() && (
        <p>
          New purchases and subscriptions are closed. Your balance is preserved.
          Existing subscriptions may still renew. Manage or cancel through the
          billing link in your receipt, or{" "}
          <Link className="underline" href="/contact">
            contact support
          </Link>
          .
        </p>
      )}
      <p>
        Local tools are free. ComfyUI runs on your hardware at your own compute
        and power cost.
      </p>
      <div className="flex flex-wrap gap-4 text-violet-300">
        <Link href="/workflows">Local workflows →</Link>
        <Link href="/workflow-checker">Check JSON →</Link>
        <Link href="/resources/showcase">Compare examples →</Link>
        <Link href="/generate">History & balance →</Link>
      </div>
    </aside>
  );
}
