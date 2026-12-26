import Link from "next/link";
import SupportEmail from "./SupportEmail";

export default function Footer({ localOnly = false }: { localOnly?: boolean }) {
  return (
    <footer className="border-t border-gray-800 pt-8 pb-4 text-sm text-gray-500 space-y-4">
      <p>
        <Link className="text-violet-300" href="/workflows">LTX 2.5 and 2.3 local workflows</Link> · <a href="/workflow-checker">Check JSON</a> · <Link href="/generate">Online video generator</Link> · <Link href="/pricing">Credits &amp; pricing</Link>
      </p>

      {/* Account, policy and local tool pages do not request third-party badges. */}
      {!localOnly && <div className="relative overflow-hidden py-4">
        <div className="flex gap-6 animate-marquee">
          <a href="https://www.producthunt.com/products/ltx-workflow" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=ltx-workflow&theme=dark" alt="Featured on Product Hunt" className="h-[54px] w-auto block" />
          </a>
          <a href="https://dev.to" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://d2fltix0v2e0sb.cloudfront.net/dev-badge.svg" alt="Listed on DEV.to" className="h-[54px] w-auto block" />
          </a>
          <a href="https://toolfame.com" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://toolfame.com/badge-light.svg" alt="Featured on ToolFame" className="h-[54px] w-auto block" />
          </a>
          <a href="https://showmebest.ai" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://showmebest.ai/badge/feature-badge-white.webp" alt="Featured on ShowMeBestAI" className="h-[54px] w-auto block" />
          </a>
          <a href="https://turbo0.com/item/ltx-workflow" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://img.turbo0.com/badge-listed-light.svg" alt="Listed on Turbo0" className="h-[54px] w-auto block" />
          </a>
          <a href="https://startupfa.me/s/ltx-workflow?utm_source=ltxworkflow.com" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://startupfa.me/badges/featured-badge.webp" alt="ltx workflow - Featured on Startup Fame" width="171" height="54" className="h-[54px] w-auto block" />
          </a>
          <a href="https://fazier.com" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=featured&theme=light" alt="Featured on Fazier" className="h-[54px] w-auto block" />
          </a>
          <a href="https://futuretools.io/" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://futuretools.io/_next/image?url=%2Flogo%402x.png&w=64&q=75&dpl=dpl_4cALsf7ySXmctGdvC7T5DdTzupW6" alt="Listed on Future Tools" className="h-[54px] w-auto block" />
          </a>
          {/* Duplicate for seamless loop */}
          <a href="https://www.producthunt.com/products/ltx-workflow" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=ltx-workflow&theme=dark" alt="Featured on Product Hunt" className="h-[54px] w-auto block" />
          </a>
          <a href="https://dev.to" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://d2fltix0v2e0sb.cloudfront.net/dev-badge.svg" alt="Listed on DEV.to" className="h-[54px] w-auto block" />
          </a>
          <a href="https://toolfame.com" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://toolfame.com/badge-light.svg" alt="Featured on ToolFame" className="h-[54px] w-auto block" />
          </a>
          <a href="https://showmebest.ai" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://showmebest.ai/badge/feature-badge-white.webp" alt="Featured on ShowMeBestAI" className="h-[54px] w-auto block" />
          </a>
          <a href="https://turbo0.com/item/ltx-workflow" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://img.turbo0.com/badge-listed-light.svg" alt="Listed on Turbo0" className="h-[54px] w-auto block" />
          </a>
          <a href="https://startupfa.me/s/ltx-workflow?utm_source=ltxworkflow.com" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://startupfa.me/badges/featured-badge.webp" alt="ltx workflow - Featured on Startup Fame" width="171" height="54" className="h-[54px] w-auto block" />
          </a>
          <a href="https://fazier.com" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://fazier.com/api/v1//public/badges/launch_badges.svg?badge_type=featured&theme=light" alt="Featured on Fazier" className="h-[54px] w-auto block" />
          </a>
          <a href="https://futuretools.io/" target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
            <img src="https://futuretools.io/_next/image?url=%2Flogo%402x.png&w=64&q=75&dpl=dpl_4cALsf7ySXmctGdvC7T5DdTzupW6" alt="Listed on Future Tools" className="h-[54px] w-auto block" />
          </a>
        </div>
      </div>}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
        <Link href="/contact" className="hover:text-gray-400 transition-colors">Contact</Link>
        <Link href="/feedback" className="hover:text-gray-400 transition-colors">Feedback</Link>
        <Link href="/changelog" className="hover:text-gray-400 transition-colors">Changelog</Link>
        <Link href="/privacy" className="hover:text-gray-400 transition-colors">Privacy Policy</Link>
        <Link className="text-violet-300" href="/aup">Acceptable Use Policy</Link>
        <Link href="/terms" className="hover:text-gray-400 transition-colors">Terms of Service</Link>
      </div>

      <p className="text-xs text-gray-500 leading-relaxed">
        ltx workflow — Independent service using third-party AI video models (LTX 2.5 and LTX 2.3 via fal.ai) for online generation. Not affiliated with, sponsored, or endorsed by Lightricks. Local ComfyUI tools are free on your own hardware. Support &amp; refund requests:{" "}
        <SupportEmail />
      </p>
    </footer>
  );
}
