import { origin } from "./protocol";
import { copyFileSync } from "node:fs";
const url = process.env.BRIDGE_URL ? origin(process.env.BRIDGE_URL) : "";
const result = Bun.spawnSync(
  [
    process.execPath,
    "build",
    "desktop.ts",
    "--compile",
    "--no-compile-autoload-dotenv",
    "--no-compile-autoload-bunfig",
    "--windows-title=Cue",
    "--windows-version=0.1.0.0",
    "--define",
    "RELAY_ORIGIN=" + JSON.stringify(url),
    "--outfile",
    "dist/Cue.exe",
  ],
  { stdout: "inherit", stderr: "inherit" },
);
if (!result.success) throw Error("Packaging failed");
for (const file of ["LICENSE", "Install.ps1"])
  copyFileSync(file, "dist/" + file);
console.log(
  url ||
    "Discovery only. Set BRIDGE_URL to an HTTPS origin before building for a platform.",
);
