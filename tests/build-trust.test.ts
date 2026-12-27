import { expect, test } from "bun:test";
import { trust } from "../scripts/build-trust";

test("clean setup and release builds can pair with RoleCall", () => {
  for (const dev of [true, false]) {
    const build = trust(dev, {});
    expect(JSON.parse(build.PAIRING_ORIGIN)).toBe(
      "https://rolecallstudios.com",
    );
    expect(JSON.parse(build.RELAY_ORIGIN)).toMatch(/^https:/);
    expect(JSON.parse(build.INVENTORY_PUBLIC)).toBeTruthy();
    expect(JSON.parse(build.GENERATION_PUBLIC)).toBeTruthy();
  }
});

test("incomplete overrides cannot silently select discovery or mix trust settings", () => {
  for (const env of [
    { BRIDGE_URL: "" },
    { CUE_GENERATION_PUBLIC: "invalid" },
    { BRIDGE_URL: "https://fixture.example.org" },
    { CUE_PAIRING_ORIGIN: "https://fixture.example.org" },
  ])
    expect(() => trust(false, env)).toThrow();
  const local = { BRIDGE_URL: "http://127.0.0.1:8743" };
  expect(JSON.parse(trust(true, local).INVENTORY_PUBLIC)).toBe("");
  expect(() => trust(false, local)).toThrow();
});
