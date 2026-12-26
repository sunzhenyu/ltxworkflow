import { checkout } from "@/lib/service";
import { findTierByProductId } from "@/lib/pricing";

export default function SubscribeButton({ productId, label }: { productId: string; label?: string }) {
  const tier = findTierByProductId(productId);
  if (!checkout() || !tier || tier.hidden) return null;
  return (
    <a href={"/checkout?productId=" + encodeURIComponent(productId)}
      className="block w-full text-center bg-violet-600 hover:bg-violet-500 text-white font-bold py-3 px-6 rounded-lg transition-colors">
      {label || "Review subscription →"}
    </a>
  );
}
