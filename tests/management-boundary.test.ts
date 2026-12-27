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
