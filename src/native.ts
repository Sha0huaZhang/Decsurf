// iOS 原生壳（ios/Decsurf）注入的桥：数据库与导出文件都交给原生落盘到 Documents，
// 不依赖 WKWebView 的网站数据（系统可能在存储紧张时清掉）。
// 桌面浏览器和 Electron 版没有这个桥，走的还是原来的 IndexedDB / <a download>。

interface NativeBridge {
  loadDb(): Promise<string | null>;
  saveDb(base64: string): Promise<unknown>;
  saveFile(name: string, base64: string): Promise<unknown>;
}

const bridge = (globalThis as { __decsurfNative?: Partial<NativeBridge> }).__decsurfNative;

export function hasNativeBridge(): boolean {
  return !!bridge;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function loadDbBytes(): Promise<Uint8Array | null> {
  if (!bridge?.loadDb) return null;
  try {
    const b64 = await bridge.loadDb();
    return b64 ? base64ToBytes(b64) : null;
  } catch {
    return null;
  }
}

export async function saveDbBytes(bytes: Uint8Array): Promise<boolean> {
  if (!bridge?.saveDb) return false;
  try {
    await bridge.saveDb(bytesToBase64(bytes));
    return true;
  } catch {
    return false;
  }
}

// 导出 JSON：原生壳里写到 Documents 并弹分享面板（AirDrop / 存到「文件」）
export function saveFileToNative(name: string, text: string): boolean {
  if (!bridge?.saveFile) return false;
  void bridge.saveFile(name, bytesToBase64(new TextEncoder().encode(text)));
  return true;
}
