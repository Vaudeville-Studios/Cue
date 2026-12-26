import { test, expect } from "bun:test";
import { changeAppKey } from "../src/desktop/app-key";
import { saved, secret } from "../src/shared/protocol";
for (const failure of ["relay", "commit"]) {
  test(
    "interrupted app key " +
      failure +
      " remains disabled after restart until cleanup",
    async () => {
      const pair = saved.parse({
        account: "user",
        platform: "app",
        token: secret(),
        appHash: secret(),
      });
      let disk = JSON.stringify(pair),
        writes = 0;
      const vault = {
        load: async () => disk,
        store: async (value: string | null) => {
          if (++writes === 2 && failure === "commit") throw Error("locked");
          disk = value!;
        },
      };
      const relay = async () => {
        if (failure === "relay") throw Error("offline");
        return { rotated: true };
      };
      await expect(changeAppKey(pair, vault, relay, true)).rejects.toThrow();
      const restored = saved.parse(JSON.parse(disk));
      expect(restored.appCleanup).toBe(true);
      expect(restored.appHash).toBeUndefined();
      await expect(
        changeAppKey(restored, vault, async () => ({ rotated: true }), true),
      ).rejects.toThrow();
      writes = 3;
      await changeAppKey(
        restored,
        vault,
        async (_, __, body) => {
          expect(body).toEqual({ digest: null });
          return { rotated: true };
        },
        false,
      );
      expect(saved.parse(JSON.parse(disk)).appCleanup).toBeUndefined();
    },
  );
}
