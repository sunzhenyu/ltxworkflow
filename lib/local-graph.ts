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
export type FileStatus = "active" | "muted" | "bypassed" | "switched_off";
export type InspectedFile = {
  name: string;
  dir: string;
  node: string;
  listed: boolean | null;
  required: boolean;
  status: FileStatus;
  reason: string | null;
};
export type InactiveNodeInfo = {
  node: string;
  status: "muted" | "bypassed";
  reason: string;
};
type LinkEdge = {
  id: string | number;
  origin_id: string | number;
  origin_slot: number;
  target_id: string | number;
  target_slot: number;
};
type NodeStatusInfo = {
  status: FileStatus;
  reason: string | null;
};
const WIDGET_TYPES = new Set(["BOOLEAN", "INT", "FLOAT", "STRING", "COMBO"]);
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const basename = (s: string) => s.trim().split(/[\\/]/).pop() || "";
const isId = (x: unknown): x is string | number =>
  typeof x === "number" || typeof x === "string";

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
  if (/modelpatch|model_patch/.test(hint)) return "model_patches";
  return "verify loader";
}

function directModeStatus(
  mode: unknown,
  prefix = "Node",
): { status: "muted" | "bypassed"; reason: string } | null {
  if (mode === 2)
    return { status: "muted", reason: `${prefix} is muted (mode 2)` };
  if (mode === 4)
    return { status: "bypassed", reason: `${prefix} is bypassed (mode 4)` };
  return null;
}

function normalizeUiLinks(rawLinks: unknown): LinkEdge[] {
  if (!Array.isArray(rawLinks)) return [];
  const edges: LinkEdge[] = [];
  for (const item of rawLinks) {
    if (
      Array.isArray(item) &&
      item.length >= 5 &&
      isId(item[0]) &&
      isId(item[1]) &&
      typeof item[2] === "number" &&
      isId(item[3]) &&
      typeof item[4] === "number"
    ) {
      edges.push({
        id: item[0],
        origin_id: item[1],
        origin_slot: item[2],
        target_id: item[3],
        target_slot: item[4],
      });
    } else if (
      object(item) &&
      isId(item.id) &&
      isId(item.origin_id) &&
      typeof item.origin_slot === "number" &&
      isId(item.target_id) &&
      typeof item.target_slot === "number"
    ) {
      edges.push({
        id: item.id,
        origin_id: item.origin_id,
        origin_slot: item.origin_slot,
        target_id: item.target_id,
        target_slot: item.target_slot,
      });
    }
  }
  return edges;
}

function readNodeBool(node: Record<string, unknown>, namedKey: string): boolean | undefined {
  if (object(node.widgets_values_named) && typeof node.widgets_values_named[namedKey] === "boolean")
    return node.widgets_values_named[namedKey] as boolean;
  if (Array.isArray(node.widgets_values) && typeof node.widgets_values[0] === "boolean")
    return node.widgets_values[0] as boolean;
  return undefined;
}

function analyzeUiScope(
  rawNodes: unknown[],
  rawLinks: unknown,
  opts?: {
    inputNodeId?: string | number;
    outputNodeId?: string | number;
    resolveBoundaryBool?: (slot: number) => boolean | undefined;
  },
) {
  const nodeById = new Map<string | number, Record<string, unknown>>();
  for (const n of rawNodes) {
    if (object(n) && isId(n.id)) nodeById.set(n.id, n);
  }
  const links = normalizeUiLinks(rawLinks);
  const linkById = new Map<string | number, LinkEdge>();
  const outgoing = new Map<string | number, LinkEdge[]>();
  for (const l of links) {
    linkById.set(l.id, l);
    const list = outgoing.get(l.origin_id);
    if (list) list.push(l);
    else outgoing.set(l.origin_id, [l]);
  }

  function resolveBoolLink(
    linkId: string | number,
    visited: Set<string | number>,
  ): boolean | undefined {
    if (visited.has(linkId)) return undefined;
    visited.add(linkId);
    const edge = linkById.get(linkId);
    if (!edge) return undefined;
    if (opts?.inputNodeId !== undefined && edge.origin_id === opts.inputNodeId) {
      return opts.resolveBoundaryBool?.(edge.origin_slot);
    }
    const origin = nodeById.get(edge.origin_id);
    if (!origin) return undefined;
    if (origin.type === "PrimitiveBoolean") {
      if (Array.isArray(origin.inputs)) {
        const originInputs = origin.inputs;
        const valueInput = originInputs.find(
          (i): i is Record<string, unknown> =>
            object(i) &&
            (i.name === "value" || originInputs.length === 1) &&
            isId(i.link),
        );
        if (valueInput && isId(valueInput.link)) {
          return resolveBoolLink(valueInput.link, visited);
        }
      }
      return readNodeBool(origin, "value");
    }
    if (origin.type === "Reroute" && Array.isArray(origin.inputs)) {
      const linked = origin.inputs.find(
        (i): i is Record<string, unknown> => object(i) && isId(i.link),
      );
      if (linked && isId(linked.link)) {
        return resolveBoolLink(linked.link, visited);
      }
    }
    return undefined;
  }

  const deadLinks = new Map<
    string | number,
    { switchValue: boolean; inactiveBranch: "on_true" | "on_false" }
  >();

  for (const n of nodeById.values()) {
    if (n.type !== "ComfySwitchNode" || n.mode === 2) continue;
    const inputs = Array.isArray(n.inputs) ? n.inputs : [];
    const switchInput = inputs.find(
      (i): i is Record<string, unknown> => object(i) && i.name === "switch",
    );
    const sw =
      switchInput && isId(switchInput.link)
        ? resolveBoolLink(switchInput.link, new Set())
        : readNodeBool(n, "switch");
    if (typeof sw !== "boolean") continue;
    const inactiveBranch = sw ? "on_false" : "on_true";
    const deadInput = inputs.find(
      (i): i is Record<string, unknown> => object(i) && i.name === inactiveBranch,
    );
    if (deadInput && isId(deadInput.link)) {
      deadLinks.set(deadInput.link, { switchValue: sw, inactiveBranch });
    }
  }

  const switchedOff = new Map<string | number, string>();
  if (deadLinks.size > 0) {
    const live = new Set<string | number>();
    if (opts?.outputNodeId !== undefined) live.add(opts.outputNodeId);
    for (const id of nodeById.keys()) {
      const outs = outgoing.get(id);
      if (!outs || outs.length === 0) live.add(id);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const l of links) {
        if (deadLinks.has(l.id)) continue;
        if (live.has(l.target_id) && !live.has(l.origin_id)) {
          live.add(l.origin_id);
          changed = true;
        }
      }
    }
    for (const id of nodeById.keys()) {
      if (live.has(id)) continue;
      const outs = outgoing.get(id);
      if (!outs || outs.length === 0) continue;
      // Verify forward reachability to at least one dead switch link
      const seenIds = new Set<string | number>([id]);
      const queue: Array<string | number> = [id];
      let deadInfo: { switchValue: boolean; inactiveBranch: "on_true" | "on_false" } | undefined;
      let isPromptEnhance = false;
      while (queue.length) {
        const cur = queue.shift()!;
        const curNode = nodeById.get(cur);
        if (curNode?.type === "TextGenerateLTX2Prompt") isPromptEnhance = true;
        for (const edge of outgoing.get(cur) ?? []) {
          const info = deadLinks.get(edge.id);
          if (info) {
            deadInfo = info;
            continue;
          }
          if (!seenIds.has(edge.target_id)) {
            seenIds.add(edge.target_id);
            queue.push(edge.target_id);
          }
        }
      }
      if (deadInfo) {
        const detail = isPromptEnhance
          ? `prompt enhance branch off; switch = ${deadInfo.switchValue}`
          : `${deadInfo.inactiveBranch} branch inactive; switch = ${deadInfo.switchValue}`;
        switchedOff.set(id, `Switched off via ComfySwitchNode (${detail})`);
      }
    }
  }

  return { resolveBoolLink, switchedOff };
}

function analyzeApiSwitchedOff(api: Record<string, unknown>) {
  const nodeEntries = Object.entries(api).filter(([, v]) => object(v)) as Array<
    [string, Record<string, unknown>]
  >;
  const nodeById = new Map<string, Record<string, unknown>>(nodeEntries);
  type ApiEdge = { id: string; origin_id: string; target_id: string; inputName: string };
  const links: ApiEdge[] = [];
  const outgoing = new Map<string, ApiEdge[]>();
  let seq = 0;

  for (const [id, n] of nodeEntries) {
    if (!object(n.inputs)) continue;
    for (const [inputName, val] of Object.entries(n.inputs)) {
      if (Array.isArray(val) && isId(val[0])) {
        const edge: ApiEdge = {
          id: `${seq++}`,
          origin_id: String(val[0]),
          target_id: id,
          inputName,
        };
        links.push(edge);
        const list = outgoing.get(edge.origin_id);
        if (list) list.push(edge);
        else outgoing.set(edge.origin_id, [edge]);
      }
    }
  }

  function resolveApiBool(val: unknown, visited: Set<string>): boolean | undefined {
    if (typeof val === "boolean") return val;
    if (!Array.isArray(val) || !isId(val[0])) return undefined;
    const originId = String(val[0]);
    if (visited.has(originId)) return undefined;
    visited.add(originId);
    const origin = nodeById.get(originId);
    if (!origin || !object(origin.inputs)) return undefined;
    if (origin.class_type === "PrimitiveBoolean") {
      return resolveApiBool(origin.inputs.value, visited);
    }
    return undefined;
  }

  const deadLinks = new Map<
    string,
    { switchValue: boolean; inactiveBranch: "on_true" | "on_false" }
  >();
  for (const [id, n] of nodeEntries) {
    if (n.class_type !== "ComfySwitchNode" || !object(n.inputs)) continue;
    const sw = resolveApiBool(n.inputs.switch, new Set());
    if (typeof sw !== "boolean") continue;
    const inactiveBranch = sw ? "on_false" : "on_true";
    for (const e of links) {
      if (e.target_id === id && e.inputName === inactiveBranch) {
        deadLinks.set(e.id, { switchValue: sw, inactiveBranch });
      }
    }
  }

  const switchedOff = new Map<string, string>();
  if (deadLinks.size === 0) return switchedOff;

  const live = new Set<string>();
  for (const id of nodeById.keys()) {
    if (!(outgoing.get(id)?.length)) live.add(id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const l of links) {
      if (deadLinks.has(l.id)) continue;
      if (live.has(l.target_id) && !live.has(l.origin_id)) {
        live.add(l.origin_id);
        changed = true;
      }
    }
  }

  for (const id of nodeById.keys()) {
    if (live.has(id)) continue;
    if (!(outgoing.get(id)?.length)) continue;
    const seenIds = new Set<string>([id]);
    const queue: string[] = [id];
    let deadInfo: { switchValue: boolean; inactiveBranch: "on_true" | "on_false" } | undefined;
    let isPromptEnhance = false;
    while (queue.length) {
      const cur = queue.shift()!;
      if (nodeById.get(cur)?.class_type === "TextGenerateLTX2Prompt") isPromptEnhance = true;
      for (const edge of outgoing.get(cur) ?? []) {
        const info = deadLinks.get(edge.id);
        if (info) {
          deadInfo = info;
          continue;
        }
        if (!seenIds.has(edge.target_id)) {
          seenIds.add(edge.target_id);
          queue.push(edge.target_id);
        }
      }
    }
    if (deadInfo) {
      const detail = isPromptEnhance
        ? `prompt enhance branch off; switch = ${deadInfo.switchValue}`
        : `${deadInfo.inactiveBranch} branch inactive; switch = ${deadInfo.switchValue}`;
      switchedOff.set(id, `Switched off via ComfySwitchNode (${detail})`);
    }
  }
  return switchedOff;
}

export function inspectGraph(input: unknown, inventory = "") {
  if (!object(input)) throw Error("Invalid JSON graph");
  const files = new Map<string, InspectedFile>();
  const seen = new Set<string>(),
    warnings = new Set<string>();
  const inactiveNodeMap = new Map<string, InactiveNodeInfo>();
  const list = new Set(inventory.split(/\r?\n/).map(basename).filter(Boolean));
  const ui = Array.isArray(input.nodes);
  const api = object(input.prompt) ? input.prompt : input;
  const groups =
    object(input.definitions) && Array.isArray(input.definitions.subgraphs)
      ? input.definitions.subgraphs
      : [];

  type TaggedNode = {
    node: unknown;
    statusInfo: NodeStatusInfo;
  };
  const taggedNodes: TaggedNode[] = [];

  if (ui) {
    const topNodes = input.nodes as unknown[];
    const topAnalysis = analyzeUiScope(topNodes, input.links);
    for (const n of topNodes) {
      let statusInfo: NodeStatusInfo = { status: "active", reason: null };
      if (object(n)) {
        const direct = directModeStatus(n.mode);
        if (direct) statusInfo = direct;
        else if (isId(n.id) && topAnalysis.switchedOff.has(n.id)) {
          statusInfo = {
            status: "switched_off",
            reason: topAnalysis.switchedOff.get(n.id)!,
          };
        }
      }
      taggedNodes.push({ node: n, statusInfo });
    }

    for (const g of groups) {
      if (!object(g) || !Array.isArray(g.nodes)) continue;
      const subId = typeof g.id === "string" ? g.id : null;
      const outerInstances = subId
        ? topNodes.filter(
            (n): n is Record<string, unknown> => object(n) && n.type === subId,
          )
        : [];
      const activeOuters = outerInstances.filter(
        (n) => n.mode !== 2 && n.mode !== 4,
      );
      let inheritedStatus: NodeStatusInfo | null = null;
      if (outerInstances.length > 0 && activeOuters.length === 0) {
        if (outerInstances.every((n) => n.mode === 2)) {
          inheritedStatus = {
            status: "muted",
            reason: "Subgraph node is muted (mode 2)",
          };
        } else if (outerInstances.every((n) => n.mode === 4)) {
          inheritedStatus = {
            status: "bypassed",
            reason: "Subgraph node is bypassed (mode 4)",
          };
        } else {
          inheritedStatus = {
            status: "bypassed",
            reason: "Subgraph node is muted or bypassed",
          };
        }
      }

      const subInputs = Array.isArray(g.inputs) ? g.inputs : [];
      const inputNodeId =
        object(g.inputNode) && isId(g.inputNode.id) ? g.inputNode.id : -10;
      const outputNodeId =
        object(g.outputNode) && isId(g.outputNode.id) ? g.outputNode.id : -20;

      const resolveBoundaryBool = (slot: number): boolean | undefined => {
        const subInput = subInputs[slot];
        if (!object(subInput) || activeOuters.length === 0) return undefined;
        const inputName = typeof subInput.name === "string" ? subInput.name : "";
        let widgetIndex = 0;
        for (let i = 0; i < slot; i++) {
          const prev = subInputs[i];
          if (object(prev) && WIDGET_TYPES.has(String(prev.type))) widgetIndex++;
        }
        const resolvedValues: boolean[] = [];
        for (const outer of activeOuters) {
          let val: boolean | undefined;
          if (Array.isArray(outer.inputs) && inputName) {
            const outerInput = outer.inputs.find(
              (inp): inp is Record<string, unknown> =>
                object(inp) && inp.name === inputName,
            );
            if (outerInput && isId(outerInput.link)) {
              val = topAnalysis.resolveBoolLink(outerInput.link, new Set());
            }
          }
          if (
            val === undefined &&
            object(outer.widgets_values_named) &&
            inputName &&
            typeof outer.widgets_values_named[inputName] === "boolean"
          ) {
            val = outer.widgets_values_named[inputName] as boolean;
          }
          if (
            val === undefined &&
            Array.isArray(outer.widgets_values) &&
            typeof outer.widgets_values[widgetIndex] === "boolean"
          ) {
            val = outer.widgets_values[widgetIndex] as boolean;
          }
          if (typeof val !== "boolean") return undefined;
          resolvedValues.push(val);
        }
        return resolvedValues.every((v) => v === resolvedValues[0])
          ? resolvedValues[0]
          : undefined;
      };

      const subAnalysis = analyzeUiScope(g.nodes, g.links, {
        inputNodeId,
        outputNodeId,
        resolveBoundaryBool,
      });

      for (const n of g.nodes) {
        let statusInfo: NodeStatusInfo = inheritedStatus ?? {
          status: "active",
          reason: null,
        };
        if (statusInfo.status === "active" && object(n)) {
          const direct = directModeStatus(n.mode);
          if (direct) statusInfo = direct;
          else if (isId(n.id) && subAnalysis.switchedOff.has(n.id)) {
            statusInfo = {
              status: "switched_off",
              reason: subAnalysis.switchedOff.get(n.id)!,
            };
          }
        }
        taggedNodes.push({ node: n, statusInfo });
      }
    }
  } else {
    const apiSwitchedOff = analyzeApiSwitchedOff(api);
    for (const [id, n] of Object.entries(api)) {
      const reason = apiSwitchedOff.get(id);
      taggedNodes.push({
        node: n,
        statusInfo: reason
          ? { status: "switched_off", reason }
          : { status: "active", reason: null },
      });
    }
  }

  if (!taggedNodes.length || taggedNodes.length > 3000)
    throw Error("Invalid graph size");

  for (const { node: n, statusInfo } of taggedNodes) {
    if (!object(n)) throw Error("Invalid node");
    const type = ui ? n.type : n.class_type;
    if (
      typeof type !== "string" ||
      !type.trim() ||
      type.length > 160 ||
      (!ui && !object(n.inputs))
    )
      throw Error("Invalid node");
    const nodeName = basename(type);
    seen.add(nodeName);
    if (statusInfo.status === "muted" || statusInfo.status === "bypassed") {
      const key = `${nodeName}:${statusInfo.status}`;
      if (!inactiveNodeMap.has(key)) {
        inactiveNodeMap.set(key, {
          node: nodeName,
          status: statusInfo.status,
          reason: statusInfo.reason ?? statusInfo.status,
        });
      }
    }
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
      const fileKey = dir + "/" + name;
      const required = statusInfo.status === "active";
      const existing = files.get(fileKey);
      // Keep active/required status if any active node references this file.
      if (existing && existing.required && !required) continue;
      files.set(fileKey, {
        name,
        dir,
        node: nodeName,
        listed: list.size ? list.has(name) : null,
        required,
        status: statusInfo.status,
        reason: statusInfo.reason,
      });
    }
  }

  const allFiles = [...files.values()];
  const requiredFiles = allFiles.filter((f) => f.required);
  const optionalFiles = allFiles.filter((f) => !f.required);
  const orderedFiles = [...requiredFiles, ...optionalFiles];

  const names = orderedFiles.map((f) => f.name).join(" ");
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
  if (/gguf/i.test(names)) {
    warnings.add(
      "Check ComfyUI-GGUF and its loader nodes. Renaming a file does not convert weights.",
    );
    if (
      orderedFiles.some(
        (f) => /\.gguf$/i.test(f.name) && !/gguf/i.test(f.node),
      )
    )
      warnings.add(
        "GGUF file referenced by a stock loader node. Install ComfyUI-GGUF and use UnetLoaderGGUF or CLIPLoaderGGUF (type: ltxv) instead of UNETLoader or CLIPLoader.",
      );
  }
  if (
    /transformer_only/i.test(names) &&
    orderedFiles.some(
      (f) => f.dir === "checkpoints" && f.name.includes("transformer_only"),
    )
  )
    warnings.add(
      "Transformer-only weights in a checkpoint loader: verify a split loader, VAE and encoder.",
    );

  return {
    files: orderedFiles,
    requiredFiles,
    optionalFiles,
    inactiveNodes: [...inactiveNodeMap.values()],
    summary: {
      total: orderedFiles.length,
      required: requiredFiles.length,
      optional: optionalFiles.length,
      inventoryProvided: list.size > 0,
      requiredListed: list.size
        ? requiredFiles.filter((f) => f.listed === true).length
        : null,
      requiredMissing: list.size
        ? requiredFiles.filter((f) => f.listed === false).length
        : null,
      optionalListed: list.size
        ? optionalFiles.filter((f) => f.listed === true).length
        : null,
    },
    nodes: [...seen],
    warnings: [...warnings],
    format: ui ? "UI" : "API",
  };
}
