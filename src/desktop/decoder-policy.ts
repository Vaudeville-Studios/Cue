import { restrictLinuxDecoder } from "./decoder-linux";
import { dlopen, ptr } from "bun:ffi";

// Apply only inside the disposable decoder, before reading engine data.
export function confineDecoder() {
  if (process.platform === "linux") return restrictLinuxDecoder();
  // macOS gets the separate process and bounded IPC only at this stage.
  if (process.platform === "darwin") return;
  if (process.platform !== "win32") throw Error("Unsupported decoder policy");
  const kernel = dlopen("kernel32.dll", {
    CreateJobObjectW: { args: ["ptr", "ptr"], returns: "ptr" },
    SetInformationJobObject: {
      args: ["ptr", "u32", "ptr", "u32"],
      returns: "i32",
    },
    AssignProcessToJobObject: { args: ["ptr", "ptr"], returns: "i32" },
    CloseHandle: { args: ["ptr"], returns: "i32" },
    GetCurrentProcess: { args: [], returns: "ptr" },
  }).symbols;
  // JOBOBJECT_BASIC_LIMIT_INFORMATION, 64-bit ABI.
  const limits = Buffer.alloc(64);
  limits.writeUInt32LE(0x08, 16); // JOB_OBJECT_LIMIT_ACTIVE_PROCESS
  limits.writeUInt32LE(1, 40);
  const job = kernel.CreateJobObjectW(null, null);
  if (
    !job ||
    !kernel.SetInformationJobObject(job, 2, ptr(limits), limits.length) ||
    !kernel.AssignProcessToJobObject(job, kernel.GetCurrentProcess()) ||
    !kernel.CloseHandle(job)
  )
    throw Error("Could not restrict decoder process count");
}
