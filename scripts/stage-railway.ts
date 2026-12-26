import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
mkdirSync("dist", { recursive: true });
const dir = mkdtempSync("dist/railway-");
for (const name of ["relay", "cleanup"]) {
  const outdir = join(dir, name);
  if (name === "cleanup") {
    mkdirSync(outdir, { recursive: true });
    writeFileSync(
      join(outdir, "railway.json"),
      JSON.stringify({
        deploy: { cronSchedule: "*/15 * * * *", restartPolicyType: "NEVER" },
      }),
    );
  }
  const result = await Bun.build({
    entrypoints: [
      name === "relay" ? "scripts/railway.ts" : "scripts/cleanup.ts",
    ],
    target: "bun",
    outdir,
    naming: "main.js",
  });
  if (!result.success) throw new AggregateError(result.logs);
  writeFileSync(
    join(outdir, "Dockerfile"),
    [
      "FROM oven/bun:1.4.2@sha256:9114c058aeae42162ee16dd5084b95fe9473970bb6bcb5b232ab1630f0546895",
      "WORKDIR /app",
      "COPY main.js ./",
      ...(name === "relay"
        ? [
            "RUN command -v setpriv && id bun",
            "USER root",
            'ENTRYPOINT ["sh","-ec","chown bun:bun /data && chmod 700 /data && exec setpriv --reuid=bun --regid=bun --clear-groups --no-new-privs -- bun --no-env-file main.js"]',
          ]
        : ["USER bun"]),
      'CMD ["bun", "--no-env-file", "main.js"]',
      "",
    ].join("\n"),
  );
}
console.log(dir);
