export const el = (id: string) => document.getElementById(id)!;

export function setText(id: string, text: string) {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
}
