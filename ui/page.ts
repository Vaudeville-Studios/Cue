// Embed the same offline control page in development and compiled builds.
import { brand } from "../src/shared/brand";
import { svg, styles as theme } from "./identity";
import { glyphs, icon } from "../design/marks";
import template from "./index.html" with { type: "text" };

import logStyle from "./activity.css" with { type: "text" };
import layout from "./layout.css" with { type: "text" };
import styles from "./controls.css" with { type: "text" };
import { bundle } from "./bundle" with { type: "macro" };
import { outputLimit } from "../src/shared/protocol";
import { defaultOutput, fields, defaults, maxTimerSeconds } from "../src/shared/limits";

const client = bundle();
export const html = template
  .replaceAll("%%name%%", brand.name)
  .replace("%%publisher%%", brand.publisher)
  .replace("%%mark%%", svg.replace('width="256" height="256"', 'width="30" height="30" aria-hidden="true"')
    .replaceAll(/fill="#[a-f0-9]{6}"/gi, 'fill="var(--footlight)"'))
  .replace(/%%icon:(\w+)%%/g, (_, name: keyof typeof glyphs) =>
    icon(glyphs[name], 18),
  )
  .replace("%%styles%%", () => theme + layout + "\n" + styles + "\n" + logStyle)
  .replace(
    "%%inputs%%",
    Object.entries({ limit: "Maximum output tokens", ...fields })
      .map(([key, label]) => {
        const value =
          key === "limit"
            ? defaultOutput
            : defaults[key as keyof typeof fields];
        const max =
          key === "seconds" ? maxTimerSeconds : Number.MAX_SAFE_INTEGER;
        return `<div class="setting"><label for="${key}">${label}</label><div class="stepper"><button type="button" aria-label="Decrease ${label}" data-step="-1"></button><input id="${key}" type="number" inputmode="numeric" min="${key === "queued" ? 0 : outputLimit.minValue}" max="${max}" value="${value}" required/><button type="button" aria-label="Increase ${label}" data-step="1"></button></div></div>`;
      })
      .join(""),
  )
  .replace("%%client%%", () => client);
