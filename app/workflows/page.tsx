import LocalExport from "@/components/LocalExport";
import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import WorkflowBuilder from "@/components/WorkflowBuilder";

export const metadata: Metadata = {
  title: "LTX 2.5 & 2.3 ComfyUI Workflows: Download T2V, I2V, HDR & ICLoRA",
  description: "Configure local LTX 2.5 and 2.3 I2V JSON or download original 2.3 graphs: Single Stage Distilled, Two Stage Distilled, ICLoRA Union Control, Motion Track, and HDR. Plus VRAM-based configurator to pick the right workflow.",
  alternates: { canonical: "https://ltxworkflow.com/workflows" },
  openGraph: {
    title: "LTX 2.5 & 2.3 ComfyUI Workflows — T2V, I2V, HDR & ICLoRA",
    description: "LTX 2.5 and 2.3 I2V presets plus original graphs: Distilled, Two-Stage, ICLoRA Union Control, Motion Track, and HDR. Drag into ComfyUI to start.",
    url: "https://ltxworkflow.com/workflows",
    type: "website",
  },
};

const workflows = [
  {
    name: "T2V / I2V Single Stage Distilled",
    file: "LTX-2.3_T2V_I2V_Single_Stage_Distilled_Full.json",
    tags: ["T2V", "I2V", "Distilled", "Beginner"],
    vram: "16GB+",
    steps: "8 steps, CFG=1",
    useCase: "Start here. Text-to-video and image-to-video in one workflow using the distilled model. Fastest generation, verify memory before running.",
  },
  {
    name: "T2V / I2V Two Stage Distilled",
    file: "LTX-2.3_T2V_I2V_Two_Stage_Distilled.json",
    tags: ["T2V", "I2V", "Distilled", "Upscaler", "High-Res"],
    vram: "16GB+",
    steps: "8 steps + upscale",
    useCase: "Two-stage pipeline: generate at low resolution then upscale 2× with the spatial upscaler. Better quality at higher resolution.",
  },
  {
    name: "ICLoRA Union Control Distilled",
    file: "LTX-2.3_ICLoRA_Union_Control_Distilled.json",
    tags: ["ICLoRA", "LoRA", "Control", "Distilled", "Advanced"],
    vram: "16GB+",
    steps: "8 steps, CFG=1",
    useCase: "Select the reference video and image. Review Canny and DepthCrafter dependencies, including first-run downloads.",
  },
  {
    name: "ICLoRA Motion Track Distilled",
    file: "LTX-2.3_ICLoRA_Motion_Track_Distilled.json",
    tags: ["ICLoRA", "LoRA", "Motion", "Distilled", "Advanced"],
    vram: "16GB+",
    steps: "8 steps, CFG=1",
    useCase: "Motion tracking with ICLoRA. Define motion trajectories to control how objects or subjects move through the generated video.",
  },
  {
    name: "ICLoRA HDR Distilled",
    file: "LTX-2.3_ICLoRA_HDR_Distilled.json",
    tags: ["ICLoRA", "HDR", "LoRA", "Distilled", "Advanced"],
    vram: "24GB+",
    steps: "8 steps, CFG=1",
    useCase: "Generate HDR video with enhanced dynamic range. Choose a source video and verify SaveVideo output settings. EXR export requires a separate writer.",
  },
];

export default function WorkflowsPage() {
  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Nav activeHref="/workflows" />

      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold">LTX 2.5 & 2.3 ComfyUI Workflow Configurator</h1>
        <p className="text-gray-400">
          Configure a local graph below or <a className="underline" href="/workflow-checker">inspect your existing JSON</a>.
        </p>
        <p className="text-xs text-gray-600">
          Available: ltx-2.3_t2v_i2v_single_stage_distilled_full.json · ltx-2.3_t2v_i2v_two_stage_distilled.json · ltx-2.3_iclora_union_control_distilled.json · ltx-2.3_iclora_motion_track_distilled.json · ltx-2.3_iclora_hdr_distilled.json
        </p>
      </div>

      <LocalExport />
      <details><summary className="text-violet-300 cursor-pointer">Advanced 2.3 planning · manual edits</summary><WorkflowBuilder /></details>

      <section className="space-y-4">
        <div className="border-t border-gray-800 pt-6">
          <h2 className="text-xl font-bold mb-1">Original 2.3 Workflow Templates</h2>
          <p className="text-gray-400 text-sm">
            Original Lightricks graphs for LTX 2.3. Memory tiers are estimates only.
            Keep GemmaAPITextEncode bypassed for local use. Review third-party nodes and downloads before running.
            Drag any <strong className="text-gray-200">.json</strong> file into ComfyUI to load it instantly.
          </p>
          <div className="flex gap-3 pt-3">
            <a href="#downloads" className="text-sm bg-violet-700 hover:bg-violet-600 text-white px-4 py-2 rounded-lg transition-colors font-medium">
              Download Workflows ↓
            </a>
            <a href="#guide" className="text-sm bg-gray-800 hover:bg-gray-700 text-gray-200 px-4 py-2 rounded-lg transition-colors font-medium">
              How to Choose ↓
            </a>
          </div>
        </div>
      </section>

      <div id="downloads" className="scroll-mt-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
        {workflows.map((w) => (
          <div key={w.file} className="bg-gray-900 rounded-xl p-5 flex flex-col gap-3">
            <div className="space-y-1">
              <h2 className="font-bold text-sm text-gray-100">{w.name}</h2>
              <p className="text-xs text-gray-400 leading-relaxed">{w.useCase}</p>
            </div>

            <div className="flex flex-wrap gap-1">
              {w.tags.map((t) => (
                <span key={t} className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded-full">{t}</span>
              ))}
              <span className="text-xs bg-gray-800 text-violet-400 px-2 py-0.5 rounded-full">{w.vram}</span>
              <span className="text-xs bg-gray-800 text-gray-500 px-2 py-0.5 rounded-full">{w.steps}</span>
            </div>

            <p className="text-xs text-amber-200">Original, unmodified. Select the input, checkpoint, Gemma, LoRA paths and output size manually. {w.file.includes("Two_Stage")?"Original x2 is 1.0, configured Comfy export uses 1.1.":w.file.includes("Single_Stage")?"References dev, full Gemma and unversioned LoRA.":"Verify custom nodes and control inputs."}</p>
            <code className="text-xs text-green-400 bg-gray-800 px-2 py-1 rounded font-mono break-all">{w.file}</code>

            <a
              href={`/example_workflows/${w.file}`}
              download
              className="text-center text-xs bg-violet-700 hover:bg-violet-600 text-white py-2 rounded-lg transition-colors font-medium"
            >
              Original JSON ↓
            </a>
          </div>
        ))}
      </div>

      <section id="guide" className="scroll-mt-8 bg-gray-900 rounded-xl p-5 space-y-4 border border-violet-800">
        <div className="flex items-center gap-2">
          <span className="text-xs bg-violet-700 text-violet-100 px-2 py-0.5 rounded-full font-medium">How to Choose</span>
          <h2 className="text-base font-bold text-gray-100">Which workflow should I use?</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { q: "First time with LTX 2.3?", a: "Single Stage Distilled", detail: "Fastest setup. Check memory first. T2V + I2V in one workflow." },
            { q: "Want higher resolution output?", a: "Two Stage Distilled", detail: "Generate at low res, then upscale 2× with the spatial upscaler model." },
            { q: "Have a LTX 2.3 LoRA?", a: "ICLoRA Union Control", detail: "Apply LoRA + control signal together. Check both video and image inputs." },
            { q: "Want to control motion paths?", a: "ICLoRA Motion Track", detail: "Draw motion trajectories to control how subjects move in the video." },
            { q: "Want HDR / cinematic dynamic range?", a: "ICLoRA HDR", detail: "Uses the HDR LoRA + Gemma 3 encoder for enhanced highlights and shadows." },
          ].map((item) => (
            <div key={item.q} className="bg-gray-800 rounded-lg px-4 py-3 space-y-1">
              <p className="text-xs text-gray-400">{item.q}</p>
              <p className="text-sm font-semibold text-violet-300">→ {item.a}</p>
              <p className="text-xs text-gray-500">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="bg-gray-900 rounded-xl p-5 space-y-2">
        <h2 className="font-bold text-sm">Custom Workflow Generator</h2>
        <p className="text-sm text-gray-400">
          Set a prompt, duration and seed for LTX 2.3 or 2.5.
        </p>
        <Link href="#workflow">
          <button className="mt-2 bg-violet-600 hover:bg-violet-500 text-white px-5 py-2 rounded-lg text-sm font-semibold transition-colors">
            Open Workflow Generator →
          </button>
        </Link>
      </div>

      <Footer localOnly />
    </main>
  );
}
