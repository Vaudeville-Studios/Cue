import { definitions } from "./catalog-source" with { type: "macro" };
export const catalog = definitions();
export const engineNames = Object.keys(catalog);
export type Engine = string;
export const family = (name: Engine) => name.split("@")[0];
export const validEngine = (name: string) =>
  /^[a-z]+(?:@[a-z0-9_-]+)?$/.test(name) &&
  Object.hasOwn(catalog, family(name));
export const engineLabel = (name: Engine) =>
  catalog[family(name)].label +
  (name.includes("@") ? " / " + name.split("@")[1] : "");
