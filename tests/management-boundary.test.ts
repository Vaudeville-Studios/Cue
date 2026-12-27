import { expect, test } from "bun:test";
import { management } from "../src/desktop/management";
import { secret } from "../src/shared/protocol";
import { localDefaults } from "../src/desktop/desktop-policy";

test("management rejects unknown actions, mismatched bodies and nonlocal HTTP origins before forwarding", async () => {
  let calls = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      calls++;
      return Response.json({});
    },
  });
  try {
    const signal = new AbortController().signal,
      url = server.url.origin;
    const api = management(url, localDefaults, signal);
    for (const [path, body] of [
      ["/other", undefined],
      ["/binding", {}],
      ["/device", {}],
      ["/renew", { digest: secret(), extra: true }],
      ["/pair", undefined],
      ["/approve", {}],
    ] as const) {
      await expect(api(path, secret(), body)).rejects.toThrow();
    }
    await expect(
      management(
        url + "/unexpected",
        localDefaults,
        signal,
      )("/pending", secret()),
    ).rejects.toThrow();
    expect(calls).toBe(0);
    await api("/binding", secret());
    expect(calls).toBe(1);
  } finally {
    server.stop(true);
  }
});

test("device calls do not follow redirects or forward bearer tokens via environment proxies", async () => {
  let leaks = 0,
    hits = 0;
  const target = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      leaks++;
      return Response.json({});
    },
  });
  const relay = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      hits++;
      return Response.redirect(target.url.href);
    },
  });
  try {
    const child = Bun.spawn(
      [
        process.execPath,
        "--no-env-file",
        "-e",
        `
 import {management} from "../src/desktop/management";
 import {localDefaults} from "../src/desktop/desktop-policy";
 const api=management("${relay.url.origin}",localDefaults,AbortSignal.timeout(2000));
 try {await api("/binding","0".repeat(64));process.exitCode=1} catch{}
 `,
      ],
      {
        cwd: import.meta.dir,
        env: { HTTP_PROXY: target.url.href, http_proxy: target.url.href },
      },
    );
    const exit = await child.exited;
    expect({ hits, leaks, exit }).toEqual({ hits: 1, leaks: 0, exit: 0 });
  } finally {
    relay.stop(true);
    target.stop(true);
  }
});

test("management cancellation closes a stalled response after headers", async () => {
  const stop = new AbortController();
  const started = Promise.withResolvers<void>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode("{"));
            started.resolve();
          },
        }),
      );
    },
  });
  try {
    const result = management(
      server.url.origin,
      localDefaults,
      stop.signal,
    )("/binding", secret()).then(
      () => "success",
      () => "cancelled",
    );
    await started.promise;
    await Bun.sleep(60);
    stop.abort();
    expect(
      await Promise.race([result, Bun.sleep(800).then(() => "stalled")]),
    ).toBe("cancelled");
  } finally {
    server.stop(true);
  }
});

test("compiled HTTP and WebSocket transports reject a different local relay", async () => {
  let hits = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      hits++;
      return Response.json({});
    },
  });
  try {
    const build = await Bun.build({
      entrypoints: ["src/desktop/management.ts"],
      target: "bun",
      define: { RELAY_ORIGIN: JSON.stringify("https://fixture.example.org") },
      throw: true,
    });
    const bundled: typeof import("../src/desktop/management") = await import(
      "data:text/javascript;base64," +
        Buffer.from(await build.outputs[0].arrayBuffer()).toString("base64")
    );
    const url = server.url.origin;
    expect(() => bundled.relaySocket(url, secret())).toThrow("Unapproved");
    await expect(
      bundled.management(
        url,
        localDefaults,
        AbortSignal.timeout(800),
      )("/binding", secret()),
    ).rejects.toThrow("Unapproved");
    expect(hits).toBe(0);
  } finally {
    server.stop(true);
  }
});
