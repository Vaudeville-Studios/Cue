import { readFileSync } from "node:fs";
import { startRelay } from "../src/relay/gateway";

if (
  !readFileSync("/proc/self/mountinfo", "utf8")
    .split("\n")
    .some((line) => line.split(" ")[4] === "/data")
)
  throw Error("Cue requires a mounted /data volume");
if (process.getuid?.() === 0) throw Error("The relay cannot run as root");
process.umask(0o077);
startRelay(process.env, true);
