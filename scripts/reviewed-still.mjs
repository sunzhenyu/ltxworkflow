// Offline utility for a reviewer. This never uploads or approves an image.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";

const path = process.argv[2];
if (!path || !statSync(path).isFile() || statSync(path).size > 2097152)
  throw Error("Supply one reviewed JPEG or PNG up to 2 MiB.");
const file = readFileSync(path);
const header = file.subarray(0, 8).toString("hex");
const png = header === "89504e470d0a1a0a";
if ((!png && !header.startsWith("ffd8ff")) || (png && file.includes("acTL")))
  throw Error("Expected a still JPEG or PNG.");
const uri =
  "data:image/" + (png ? "png" : "jpeg") + ";base64," + file.toString("base64");
console.log(createHash("sha256").update(uri).digest("hex"));
