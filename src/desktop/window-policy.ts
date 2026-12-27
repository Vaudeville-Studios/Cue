export function controlWindow(url: string) {
  const root = new URL(url).origin + "/";
  return {
    url,
    sandbox: true,
    navigationRules: JSON.stringify(["^*", root, root + "#*"]),
  };
}
