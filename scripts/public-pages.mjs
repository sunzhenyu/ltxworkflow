import { readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const privateRoutes = new Set([
  "/dashboard",
  "/sign-in",
  "/profile",
  "/checkout",
  "/success",
]);
export const pages = readdirSync("app", { recursive: true })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => /(^|\/)page\.[jt]sx?$/.test(file) && !/[\[\]@]/.test(file))
  .map(
    (file) =>
      "/" +
      file
        .split("/")
        .slice(0, -1)
        .filter((part) => !part.startsWith("("))
        .join("/"),
  )
  .filter((path) => !privateRoutes.has(path))
  .sort();

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync("lib/public-pages.json", JSON.stringify(pages, null, 2) + "\n");
}
