import { dlopen, ptr } from "bun:ffi";

// TrackPopupMenu runs a modal message loop. Keep it off the service thread so
// an open menu cannot delay cancellation, relay heartbeats or window close.
const user = dlopen("user32.dll", {
  CreateWindowExW: {
    args: [
      "u32",
      "ptr",
      "ptr",
      "u32",
      "i32",
      "i32",
      "i32",
      "i32",
      "ptr",
      "ptr",
      "ptr",
      "ptr",
    ],
    returns: "ptr",
  },
  CreatePopupMenu: { args: [], returns: "ptr" },
  AppendMenuW: { args: ["ptr", "u32", "usize", "ptr"], returns: "bool" },
  SetForegroundWindow: { args: ["ptr"], returns: "bool" },
  GetCursorPos: { args: ["ptr"], returns: "bool" },
  TrackPopupMenu: {
    args: ["ptr", "u32", "i32", "i32", "i32", "ptr", "ptr"],
    returns: "u32",
  },
  DestroyMenu: { args: ["ptr"], returns: "bool" },
  DestroyWindow: { args: ["ptr"], returns: "bool" },
}).symbols;

const wide = (text: string) => Buffer.from(text + "\0", "utf16le");
function choose(labels: string[]) {
  const owner = user.CreateWindowExW(
    0,
    ptr(wide("STATIC")),
    null,
    0x80000000,
    0,
    0,
    0,
    0,
    null,
    null,
    null,
    null,
  );
  if (!owner) return null;
  const menu = user.CreatePopupMenu();
  try {
    if (!menu) return null;
    for (const [index, label] of labels.entries())
      if (
        !user.AppendMenuW(
          menu,
          0,
          index + 1,
          ptr(wide(label.replaceAll("&", "&&"))),
        )
      )
        return null;
    const point = new Int32Array(2);
    if (!user.GetCursorPos(ptr(point))) return null;
    user.SetForegroundWindow(owner);
    // Return the selected ID directly, with zero reserved for dismissal.
    const id = user.TrackPopupMenu(
      menu,
      0x100 | 0x80 | 0x20 | 2,
      point[0],
      point[1],
      0,
      owner,
      null,
    );
    return labels[id - 1] ?? "";
  } finally {
    if (menu) user.DestroyMenu(menu);
    user.DestroyWindow(owner);
  }
}
self.onmessage = (event: MessageEvent<string[]>) =>
  postMessage(choose(event.data));
