import theme from "../branding/theme.css" with { type: "text" };
import svg from "../branding/logo.svg" with { type: "text" };
import { displayFont } from "./bundle" with { type: "macro" };
export const styles = theme.replace("%%font%%", displayFont());
export const image = (source: string, size: number) =>
  `<img alt="" width="${size}" height="${size}" src="data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}">`;
export const logo = (size: number) => image(svg, size);
export { svg };
