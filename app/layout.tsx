import type { Metadata } from "next";
import Metrics from "@/components/Metrics";
import Providers from "@/components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "LTX 2.5 & LTX 2.3 ComfyUI: Model Downloads, Workflows & JSON Checker",
  description: "Match your VRAM, download LTX 2.5 (Gemma 4, gated) or LTX 2.3 (FP8 + Gemma 3), grab the right ComfyUI workflow JSON, or check a workflow locally.",
  metadataBase: new URL("https://ltxworkflow.com"),
  alternates: { canonical: "https://ltxworkflow.com" },
  icons: {
    icon: [
      { url: "/icon", type: "image/png", sizes: "32x32" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: "/icon", type: "image/png", sizes: "32x32" }],
  },
  openGraph: {
    title: "LTX 2.5 & LTX 2.3 ComfyUI Hub — Models, Workflows & JSON Checker",
    description: "Free LTX 2.5 and LTX 2.3 model downloads, ComfyUI workflow I2V templates, and a browser-based workflow checker.",
    url: "https://ltxworkflow.com",
    siteName: "ltx workflow",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "LTX 2.5 & LTX 2.3 ComfyUI Hub — Models, Workflows & JSON Checker",
    description: "Free LTX 2.5 and LTX 2.3 model downloads, ComfyUI workflow I2V templates, and a browser-based workflow checker.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const orgSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "ltx workflow",
    "url": "https://ltxworkflow.com",
    "logo": "https://ltxworkflow.com/logo-128.png",
    "sameAs": ["https://github.com/sunzhenyu/ltxworkflow"],
    "description": "The definitive hub for LTX 2.5 and LTX 2.3 ComfyUI model downloads, workflow templates, and local JSON checks.",
  };
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "ltx workflow",
    "url": "https://ltxworkflow.com",
    "potentialAction": {
      "@type": "SearchAction",
      "target": { "@type": "EntryPoint", "urlTemplate": "https://ltxworkflow.com/models?q={search_term_string}" },
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <body className="min-h-full bg-gray-950 text-gray-100 antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }} />
        <Providers>{children}</Providers>
        <Metrics />
      </body>
    </html>
  );
}
