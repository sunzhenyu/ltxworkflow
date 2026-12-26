import SupportEmail from "@/components/SupportEmail";
import Orders from "@/components/Orders";
import PricingBalanceBanner from "@/components/PricingBalanceBanner";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Check payment status",
  robots: { index: false },
};
export default async function Success({
  searchParams,
}: {
  searchParams: Promise<{ request?: string; waffo?: string }>;
}) {
  const { request, waffo } = await searchParams;
  return (
    <main className="p-6 max-w-3xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold">Check payment and delivery</h1>
      {typeof waffo === "string" && waffo ? (
        <Orders request={waffo} waffo />
      ) : typeof request === "string" && request ? (
        <Orders request={request} />
      ) : (
        <p>
          We couldn’t verify this payment from the return link. Check your
          payment receipt and{" "}
          <a className="underline" href="/pricing#orders">
            recent orders
          </a>
          . If credits are missing, contact <SupportEmail /> before paying
          again.
        </p>
      )}
      <PricingBalanceBanner />
      <a
        className="inline-block rounded-lg bg-violet-700 px-5 py-3 font-semibold text-white"
        href="/generate"
      >
        Go to video generation →
      </a>
    </main>
  );
}
