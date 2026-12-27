import { dlopen, ptr, read, type Pointer } from "bun:ffi";
import { join } from "node:path";
import { copyFileSync, constants } from "node:fs";

const wide = (s: string) => Buffer.from(s + "\0", "utf16le");

// The bootstrap exits with the child. Its handle table owns the job.
export function launchContainer(id: string, mode: string) {
  const k = dlopen("kernel32.dll", {
    GetLastError: { args: [], returns: "u32" },
    GetStdHandle: { args: ["i32"], returns: "ptr" },
    SetHandleInformation: { args: ["ptr", "u32", "u32"], returns: "i32" },
    InitializeProcThreadAttributeList: {
      args: ["ptr", "u32", "u32", "ptr"],
      returns: "i32",
    },
    UpdateProcThreadAttribute: {
      args: ["ptr", "u32", "usize", "ptr", "usize", "ptr", "ptr"],
      returns: "i32",
    },
    CreateProcessW: {
      args: [
        "ptr",
        "ptr",
        "ptr",
        "ptr",
        "i32",
        "u32",
        "ptr",
        "ptr",
        "ptr",
        "ptr",
      ],
      returns: "i32",
    },
    CreateJobObjectW: { args: ["ptr", "ptr"], returns: "ptr" },
    SetInformationJobObject: {
      args: ["ptr", "u32", "ptr", "u32"],
      returns: "i32",
    },
    WaitForSingleObject: { args: ["ptr", "u32"], returns: "u32" },
    GetExitCodeProcess: { args: ["ptr", "ptr"], returns: "i32" },
  }).symbols;
  const user = dlopen("userenv.dll", {
    GetAppContainerFolderPath: { args: ["ptr", "ptr"], returns: "i32" },
    DeriveAppContainerSidFromAppContainerName: {
      args: ["ptr", "ptr"],
      returns: "i32",
    },
  }).symbols;
  const check = (ok: unknown, action: string) => {
    if (!ok) throw Error(action + " failed: " + k.GetLastError());
  };
  const caps = Buffer.alloc(24);
  if (!/^cue\.worker\.[0-9a-f-]{36}$/.test(id) || !/^[a-z]+$/.test(mode))
    throw Error("Invalid launch");
  const name = wide(id);
  check(
    user.DeriveAppContainerSidFromAppContainerName(ptr(name), ptr(caps)) === 0,
    "SID",
  );
  const sid = Number(caps.readBigUInt64LE()) as Pointer;
  const { ConvertSidToStringSidW } = dlopen("advapi32.dll", {
    ConvertSidToStringSidW: { args: ["ptr", "ptr"], returns: "i32" },
  }).symbols;
  const buf = Buffer.alloc(8);
  check(ConvertSidToStringSidW(sid, ptr(buf)), "print SID");
  check(
    user.GetAppContainerFolderPath(
      Number(buf.readBigUInt64LE()) as Pointer,
      ptr(buf),
    ) === 0,
    "folder",
  );
  const basePtr = Number(buf.readBigUInt64LE()) as Pointer;
  let base = "";
  for (let offset = 0; offset < 65536; offset += 2) {
    const u = read.u16(basePtr, offset);
    if (!u) break;
    base += String.fromCharCode(u);
  }
  if (!base || base.length >= 32767) throw Error("Invalid profile path");
  const executable = join(base, "worker.exe");
  copyFileSync(process.execPath, executable, constants.COPYFILE_EXCL);
  const job = k.CreateJobObjectW(null, null);
  const limits = Buffer.alloc(144);
  limits.writeUInt32LE(0x2108, 16); // KILL_ON_JOB_CLOSE, PROCESS_MEMORY, ACTIVE_PROCESS
  limits.writeBigUInt64LE(512n * 1024n * 1024n, 112);
  limits.writeUInt32LE(1, 40);
  check(
    job && k.SetInformationJobObject(job, 9, ptr(limits), limits.length),
    "job",
  );
  const handles = Buffer.alloc(24);
  const si = Buffer.alloc(112);
  si.writeUInt32LE(si.length);
  si.writeUInt32LE(0x100, 60); // STARTF_USESTDHANDLES
  for (let n = 0; n < 3; n++) {
    const handle = k.GetStdHandle(-10 - n);
    check(handle && k.SetHandleInformation(handle, 1, 1), "stdio " + n);
    handles.writeBigUInt64LE(BigInt(handle!), 8 * n);
  }
  handles.copy(si, 80);
  const size = Buffer.alloc(8);
  k.InitializeProcThreadAttributeList(null, 4, 0, ptr(size));
  const list = Buffer.alloc(Number(size.readBigUInt64LE()));
  check(
    k.InitializeProcThreadAttributeList(ptr(list), 4, 0, ptr(size)),
    "attributes",
  );
  const jobs = Buffer.alloc(8);
  jobs.writeBigUInt64LE(BigInt(job!));
  const denyChildren = Buffer.from([1, 0, 0, 0]);
  for (const [id, value] of [
    [0x20002, handles],
    [0x20009, caps],
    [0x2000d, jobs],
    [0x2000e, denyChildren],
  ] as const)
    check(
      k.UpdateProcThreadAttribute(
        ptr(list),
        0,
        id,
        ptr(value),
        value.length,
        null,
        null,
      ),
      "attribute " + id,
    );
  si.writeBigUInt64LE(BigInt(ptr(list)), 104);
  const filename = wide(executable),
    directory = wide(base);
  const cmd = wide('"' + executable + '" --contained ' + mode);
  const result = Buffer.alloc(24);
  check(
    k.CreateProcessW(
      ptr(filename),
      ptr(cmd),
      null,
      null,
      1,
      0x00080000,
      null,
      ptr(directory),
      ptr(si),
      ptr(result),
    ),
    "launch",
  );
  const child = Number(result.readBigUInt64LE()) as Pointer;
  check(k.WaitForSingleObject(child, 0xffffffff) === 0, "wait");
  const code = Buffer.alloc(4);
  check(k.GetExitCodeProcess(child, ptr(code)), "exit");
  process.exit(code.readUInt32LE());
}
