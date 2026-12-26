import { brand } from "../shared/brand"; // Opt-in Windows login launch. Only the installed app's own per-user entry is editable.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export type Startup = { read: () => boolean; set: (enabled: boolean) => void };
type Registry = (args: string[]) => string;
export function loginSetting(launcher: string, run: Registry): Startup {
  const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
  const name = brand.login;
  const command = '"' + launcher + '"';
  if (command.length > 260 || /["\r\n]/.test(launcher))
    throw Error("Invalid startup path");
  function read() {
    const row = run(["query", key])
      .split(/\r?\n/)
      .find((s) =>
        s
          .trimStart()
          .toLowerCase()
          .startsWith(name.toLowerCase() + " "),
      );
    if (!row) return false;
    const data = row.trim().split(/\s+REG_SZ\s+/i);
    if (data[0]?.toLowerCase() !== name.toLowerCase() || data[1] !== command)
      throw Error("Startup entry belongs to a different installation");
    return true;
  }
  return {
    read,
    set(enabled) {
      if (read() !== enabled) {
        run(
          enabled
            ? ["add", key, "/v", name, "/t", "REG_SZ", "/d", command, "/f"]
            : ["delete", key, "/v", name, "/f"],
        );
        if (read() !== enabled) throw Error("Could not verify startup");
      }
    },
  };
}
export function installedStartup(): Startup | undefined {
  if (process.platform !== "win32" || !process.env.SystemRoot) return;
  const launcher = join(dirname(process.execPath), "launcher.exe");
  if (!existsSync(launcher)) return;
  const reg = join(process.env.SystemRoot, "System32", "reg.exe");
  try {
    return loginSetting(launcher, (args) => {
      const result = spawnSync(reg, args, {
        windowsHide: true,
        encoding: "utf8",
        timeout: 3000,
        maxBuffer: 262144,
      });
      if (result.status !== 0) throw Error("Windows startup unavailable");
      return result.stdout;
    });
  } catch {
    return;
  }
}
