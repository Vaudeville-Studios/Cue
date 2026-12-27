import { test, expect } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture } from "../scripts/fixture";
import { trenchcoat } from "../scripts/trenchcoat";
import { cueService } from "../src/desktop/service";
import { terminal } from "../src/cli/terminal";
import { gateway } from "../src/relay/gateway";
import { adapters } from "./test-engines";
import { management, generation, comparison } from "../sdk/src/index";

for (const ending of ["revoke", "reset", "retry reset"])
  test(
    "private terminal pairing, real loopback engine, stop, remembered restart and " +
      ending,
    async () => {
      const temp = mkdtempSync(join(tmpdir(), "cue-terminal-"));
      const auth = fixture(),
        fake = trenchcoat(),
        account = "a".repeat(64);
      const g = gateway(":memory:", "RoleCall", auth.trust, 0, {
        privateMode: true,
      });
      const admin = management(auth.options(auth.management, () => g.url));
      const engine = adapters();
      let secret = "synthetic-key",
        data: string | null = null;
      let login = true,
        fail = ending === "retry reset";
      let profiles: string | null = JSON.stringify([
        { engine: "ollama", port: fake.server.port },
      ]);
      await engine.local.restore({
        load: async () => profiles,
        store: async (next) => {
          if (fail && next === null)
            throw Error("Fixture credential store unavailable");
          profiles = next;
        },
      });
      const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const launch = () =>
        cueService(
          g.url,
          {
            load: async () => data,
            store: async (v) => {
              data = v;
            },
          },
          engine,
          {
            startup: {
              read: () => login,
              set: (v) => {
                login = v;
              },
            },
            preferencesDir: join(temp, "choices"),
            signingOrigin: auth.trust.origin,
            generationKey: auth.trust.generation,
            inventoryPin: keys.publicKey
              .export({ type: "spki", format: "der" })
              .toString("base64"),
          },
        );
      let service = await launch();
      const command = () => terminal(service, async () => secret);
      let run = command();
      async function online() {
        for (let i = 0; i < 150; i++) {
          if (service.snapshot().state === "Online") return;
          await Bun.sleep(20);
        }
        throw Error("Terminal failed to connect");
      }
      try {
        const name = "ollama/" + fake.model;
        expect(
          await run("configure ollama " + fake.server.port + " key"),
        ).toContain(name);
        expect(await run("scan")).not.toContain(secret);
        expect(await run("share " + name)).toContain("pairing");
        const pair = async () => {
          const code = (await run("pair")).split(" / ")[1];
          const device = await admin.claim(account, code);
          const check = comparison(account, device.id, device.publicKey);
          expect(await run("pending")).toContain(check);
          await admin.confirm(account, device.id, device.publicKey);
          expect(await run("pending")).toContain(check);
          return { check, device };
        };
        await pair();
        expect(await run("reject")).toContain("forgotten");
        expect(await run("approve")).toContain("No matching");
        const { check, device } = await pair();
        expect(await run("approve")).toContain("No matching");
        expect(await admin.devices(account)).toHaveLength(0);
        secret = check;
        expect(await run("approve")).toContain("Paused");
        expect(await admin.models(account)).toHaveLength(0);
        expect(await run("share ollama/absent")).toContain("exact name");
        expect(await run("engine-startup on")).toContain("Unknown command");
        expect(await run("launch ollama")).toContain("Unknown command");
        expect(await run("limits parallel=0")).toContain("failed");
        expect(await run("limits limit=512 queued=1")).toContain("Staged");
        await run("share " + name);
        await online();
        expect(await run("remove ollama")).toContain("failed");
        const worker = generation({
          ...auth.options(auth.generation, () => g.url),
          pinnedKey: async () => device.publicKey,
        });
        const [{ id: model }] = await admin.models(account);
        expect(model).toContain("/private/");
        const job = {
          max_tokens: 512,
          model,
          messages: [
            { role: "user" as const, content: "synthetic private prompt" },
          ],
        };
        await expect(
          worker.complete(account, { ...job, max_tokens: 513 }),
        ).rejects.toMatchObject({ status: 400 });
        const response = await worker.complete(account, job);
        expect(response.choices[0].message.content).toContain("trench coat");
        const activity = await run("activity");
        expect(activity).toContain("Completed");
        expect(activity).not.toContain("synthetic");
        const wait = {
          max_tokens: 512,
          model,
          messages: [{ role: "user" as const, content: "wait" }],
        };
        const stream = worker.stream(account, wait)[Symbol.asyncIterator]();
        expect((await stream.next()).value.choices[0].delta.content).toContain(
          "Astra",
        );
        await run("cancel");
        await expect(stream.next()).rejects.toThrow();
        expect(await run("pause")).toContain("Paused");
        service.close();
        service = await launch();
        run = command();
        expect(await run("status")).toContain("Shared none");
        expect(await run("limits")).toContain("limit=512");
        await run("scan");
        await run("resume");
        await online();
        const active = worker.stream(account, wait)[Symbol.asyncIterator]();
        await active.next();
        const reset = () => service.execute({ op: "reset", confirm: "erase" });
        if (ending === "revoke")
          expect(await run("revoke confirm")).toContain("Not paired");
        else {
          if (fail) {
            await expect(reset()).rejects.toThrow(
              "Fixture credential store unavailable",
            );
            expect(await admin.devices(account)).toEqual([]);
            service.close();
            service = await launch();
            expect(service.snapshot()).toMatchObject({
              unconfirmed: true,
              shared: [],
              remembered: [],
            });
            fail = false;
          }
          await reset();
          expect(login).toBe(false);
          expect(profiles).toBeNull();
          expect(readdirSync(join(temp, "choices"))).toEqual([]);
          expect(service.snapshot()).toMatchObject({
            shared: [],
            recent: [],
            models: [],
            engines: [],
            remembered: [],
          });
        }
        await expect(active.next()).rejects.toThrow();
        if (ending !== "revoke") expect(service.snapshot().recent).toEqual([]);
        expect(data).toBeNull();
        expect(await admin.models(account)).toHaveLength(0);
        expect(fake.counts.calls).toBe(3);
      } finally {
        service.close();
        g.stop();
        fake.server.stop(true);
        rmSync(temp, { recursive: true, force: true });
      }
    },
    15000,
  );

test("closing while staging approval prevents remote confirmation", async () => {
  const auth = fixture(),
    account = "d".repeat(64);
  const g = gateway(":memory:", "RoleCall", auth.trust, 0, {
    privateMode: true,
  });
  const admin = management(auth.options(auth.management, () => g.url));
  const entered = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  const service = await cueService(g.url, {
    load: async () => null,
    store: async () => {
      entered.resolve();
      await release.promise;
    },
  },adapters());
  try {
    const offered = await service.execute({ op: "pair" });
    if (!("code" in offered)) throw Error();
    const device = await admin.claim(account, offered.code);
    await admin.confirm(account, device.id, device.publicKey);
    const request = await service.execute({ op: "pending" });
    const approving = service.execute({ ...request, op: "approve" });
    await entered.promise;
    service.close();
    release.resolve();
    await approving.catch(() => {});
    expect(await admin.devices(account)).toEqual([]);
  } finally {
    release.resolve();
    service.close();
    g.stop();
  }
});
