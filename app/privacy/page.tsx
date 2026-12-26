import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Privacy Policy — ltx workflow",
  description:
    "Privacy policy for ltxworkflow.com. How we collect, use, and protect your data.",
  alternates: { canonical: "https://ltxworkflow.com/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <header className="mx-auto max-w-6xl px-4 pt-8">
        <Nav />
      </header>
      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        <section className="space-y-4">
          <h1 className="text-3xl font-extrabold">Privacy Policy</h1>
          <p className="text-sm text-gray-500">
            Last updated: December 26, 2026
          </p>

          <div className="prose prose-invert prose-sm max-w-none space-y-6">
            <section>
              <h2 className="text-xl font-bold text-gray-100">
                Information We Collect
              </h2>
              <p className="text-gray-400">
                When you use ltxworkflow.com, we may collect:
              </p>
              <ul className="text-gray-400 space-y-1">
                <li>
                  Account information (email, name) when you sign in via Google
                  OAuth or email/password
                </li>
                <li>
                  Workflow data you save to the cloud (stored in Supabase)
                </li>
                <li>
                  Optional Google Analytics records page views, feature use,
                  workflow check counts and voluntary run outcomes. The checker
                  processes files and inventory in this tab. We do not send
                  their contents, file paths or prompts to analytics.
                </li>
                <li>Cookies for authentication and preferences</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-100">
                How We Use Your Information
              </h2>
              <ul className="text-gray-400 space-y-1">
                <li>To provide and improve our services</li>
                <li>To authenticate your account and save your workflows</li>
                <li>To analyze site usage and optimize user experience</li>
                <li>
                  To screen requests, deliver paid services, prevent abuse and
                  resolve billing disputes
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-100">
                Third-Party Services
              </h2>
              <p className="text-gray-400">
                We use the following third-party services:
              </p>
              <ul className="text-gray-400 space-y-1">
                <li>
                  <strong className="text-gray-300">Google OAuth</strong> — for
                  authentication
                </li>
                <li>
                  <strong className="text-gray-300">Supabase</strong> — for
                  cloud workflow storage
                </li>
                <li>
                  <strong className="text-gray-300">Google Analytics</strong> —
                  for usage analytics
                </li>
                <li>
                  Google AdSense may serve ads on public model, guide and blog
                  pages.
                </li>
                <li>
                  For Waffo Pancake purchases we share your email, pack and
                  order reference with Waffo. We keep payment references and
                  credit records for delivery, disputes and refunds. Waffo
                  Prompt Sift screens all generation prompts, including those
                  funded by Creem, when Waffo production sales or generation is
                  enabled. We record the verdict and request ID. When manual
                  output review is active, authorized reviewers inspect the
                  output and record their decision before delivery.
                </li>
                <li>
                  When billing is available, Creem processes checkout, payments,
                  subscriptions and wallet records using your email and account
                  identifier. We store checkout references, the pack price and
                  amount, any delayed-use acknowledgment, and delivery
                  references to check purchases and handle support. Enter
                  payment details directly with your selected payment provider.
                </li>
                <li>
                  When online generation is available, our server validates the
                  uploaded JPEG or PNG image (and checks approved file hashes
                  when pre-approved still mode is active). For Creem-funded
                  jobs, Creem screens the actual text prompt with account and
                  job identifiers. We send the validated still, prompt and
                  settings to fal.ai (LTX 2.5 and LTX 2.3) for video processing
                  with upstream safety moderation after authorization. Filters
                  can miss harmful material. Do not upload sensitive
                  information.
                </li>
                <li>
                  Supabase stores account and wallet links, generation history
                  including prompts, references, charges and result links, and
                  restricted billing event records. This tab stores a pending
                  job identifier to protect retries. Earlier uploads may have
                  publicly accessible links. Treat all media URLs as private. We
                  retain history for account access and billing records for
                  support, dispute and legal needs. Ask support about access or
                  deletion. Payment records may need to be retained.
                </li>
                <li>Online prompt enhancement and suggestions are disabled.</li>
              </ul>
              <p className="text-gray-400">
                These services have their own privacy policies. We do not
                control their data practices.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-100">Data Security</h2>
              <p className="text-gray-400">
                We use industry-standard security measures to protect your data.
                However, no method of transmission over the internet is 100%
                secure. We cannot guarantee absolute security.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-100">Your Rights</h2>
              <p className="text-gray-400">You have the right to:</p>
              <ul className="text-gray-400 space-y-1">
                <li>Access your personal data</li>
                <li>Request deletion of your account and data</li>
                <li>
                  Enable or disable usage analytics at the bottom of the page.
                  Checkout drafts keep text and settings in this tab for
                  restoration within 30 minutes.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-gray-100">Contact</h2>
              <p className="text-gray-400">
                For privacy-related questions, contact us via the{" "}
                <a
                  href="/feedback"
                  className="text-violet-400 hover:text-violet-300 underline"
                >
                  Feedback
                </a>{" "}
                page.
              </p>
            </section>
          </div>
        </section>

        <Footer localOnly />
      </main>
    </>
  );
}
