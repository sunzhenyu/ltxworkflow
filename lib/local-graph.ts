export type Family = "2.3" | "2.5";
export const examplePrompt =
  "Slow push toward the red cup. Steam rises gently. Keep the rim round, the background still and the light constant. Quiet room tone.";
type GraphNode = {
  type: string;
  title?: string;
  widgets_values: unknown[];
  widgets_values_named?: Record<string, unknown>;
};
type Graph = {
  nodes: GraphNode[];
  definitions: { subgraphs: { id: string; nodes: GraphNode[] }[] };
};
export function configure(
  input: unknown,
  family: Family,
  prompt: string,
  seconds: number,
  seed: number,
) {
  const graph = structuredClone(input) as Graph;
  const sub = graph.definitions.subgraphs[0];
  const outer = graph.nodes.find((n) => n.type === sub.id);
  const image = graph.nodes.find((n) => n.type === "LoadImage");
  const newer = family === "2.5";
  if (
    !outer ||
    !image ||
    !outer.widgets_values.includes(
      newer
        ? "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors"
        : "ltx-2.3-22b-dev-fp8.safetensors",
    ) ||
    !prompt.trim() ||
    prompt.length > 1000 ||
    ![3, 5, 7].includes(seconds) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 2147483647
  )
    throw Error("Invalid preset");
  // 2.3 stores both positional and named widgets. Keep them in sync for
  // readers that prefer named fields on import.
  if (image.widgets_values_named) image.widgets_values_named.image = "red-cup.png";
  image.widgets_values[0] = "red-cup.png";
  const settings = newer
    ? [prompt, false, seconds, 1280, 720, seed, 24]
    : [prompt, false, 1280, 720, seconds, 24, seed];
  outer.widgets_values.splice(0, settings.length, ...settings);
  if (outer.widgets_values_named) {
    Object.assign(outer.widgets_values_named, {
      value: prompt, value_1: false, value_2: 1280, value_3: 720,
      value_4: seconds, value_5: 24, noise_seed: seed,
    });
  }
  const edit = (title: string, value: unknown) => {
    const node = sub.nodes.find((n) => n.title === title);
    if (!node) throw Error("Template changed");
    node.widgets_values[0] = value;
    if (node.widgets_values_named) node.widgets_values_named.value = value;
  };
  edit("Prompt", prompt);
  edit("Duration", seconds);
  edit("Frame Rate", 24);
  edit("Boolean (Enable Prompt Enhance)", false);
  const noise = sub.nodes.find(
    (n) => n.type === "RandomNoise" && n.widgets_values[1] === "randomize",
  );
  if (!noise) throw Error("Missing seed");
  noise.widgets_values = [seed, "fixed"];
  if (noise.widgets_values_named) {
    noise.widgets_values_named.noise_seed = seed;
    noise.widgets_values_named.control_after_generate = "fixed";
  }
  return graph;
}

export const maxBytes = 4 * 1024 * 1024;
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const basename = (s: string) => s.trim().split(/[\\/]/).pop() || "";
function folder(type: string, key: string, file: string) {
  const hint = (type + " " + key).toLowerCase();
  if (/\.gguf$/i.test(file) && /clip|text|gemma/i.test(hint + file))
    return "text_encoders";
  if (/lora/.test(hint)) return "loras";
  if (/latentupscale/.test(hint)) return "latent_upscale_models";
  if (/upscale/.test(hint)) return "upscale_models";
  if (/checkpoint|ckpt/.test(hint) || /22b-dev-fp8/.test(file))
    return "checkpoints";
  if (/vae/.test(hint)) return "vae";
  if (/clip|text.encoder|textencoder/.test(hint)) return "text_encoders";
  if (/unet|diffusion/.test(hint)) return "diffusion_models";
  if (/controlnet/.test(hint)) return "controlnet";
  return "verify loader";
}
export function inspectGraph(input: unknown, inventory = "") {
  if (!object(input)) throw Error("Invalid JSON graph");
  const files = new Map<
    string,
    { name: string; dir: string; node: string; listed: boolean | null }
  >();
  const seen = new Set<string>(),
    warnings = new Set<string>();
  const list = new Set(inventory.split(/\r?\n/).map(basename).filter(Boolean));
  const ui = Array.isArray(input.nodes);
  const api = object(input.prompt) ? input.prompt : input;
  const groups =
    object(input.definitions) && Array.isArray(input.definitions.subgraphs)
      ? input.definitions.subgraphs
      : [];
  const nodes: unknown[] = ui
    ? [
        ...(input.nodes as unknown[]),
        ...groups.flatMap((g) =>
          object(g) && Array.isArray(g.nodes) ? g.nodes : [],
        ),
      ]
    : Object.values(api);
  if (!nodes.length || nodes.length > 3000) throw Error("Invalid graph size");
  for (const n of nodes) {
    if (!object(n)) throw Error("Invalid node");
    const type = ui ? n.type : n.class_type;
    if (
      typeof type !== "string" ||
      !type.trim() ||
      type.length > 160 ||
      (!ui && !object(n.inputs))
    )
      throw Error("Invalid node");
    seen.add(basename(type));
    const values = ui ? n.widgets_values : n.inputs;
    if (!object(values) && !Array.isArray(values)) continue;
    for (const [key, value] of Object.entries(values)) {
      if (
        typeof value !== "string" ||
        value.length > 512 ||
        /^(text|prompt|positive|negative|description)$/i.test(key) ||
        /^(CLIPTextEncode|CLIPTextEncodeSDXL|Note|MarkdownNote)$/i.test(type) ||
        !/(?:loader|gguf|checkpoint|lora|unet|vae|clip|controlnet|upscale)/i.test(
          type + " " + key,
        )
      )
        continue;
      const name = basename(value);
      if (!/\.(safetensors|gguf|ckpt|pt|pth|bin|onnx)$/i.test(name)) continue;
      const dir = folder(type, key, name);
      files.set(dir + "/" + name, {
        name,
        dir,
        node: basename(type),
        listed: list.size ? list.has(name) : null,
      });
    }
  }
  const names = [...files.values()].map((f) => f.name).join(" ");
  if (
    /ltx[-_]?(?:2[._]?5)|gemma[_-]?4/i.test(names) &&
    /ltx[-_]?(?:2[._]?3)|gemma[_-]?3/i.test(names)
  )
    warnings.add(
      "Mixed LTX families or encoders. Check each branch separately: 2.5 uses Gemma 4, 2.3 uses Gemma 3.",
    );
  if (/spatial-upscaler-x2-1\.0/i.test(names))
    warnings.add(
      "Legacy x2 1.0 reference. The Comfy 2.3 I2V preset uses 1.1. Match the graph exactly.",
    );
  if (/gguf/i.test(names))
    warnings.add(
      "Check ComfyUI-GGUF and its loader nodes. Renaming a file does not convert weights.",
    );
  if (
    /transformer_only/i.test(names) &&
    [...files.values()].some(
      (f) => f.dir === "checkpoints" && f.name.includes("transformer_only"),
    )
  )
    warnings.add(
      "Transformer-only weights in a checkpoint loader: verify a split loader, VAE and encoder.",
    );
  return {
    files: [...files.values()],
    nodes: [...seen],
    warnings: [...warnings],
    format: ui ? "UI" : "API",
  };
}
