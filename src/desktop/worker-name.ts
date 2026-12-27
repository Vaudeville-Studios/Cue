export const macBundle = "CueWorker.app";
export function workerFiles(platform: string) {
  if (platform === "darwin")
    return [
      macBundle + "/Contents/MacOS/cue-worker",
      macBundle + "/Contents/Info.plist",
      macBundle + "/Contents/_CodeSignature/CodeResources",
    ];
  return [
    platform === "windows" || platform === "win32"
      ? "cue-worker.exe"
      : "cue-worker",
  ];
}
export const workerName = workerFiles(process.platform)[0];
export const workerAsset =
  process.platform === "darwin" ? macBundle : workerName;
