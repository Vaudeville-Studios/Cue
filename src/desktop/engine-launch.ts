// Local-only launchers. Never accept paths, arguments or environment from a caller.
import { spawn } from "node:child_process";
import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import { endpoint } from "./loopback";
import { catalog, type Engine } from "../shared/catalog";

export type Launcher = {
  available: (engine: Engine) => boolean;
  start: (engine: Engine) => void;
  close: () => void;
};

export function enginePrograms(
  platform: NodeJS.Platform,
  home: string,
  local?: string,
): Partial<Record<Engine, string>> {
  if (platform === "win32")
    return {
      lmstudio: win32.join(home, ".lmstudio", "bin", "lms.exe"),
      ollama:
        local && /^[a-z]:[\\/]/i.test(local)
          ? win32.join(local, "Programs", "Ollama", "ollama.exe")
          : undefined,
    };
  if (platform !== "darwin" && platform !== "linux") return {};
  return {
    lmstudio: posix.join(home, ".lmstudio", "bin", "lms"),
    ollama:
      platform === "darwin"
        ? "/Applications/Ollama.app/Contents/Resources/ollama"
        : "/usr/local/bin/ollama",
  };
}
export function installedEngines(launcherMs: number): Launcher {
  const programs = enginePrograms(
    process.platform,
    homedir(),
    process.env.LOCALAPPDATA,
  );
  const running = new Map<Engine, ReturnType<typeof spawn>>();
  const available = (name: Engine) => {
    const file = programs[name];
    try {
      return (
        !!file &&
        !running.has(name) &&
        !!lstatSync(file, { throwIfNoEntry: false })?.isFile()
      );
    } catch {
      return false;
    }
  };
  return {
    available,
    start(name) {
      const file = programs[name];
      const port = catalog[name]?.port;
      if (!file || !port || !available(name)) throw Error("Engine unavailable");
      const url = new URL(endpoint(port));
      const args =
        name === "ollama"
          ? ["serve"]
          : ["server", "start", "--bind", url.hostname, "--port", url.port];
      const env: NodeJS.ProcessEnv = {};
      for (const key of [
        "HOME",
        "USER",
        "XDG_CACHE_HOME",
        "XDG_CONFIG_HOME",
        "TMPDIR",
        "SystemRoot",
        "PATH",
        "APPDATA",
        "LOCALAPPDATA",
        "TEMP",
        "TMP",
        "USERPROFILE",
        "PROGRAMDATA",
        "ProgramFiles",
        "OLLAMA_MODELS",
        "CUDA_VISIBLE_DEVICES",
      ]) {
        if (process.env[key]) env[key] = process.env[key];
      }
      if (name === "ollama") {
        env.OLLAMA_HOST = url.host;
        env.OLLAMA_NO_CLOUD = "1";
      }
      const child = spawn(file, args, {
        env,
        windowsHide: true,
        stdio: "ignore",
        shell: false,
      });
      running.set(name, child);
      const timeout =
        name === "lmstudio"
          ? setTimeout(() => child.kill(), launcherMs)
          : undefined;
      const done = () => {
        clearTimeout(timeout);
        if (running.get(name) === child) running.delete(name);
      };
      child.once("error", done);
      child.once("exit", done);
    },
    close() {
      for (const child of running.values()) child.kill();
    },
  };
}
