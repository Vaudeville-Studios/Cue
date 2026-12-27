import { dlopen, ptr, type Pointer } from "bun:ffi";
import { setTimeout as delay } from "node:timers/promises";

export function workerProfile() {
  if (process.platform !== "win32") return;
  const { CreateAppContainerProfile, DeleteAppContainerProfile } = dlopen(
    "userenv.dll",
    {
      CreateAppContainerProfile: {
        args: ["ptr", "ptr", "ptr", "ptr", "u32", "ptr"],
        returns: "i32",
      },
      DeleteAppContainerProfile: { args: ["ptr"], returns: "i32" },
    },
  ).symbols;
  const { FreeSid } = dlopen("advapi32.dll", {
    FreeSid: { args: ["ptr"], returns: "ptr" },
  }).symbols;
  const id = "cue.worker." + crypto.randomUUID();
  const name = Buffer.from(id + "\0", "utf16le");
  const sid = Buffer.alloc(8);
  if (
    CreateAppContainerProfile(
      ptr(name),
      ptr(name),
      ptr(name),
      null,
      0,
      ptr(sid),
    ) !== 0
  )
    throw Error("Could not create worker profile");
  FreeSid(Number(sid.readBigUInt64LE()) as Pointer);
  return {
    id,
    async dispose() {
      for (let i = 0; i < 5; i++) {
        if (DeleteAppContainerProfile(ptr(name)) === 0) return;
        await delay(50);
      }
      throw Error("Could not remove worker profile");
    },
  };
}
