import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
export const metadata = {
  title: "Acceptable Use Policy",
  alternates: { canonical: "/aup" },
};
export default function Policy() {
  return (
    <>
      <header className="mx-auto max-w-6xl px-4 pt-8">
        <Nav />
      </header>
      <main className="max-w-3xl mx-auto p-6 space-y-6">
        <h1 className="text-3xl font-bold">Acceptable Use Policy</h1>
        <p>
          These rules apply to prompts, uploads, templates, generation, sharing
          and attempts to use the service. Use only material you have permission
          to use. Do not upload photos or voice recordings of other people
          without their consent.
        </p>
        <ul className="list-disc pl-6 space-y-3">
          <li>
            No pornography, nudity, explicit, sexually suggestive or other NSFW
            content.
          </li>
          <li>
            No child sexual abuse material or content depicting or exploiting
            minors, including synthetic depictions.
          </li>
          <li>
            No face swaps, face manipulation, deepfakes, impersonation,
            nonconsensual imagery or deceptive representations of real people.
          </li>
          <li>No violence or gore.</li>
          <li>No hate speech or harassment.</li>
          <li>No copyright or trademark infringement.</li>
          <li>
            No fraud, illegal activity, privacy violations or infringement of
            others’ rights.
          </li>
          <li>
            Do not evade safeguards, disguise prompts or automate attempts to
            bypass reviews.
          </li>
        </ul>
        <p>
          Online generation jobs require automated text screening with Waffo
          Prompt Sift and upstream video safety moderation via fal.ai (LTX 2.5
          and LTX 2.3), and may require pre-approved stills or manual output
          review when additional review controls are active. We investigate
          reports and may remove content or suspend accounts. Report violations
          or appeal a block at{" "}
          <a className="underline" href="/contact">
            support
          </a>{" "}
          with the job reference. Never send harmful material.
        </p>
        <Footer localOnly />
      </main>
    </>
  );
}
