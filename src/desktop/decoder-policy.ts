import { restrictLinuxDecoder } from "./decoder-linux";
import { dlopen, ptr } from "bun:ffi";

// Only inside the disposable process, before any input is decoded.
export function confineDecoder() {
  if (process.platform === "linux") return restrictLinuxDecoder();
  if (process.platform === "win32") {
    const { GetTokenInformation } = dlopen("advapi32.dll", {
      GetTokenInformation: {
        args: ["i64", "i32", "ptr", "u32", "ptr"],
        returns: "i32",
      },
    }).symbols;
    // GetCurrentProcessToken(), TokenIsAppContainer, TokenCapabilities.
    const size = Buffer.alloc(4),
      value = Buffer.alloc(16);
    for (const [query, expected] of [
      [29, 1],
      [30, 0],
    ]) {
      if (
        !GetTokenInformation(-4n, query, ptr(value), value.length, ptr(size)) ||
        value.readUInt32LE() !== expected
      )
        throw Error("Worker outside its AppContainer");
    }
    return;
  }
  if (process.platform === "darwin") {
    const { setrlimit } = dlopen("/usr/lib/libSystem.B.dylib", {
      setrlimit: { args: ["i32", "ptr"], returns: "i32" },
    }).symbols;
    const zero = Buffer.alloc(16);
    if (setrlimit(7, ptr(zero)) !== 0)
      throw Error("Cannot restrict worker subprocesses"); // RLIMIT_NPROC
    const { sandbox_check } = dlopen("/usr/lib/libsandbox.1.dylib", {
      sandbox_check: { args: ["i32", "ptr", "i32"], returns: "i32" },
    }).symbols;
    if (sandbox_check(process.pid, null, 0) !== 1)
      throw Error("Worker outside App Sandbox");
    return;
  }
  throw Error("Unsupported worker platform");
}
