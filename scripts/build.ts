import { workerDigest } from "../src/desktop/worker-integrity";
import { workerName } from "../src/desktop/worker-name";
import { buildWorker } from "./build-worker";
import { trust } from "./build-trust";
import { prepareIcons } from "./icons";
const dev = ["dev", "build-only"].includes(process.argv[2]);
const define = trust(dev);
prepareIcons();
buildWorker();
await Bun.build({
  entrypoints: ["src/desktop/main.ts"],
  outdir: "dist",
  target: "bun",
  external: ["electrobun/*"],
  define: {
    ...define,
    WINDOWS_MENU: JSON.stringify(
      process.platform === "win32"
        ? new Bun.Transpiler({ loader: "ts", target: "bun" }).transformSync(
            await Bun.file("src/desktop/windows-menu.ts").text(),
          )
        : "",
    ),
    WORKER_SHA256: JSON.stringify(await workerDigest("dist/" + workerName)),
  },
  throw: true,
});
const result = Bun.spawnSync(
  [
    "bun",
    "run",
    "--bun",
    "electrobun",
    "build",
    dev ? "--env=dev" : "--env=stable",
  ],
  { stdout: "inherit", stderr: "inherit" },
);
if (!result.success) process.exit(1);
if (process.argv[2] === "dev")
  process.exit(
    await Bun.spawn(["bun", "run", "--bun", "electrobun", "run"], {
      stdout: "inherit",
      stderr: "inherit",
    }).exited,
  );
