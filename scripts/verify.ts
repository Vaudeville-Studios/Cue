import { buildWorker } from "./build-worker";
// Keep authored sources bounded and visual styling in one token sheet.
import { Glob } from "bun";
const failures: string[] = [];
for await (const path of new Glob("**/*.{ts,css,html}").scan({
  onlyFiles: true,
})) {
  if (/^(sdk[\\/]dist|node_modules|artifacts|dist|build)[\\/]/.test(path))
    continue;
  const source = await Bun.file(path).text();
  if (source.trimEnd().split("\n").length > 500)
    failures.push(path + " exceeds 500 lines");
  if (
    path.endsWith(".css") &&
    path.replaceAll("\\", "/") !== "branding/theme.css" &&
    /(?:#[a-f\d]{3,8}\b|\b(?:rgb|hsl)a?\()/i.test(source)
  )
    failures.push(path + " contains raw colors");
  if (path.endsWith(".html") && /\sstyle\s*=/i.test(source))
    failures.push(path + " contains inline styles");
}
if (failures.length) throw Error(failures.join("\n"));

buildWorker();
