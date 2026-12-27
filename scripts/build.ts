import { trust } from "./build-trust";
import { renderIcon } from "../design/render-icon";
const dev = ["dev", "build-only"].includes(process.argv[2]);
const define = trust(dev);
if (!process.env.BRIDGE_URL)
  console.log("Discovery preview. No platform relay configured.");
await renderIcon();
await Bun.build({
  entrypoints: ["src/desktop/main.ts", "src/desktop/windows-menu.ts"],
  outdir: "dist",
  target: "bun",
  external: ["electrobun/*"],
  define,
  throw: true,
});
const result = Bun.spawnSync(
  ["bunx", "electrobun", "build", dev ? "--env=dev" : "--env=stable"],
  { stdout: "inherit", stderr: "inherit" },
);
if (!result.success) process.exit(1);
if (process.argv[2] === "dev")
  process.exit(
    await Bun.spawn(["bunx", "electrobun", "run"], {
      stdout: "inherit",
      stderr: "inherit",
    }).exited,
  );
