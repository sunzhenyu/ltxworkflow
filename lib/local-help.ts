// Desktop memory options. Laptop parts can differ even with the same number.
const desktop: Record<string, number[]> = {
  "3060": [8, 12],
  "3060 Ti": [8],
  "3070": [8],
  "3080": [10, 12],
  "3090": [24],
  "4060": [8],
  "4060 Ti": [8, 16],
  "4070": [12],
  "4070 Ti": [12],
  "4070 Ti SUPER": [16],
  "4080": [16],
  "4090": [24],
  "5060": [8],
  "5060 Ti": [8, 16],
  "5070": [12],
  "5070 Ti": [16],
  "5080": [16],
  "5090": [32],
};
export function cards(query: string) {
  if (/mobile|laptop/i.test(query)) return [];
  const key = query.toLowerCase().replace(/nvidia|geforce|rtx|\s|-/g, "");
  return Object.entries(desktop)
    .flatMap(([name, options]) =>
      options.map((gb) => ({ name: "RTX " + name + " · " + gb + " GB", gb })),
    )
    .filter((card) =>
      card.name
        .toLowerCase()
        .replace(/rtx|\s|·/g, "")
        .includes(key),
    );
}

const rules = [
  [
    "memory",
    /out of memory|cuda oom|\boom\b|allocation on device|cannot allocate memory/i,
    "Memory pressure",
    "Set batch to one. Reduce frames and resolution, enable CPU offload and try tiled VAE decoding if the failure happens at decode.",
    "/#vram",
  ],
  [
    "nodes",
    /missing (custom )?nodes?|node types? (?:were )?not found|unknown node|class_type|cannot import|no module named|failed to import/i,
    "Missing node or extension",
    "Read the first import error. Update ComfyUI, verify the named node with the graph author, then install only trusted extensions and restart. Check GGUF loader support.",
    "/guide",
  ],
  [
    "file",
    /value not in list|not in \[|no such file|filenotfound|missing (?:model|file)|cannot find|model not found/i,
    "File or dropdown mismatch",
    "Compare the exact basename and subfolder with the loader. Refresh the model list and reselect the file. Check x2 1.0 versus 1.1.",
    "/models#find",
  ],
  [
    "shape",
    /size mismatch|shape|mat1 and mat2|unexpected key|missing key/i,
    "Incompatible weights",
    "Check the model family and loader. Keep Gemma 3 and the separate 2.3 projection distinct from Gemma 4 with integrated 2.5 projection. Compare your graph with a stock preset.",
    "/workflows#workflow",
  ],
] as const;
export function diagnose(text: string) {
  return rules.filter(([, pattern]) => pattern.test(text));
}
