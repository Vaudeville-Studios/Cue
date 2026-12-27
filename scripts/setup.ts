const args = [process.execPath, "install", "--production", "--frozen-lockfile"];
if (process.platform !== "win32") args.push("--omit=optional");
const result = Bun.spawnSync(args, { stdout: "inherit", stderr: "inherit" });
if (!result.success) process.exit(1);
