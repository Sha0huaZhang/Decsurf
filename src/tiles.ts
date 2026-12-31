import L from 'leaflet';

// 底图瓦片（高德）的本地缓存：取到的瓦片存进 IndexedDB，下次先看缓存，断网也能显示；
// 另外提供按区域批量下载，装完后离线可用。
const DB_NAME = 'decsurf-tiles';
const STORE = 'tiles';
const TILE_URL =
  'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';
const SUBDOMAINS = ['1', '2', '3', '4'];
const AVG_TILE_BYTES = 10 * 1024;
const BLANK_TILE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export interface TileKey {
  z: number;
  x: number;
  y: number;
}

export interface TileBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

function tileKey(z: number, x: number, y: number): string {
  return `${z}/${x}/${y}`;
}

function tileUrl(z: number, x: number, y: number): string {
  const s = SUBDOMAINS[(x + y) % SUBDOMAINS.length];
  return TILE_URL.replace('{s}', s)
    .replace('{x}', String(x))
    .replace('{y}', String(y))
    .replace('{z}', String(z));
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function getTile(key: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise<Blob | null>((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function putTile(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearTiles(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// 已缓存瓦片的数量与体积
export async function cachedTileStats(): Promise<{ count: number; bytes: number }> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let count = 0;
    let bytes = 0;
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const cursor = req.result as IDBCursorWithValue | null;
      if (!cursor) {
        resolve({ count, bytes });
        return;
      }
      count += 1;
      bytes += (cursor.value as Blob).size ?? 0;
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

/* ---------- 瓦片范围计算 ---------- */

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function lngToX(lng: number, n: number): number {
  return clamp(Math.floor(((lng + 180) / 360) * n), 0, n - 1);
}

function latToY(lat: number, n: number): number {
  const rad = (clamp(lat, -85.0511, 85.0511) * Math.PI) / 180;
  const merc = Math.log(Math.tan(rad) + 1 / Math.cos(rad));
  return clamp(Math.floor(((1 - merc / Math.PI) / 2) * n), 0, n - 1);
}

export function tilesFor(scope: TileBounds | 'world', zmin: number, zmax: number): TileKey[] {
  const out: TileKey[] = [];
  for (let z = zmin; z <= zmax; z += 1) {
    const n = 2 ** z;
    let x0 = 0;
    let x1 = n - 1;
    let y0 = 0;
    let y1 = n - 1;
    if (scope !== 'world') {
      x0 = lngToX(scope.west, n);
      x1 = lngToX(scope.east, n);
      y0 = latToY(scope.north, n);
      y1 = latToY(scope.south, n);
      if (x1 < x0) [x0, x1] = [x1, x0];
      if (y1 < y0) [y0, y1] = [y1, y0];
    }
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) out.push({ z, x, y });
    }
  }
  return out;
}

export function estimateSize(count: number): string {
  const mb = (count * AVG_TILE_BYTES) / 1048576;
  return mb >= 1 ? `${mb.toFixed(0)} MB` : `${Math.max(1, Math.round(mb * 1024))} KB`;
}

/* ---------- 批量下载 ---------- */

export async function downloadTiles(
  keys: TileKey[],
  onProgress: (done: number, total: number, failed: number) => void,
  signal?: AbortSignal,
): Promise<{ ok: number; failed: number }> {
  const queue = keys.slice();
  let done = 0;
  let ok = 0;
  let failed = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      if (signal?.aborted) return;
      const key = queue.shift();
      if (!key) return;
      const id = tileKey(key.z, key.x, key.y);
      try {
        const cached = await getTile(id).catch(() => null);
        if (!cached) {
          const res = await fetch(tileUrl(key.z, key.x, key.y), { signal });
          if (!res.ok) throw new Error(String(res.status));
          await putTile(id, await res.blob());
        }
        ok += 1;
      } catch {
        if (signal?.aborted) return;
        failed += 1;
      }
      done += 1;
      onProgress(done, keys.length, failed);
    }
  };

  await Promise.all(Array.from({ length: 6 }, worker));
  return { ok, failed };
}

/* ---------- 缓存优先的瓦片层 ---------- */

export function createTileLayer(): L.TileLayer {
  const layer = new L.TileLayer(TILE_URL, {
    subdomains: SUBDOMAINS,
    maxZoom: 18,
    minZoom: 3,
    attribution: '© 高德地图',
  });

  // 用缓存优先的加载替换 Leaflet 的默认 createTile
  (layer as unknown as {
    createTile: (coords: L.Coords, done: L.DoneCallback) => HTMLElement;
  }).createTile = (coords, done) => {
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('role', 'presentation');
    const { x, y, z } = coords;

    void (async () => {
      const id = tileKey(z, x, y);
      let blob: Blob | null = await getTile(id).catch(() => null);
      if (!blob) {
        try {
          const res = await fetch(tileUrl(z, x, y));
          if (res.ok) {
            blob = await res.blob();
            void putTile(id, blob).catch(() => undefined);
          }
        } catch {
          /* 离线且没缓存 */
        }
      }
      if (!blob) {
        // 没缓存又没网：给张空白图，别让 Leaflet 反复重试
        img.onload = () => done(undefined, img);
        img.src = BLANK_TILE;
        return;
      }
      const url = URL.createObjectURL(blob);
      img.onload = () => {
        URL.revokeObjectURL(url);
        done(undefined, img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        done(new Error('tile decode failed'), img);
      };
      img.src = url;
    })();

    return img;
  };

  return layer;
}
