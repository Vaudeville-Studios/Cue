import { brand } from "../shared/brand";
import { dlopen, ptr } from "bun:ffi";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export type Startup = {
  read: () => boolean | undefined;
  set: (enabled: boolean) => void;
};
type Entry = { read(): string | null; write(value: string | null): void };

export function loginSetting(launcher: string, entry: Entry): Startup {
  const command = '"' + launcher + '"';
  if (command.length > 260 || /["\r\n\0]/.test(launcher))
    throw Error("Invalid startup path");
  function read() {
    const current = entry.read();
    if (current === null) return false;
    return current === command ? true : undefined;
  }
  return {
    read,
    set(enabled) {
      const current = read();
      if (current === undefined)
        throw Error("Startup entry belongs to a different installation");
      if (current === enabled) return;
      entry.write(enabled ? command : null);
      if (read() !== enabled) throw Error("Could not verify startup");
    },
  };
}

// Only this installation's named Run value. Do not enumerate other login items.
export function windowsLogin(launcher: string): Startup {
  const api = dlopen("advapi32.dll", {
    RegGetValueW: {
      args: ["i64", "ptr", "ptr", "u32", "ptr", "ptr", "ptr"],
      returns: "i32",
    },
    RegSetKeyValueW: {
      args: ["i64", "ptr", "ptr", "u32", "ptr", "u32"],
      returns: "i32",
    },
    RegDeleteKeyValueW: { args: ["i64", "ptr", "ptr"], returns: "i32" },
  }).symbols;
  const user = -2147483647n; // HKEY_CURRENT_USER
  const wide = (value: string) => Buffer.from(value + "\0", "utf16le");
  const path = wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
  const name = wide(brand.login);
  return loginSetting(launcher, {
    read() {
      const size = Buffer.alloc(4),
        data = Buffer.alloc(522);
      size.writeUInt32LE(data.length);
      const result = api.RegGetValueW(
        user,
        ptr(path),
        ptr(name),
        0x10000002,
        null,
        ptr(data),
        ptr(size),
      ); // RRF_RT_REG_SZ | RRF_NOEXPAND
      if (result === 2) return null;
      const length = size.readUInt32LE();
      if (
        result !== 0 ||
        length < 2 ||
        length > data.length ||
        length % 2 ||
        data.readUInt16LE(length - 2) !== 0
      )
        throw Error("Windows startup unavailable");
      return data.toString("utf16le", 0, length - 2);
    },
    write(value) {
      const data = value === null ? null : wide(value);
      const result = data
        ? api.RegSetKeyValueW(
            user,
            ptr(path),
            ptr(name),
            1,
            ptr(data),
            data.length,
          )
        : api.RegDeleteKeyValueW(user, ptr(path), ptr(name));
      if (result !== 0) throw Error("Could not change Windows startup");
    },
  });
}

export function installedStartup(): Startup | undefined {
  if (process.platform !== "win32") return;
  const launcher = join(dirname(process.execPath), "launcher.exe");
  if (!existsSync(launcher)) return;
  try {
    return windowsLogin(launcher);
  } catch {
    return;
  }
}
