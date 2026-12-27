import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  type Stats,
} from "node:fs";
import { dirname } from "node:path";

export class UnsafeStorage extends Error {
  constructor(path: string) {
    super(
      "Check " +
        path +
        ". Use a local, unlinked Cue folder and files owned by your account. Remove group and public write access on Linux and macOS.",
    );
  }
}
function owned(entry: Stats) {
  return (
    process.platform === "win32" ||
    (entry.uid === process.getuid?.() && !(entry.mode & 0o022))
  );
}
export function dataDirectory(dir: string, create = false) {
  if (create) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = lstatSync(dir);
  if (!stat.isDirectory() || !owned(stat)) throw new UnsafeStorage(dir);
}

function file(stat: Stats, path: string) {
  if (!stat.isFile() || stat.nlink !== 1 || !owned(stat))
    throw new UnsafeStorage(path);
}

export function checkDataFile(path: string) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry) file(entry, path);
  return !!entry;
}

export function readData(path: string, max: number) {
  dataDirectory(dirname(path));
  if (!checkDataFile(path)) throw Error("Missing Cue data file");
  const fd = openSync(
    path,
    constants.O_RDONLY |
      (process.platform === "win32"
        ? 0
        : constants.O_NOFOLLOW | constants.O_NONBLOCK),
  );
  try {
    const stat = fstatSync(fd);
    file(stat, path);
    if (stat.size > max) throw Error("Cue data file too large");
    const bytes = Buffer.alloc(stat.size + 1);
    let n = 0;
    while (n < bytes.length) {
      const count = readSync(fd, bytes, n, bytes.length - n, null);
      if (!count) break;
      n += count;
    }
    if (n !== stat.size) throw Error("Cue data file changed");
    return new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(0, n),
    );
  } finally {
    closeSync(fd);
  }
}

export function databasePath(path: string) {
  if (path === ":memory:") return path;
  dataDirectory(dirname(path));
  for (const suffix of ["", "-journal", "-wal", "-shm"])
    checkDataFile(path + suffix);
  return path;
}
