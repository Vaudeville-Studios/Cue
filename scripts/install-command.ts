import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { brand } from "../src/shared/brand";

const windows = process.platform === "win32";
const mac = process.platform === "darwin";
const os = windows ? "win" : mac ? "macos" : "linux";
const root = join(
  import.meta.dir,
  "..",
  "build",
  "dev-" + os + "-" + process.arch,
);
const name = brand.name.replaceAll(" ", "") + "-dev";
const target = mac
  ? join(root, name + ".app")
  : join(root, name, "bin", windows ? "launcher.exe" : "launcher");
if (!existsSync(target))
  throw Error("Run bun run build:dev first. Missing " + target);

const bin = join(process.env.BUN_INSTALL || join(homedir(), ".bun"), "bin");
const file = join(bin, windows ? "cue.cmd" : "cue");
if (!existsSync(bin))
  throw Error("Set BUN_INSTALL to your Bun installation folder.");
if (windows && /[^\x20-\x7e]/.test(target))
  throw Error(
    "For the Windows command, use a checkout path with ASCII characters.",
  );
const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
const launcher = windows
  ? '@echo off\r\nsetlocal DisableDelayedExpansion\r\nstart "" /D "' +
    dirname(target).replaceAll("%", "%%") +
    '" "' +
    target.replaceAll("%", "%%") +
    '"\r\n'
  : "#!/bin/sh\n" +
    (mac
      ? "exec /usr/bin/open "
      : "cd " + quote(dirname(target)) + " || exit 1\nexec ") +
    quote(target) +
    "\n";
const existing = Bun.which("cue");
if (existing && existing !== file)
  throw Error("Another cue command is already installed at " + existing);
if (!existsSync(file))
  writeFileSync(file, launcher, { flag: "wx", mode: 0o755 });
else if (readFileSync(file, "utf8") !== launcher)
  throw Error("Refusing to replace a different launcher at " + file);
console.log("Desktop command installed at " + file);
if (!Bun.which("cue"))
  console.log("Add " + bin + " to your PATH, then reopen your terminal.");
