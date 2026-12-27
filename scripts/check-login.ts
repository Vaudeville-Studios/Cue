import { dlopen, ptr } from "bun:ffi";
import { strict as assert } from "node:assert";
import { windowsLogin } from "../src/desktop/startup";

if (
  process.platform !== "win32" ||
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.RUNNER_ENVIRONMENT !== "github-hosted"
)
  throw Error("Requires disposable Windows runner");

// Remap HKCU in this process before invoking any login code.
const api = dlopen("advapi32.dll", {
  RegCreateKeyExW: {
    args: ["i64", "ptr", "u32", "ptr", "u32", "u32", "ptr", "ptr", "ptr"],
    returns: "i32",
  },
  RegOverridePredefKey: { args: ["i64", "i64"], returns: "i32" },
  RegCloseKey: { args: ["i64"], returns: "i32" },
  RegDeleteTreeW: { args: ["i64", "ptr"], returns: "i32" },
}).symbols;
const user = -2147483647n;
const scratch = Buffer.from(
  "Software\\CueFixture-" + crypto.randomUUID() + "\0",
  "utf16le",
);
const handle = Buffer.alloc(8),
  created = Buffer.alloc(4);
assert.equal(
  api.RegCreateKeyExW(
    user,
    ptr(scratch),
    0,
    null,
    0,
    0x2001f,
    null,
    ptr(handle),
    ptr(created),
  ),
  0,
);
assert.equal(created.readUInt32LE(), 1);
const root = handle.readBigInt64LE();
try {
  assert.equal(api.RegOverridePredefKey(user, root), 0);
  const login = windowsLogin("C:\\Cue 試験\\launcher.exe");
  assert.equal(login.read(), false);
  login.set(true);
  assert.equal(login.read(), true);
  const other = windowsLogin("D:\\Other\\launcher.exe");
  assert.equal(other.read(), undefined);
  assert.throws(() => other.set(false));
  login.set(false);
  assert.equal(login.read(), false);
} finally {
  assert.equal(api.RegOverridePredefKey(user, 0n), 0);
  assert.equal(api.RegCloseKey(root), 0);
  assert.equal(api.RegDeleteTreeW(user, ptr(scratch)), 0);
}
