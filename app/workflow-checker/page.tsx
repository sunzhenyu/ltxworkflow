import ErrorHelp from "@/components/ErrorHelp";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import Checker from "./Checker";
export const metadata = {
  title: "ComfyUI Workflow Checker · Local JSON inspection",
  description:
    "Inspect UI and API workflows for model references, version conflicts and loader paths in your browser.",
  alternates: { canonical: "/workflow-checker" },
};
export default function Page() {
  return (
    <>
      <header className="mx-auto max-w-6xl px-4 pt-8">
        <Nav activeHref="/workflow-checker" />
      </header>
      <main className="max-w-5xl mx-auto p-5 space-y-6">
        <h1 className="text-3xl font-bold">ComfyUI Workflow Checker</h1>
        <p>
          Check a UI or API graph in this tab. No upload, execution or disk
          scan. Only open trusted graphs in ComfyUI. Remove secrets before
          sharing files.
        </p>
        <ErrorHelp />
        <Checker />
        <a href="/workflows" className="text-violet-300">
          Browse local workflows →
        </a>
        <Footer localOnly />
      </main>
    </>
  );
}
