import { dlopen, ptr, type Pointer } from "bun:ffi";

// The packaged executable icon does not set the native window's title bar icon.
export function windowIcon(handle: Pointer | null, path: string) {
  if (!handle) return;
  const user = dlopen("user32.dll", {
    GetWindowThreadProcessId: { args: ["ptr", "ptr"], returns: "u32" },
    LoadImageW: {
      args: ["ptr", "ptr", "u32", "i32", "i32", "u32"],
      returns: "ptr",
    },
    SendMessageW: { args: ["ptr", "u32", "usize", "ptr"], returns: "void" },
    GetSystemMetrics: { args: ["i32"], returns: "i32" },
  });
  try {
    const owner = new Uint32Array(1);
    const {
      GetWindowThreadProcessId,
      LoadImageW,
      SendMessageW,
      GetSystemMetrics,
    } = user.symbols;
    GetWindowThreadProcessId(handle, ptr(owner));
    if (owner[0] !== process.pid) return;
    // Windows 11 applies its own corner mask even with a custom title bar.
    const dwm = dlopen("dwmapi.dll", {
      DwmSetWindowAttribute: { args: ["ptr", "u32", "ptr", "u32"], returns: "i32" },
    });
    try {
      const noRounding = new Uint32Array([1]);
      dwm.symbols.DwmSetWindowAttribute(handle, 33, ptr(noRounding), noRounding.byteLength);
    } finally {
      dwm.close();
    }
    const file = Buffer.from(path + "\0", "utf16le");
    for (const [size, metric] of [
      [0, 49],
      [1, 11],
    ]) {
      const pixels = GetSystemMetrics(metric);
      const icon = LoadImageW(null, ptr(file), 1, pixels, pixels, 0x10);
      if (icon) SendMessageW(handle, 0x80, size, icon);
    }
  } finally {
    user.close();
  }
}

// Hand dragging to the Windows move loop only while the primary button is held.
export function beginDrag(handle: Pointer | null) {
  if (!handle) return;
  const user = dlopen("user32.dll", {
    GetAsyncKeyState: { args: ["i32"], returns: "i16" },
    GetForegroundWindow: { args: [], returns: "ptr" },
    PostMessageW: { args: ["ptr", "u32", "usize", "usize"], returns: "i32" },
  });
  try {
    const { GetAsyncKeyState, GetForegroundWindow, PostMessageW } =
      user.symbols;
    if (GetForegroundWindow() === handle && GetAsyncKeyState(1) < 0)
      PostMessageW(handle, 0x0112, 0xf012, 0); // WM_SYSCOMMAND, SC_MOVE | HTCAPTION
  } finally {
    user.close();
  }
}
