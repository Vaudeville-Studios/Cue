import { createPublicKey, createPrivateKey, createHmac } from "node:crypto";
import { inventoryKeys } from "../../sdk/src/inventory";
import { CompactEncrypt } from "jose";
import type { Pair } from "./connection";

export const studio = (id: string) => "Studio " + id.slice(0, 8).toUpperCase();
export function inventoryPin(encoded: string) {
  const pin = createPublicKey({
    key: Buffer.from(encoded, "base64"),
    format: "der",
    type: "spki",
  });
  if (pin.asymmetricKeyDetails?.namedCurve !== "prime256v1")
    throw Error("Expected a P-256 inventory pin");
  return pin;
}
export async function hideModels(
  pair: Pair,
  models: string[],
  pin: string,
  textModels: string[] = [],
) {
  if (!pair.privateKey || !pair.deviceId) throw Error("Pair again");
  const key = inventoryKeys(
    createPrivateKey(pair.privateKey),
    inventoryPin(pin),
    pair.deviceId,
  );
  const routing = key("routes");
  const routes = new Map(
    models.map((model) => [
      "private/" +
        createHmac("sha256", routing)
          .update(textModels.includes(model) ? "text\0" + model : model)
          .digest("hex"),
      model,
    ]),
  );
  const modelsByRoute = Object.fromEntries(routes);
  const textRoutes = [...routes]
    .filter(([, model]) => textModels.includes(model))
    .map(([route]) => route);
  const labels = await new CompactEncrypt(
    Buffer.from(
      JSON.stringify(
        pair.nickname || textRoutes.length
          ? {
              nickname: pair.nickname,
              models: modelsByRoute,
              textRoutes: textRoutes.length ? textRoutes : undefined,
            }
          : modelsByRoute,
      ),
    ),
  )
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .encrypt(key("labels"));
  return { routes, labels };
}
