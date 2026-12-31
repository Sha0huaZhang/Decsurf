import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { ForecastSet, Landing, TrackPoint, Typhoon } from './types';
import { formatRadiusValue, newPoint, parseRadiusInput } from './typhoon-model';
import { hasNativeBridge, loadDbBytes, saveDbBytes } from './native';

export interface TyphoonSummary {
  id: number;
  tfbh: string;
  name: string;
  ename: string;
}

const IDB_NAME = 'decsurf-db';
const IDB_STORE = 'kv';
const IDB_KEY = 'sqlite';

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<Uint8Array | null> {
  try {
    const db = await idbOpen();
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key: string, value: Uint8Array): Promise<void> {
  try {
    const db = await idbOpen();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* 忽略持久化失败 */
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS typhoons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tfbh TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  ename TEXT NOT NULL DEFAULT '',
  begin_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  typhoon_id INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  time TEXT NOT NULL DEFAULT '',
  lng REAL NOT NULL,
  lat REAL NOT NULL,
  strong TEXT NOT NULL,
  pressure REAL NOT NULL,
  speed REAL NOT NULL,
  power REAL NOT NULL,
  radius7 TEXT NOT NULL DEFAULT '0',
  radius10 TEXT NOT NULL DEFAULT '0',
  radius12 TEXT NOT NULL DEFAULT '0',
  forecast_json TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY (typhoon_id) REFERENCES typhoons(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_points_typhoon ON points(typhoon_id, seq);
CREATE TABLE IF NOT EXISTS landings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  typhoon_id INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  land_time TEXT NOT NULL DEFAULT '',
  position TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_landings_typhoon ON landings(typhoon_id, seq);
`;

export class TyphoonDB {
  private SQL!: SqlJsStatic;
  private db!: Database;

  async init(): Promise<void> {
    this.SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const bytes = (hasNativeBridge() ? await loadDbBytes() : null) ?? (await idbGet(IDB_KEY));
    this.db = bytes ? new this.SQL.Database(bytes) : new this.SQL.Database();
    this.db.exec(SCHEMA);
    this.migrateSchema();
  }

  // 老库升级：points 增加 forecast_json 列；把旧的 forecast_sets 表数据迁到最后一条轨迹点
  private migrateSchema(): void {
    const cols = this.db.exec('PRAGMA table_info(points)');
    const names = cols.length ? cols[0].values.map((v) => String(v[1])) : [];
    if (!names.includes('forecast_json')) {
      this.db.run("ALTER TABLE points ADD COLUMN forecast_json TEXT NOT NULL DEFAULT '[]'");
    }

    const hasOld = this.db.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='forecast_sets'",
    );
    if (!hasOld.length || hasOld[0].values.length === 0) return;

    const stmt = this.db.prepare(
      'SELECT typhoon_id, sets, points_json FROM forecast_sets ORDER BY typhoon_id, seq',
    );
    const byTyphoon = new Map<number, ForecastSet[]>();
    while (stmt.step()) {
      const r = stmt.getAsObject();
      const tid = Number(r.typhoon_id);
      let pts: TrackPoint[] = [];
      try {
        const arr = JSON.parse(String(r.points_json));
        if (Array.isArray(arr)) pts = arr.map((p) => newPoint(p as Partial<TrackPoint>));
      } catch {
        pts = [];
      }
      const arr = byTyphoon.get(tid) ?? [];
      arr.push({ sets: String(r.sets), points: pts });
      byTyphoon.set(tid, arr);
    }
    stmt.free();

    for (const [tid, setsArr] of byTyphoon) {
      const lastStmt = this.db.prepare(
        'SELECT id FROM points WHERE typhoon_id = ? ORDER BY seq DESC LIMIT 1',
      );
      lastStmt.bind([tid]);
      if (lastStmt.step()) {
        const pid = Number(lastStmt.getAsObject().id);
        this.db.run('UPDATE points SET forecast_json = ? WHERE id = ?', [
          JSON.stringify(setsArr),
          pid,
        ]);
      }
      lastStmt.free();
    }
    this.db.run('DROP TABLE forecast_sets');
  }

  listTyphoons(): TyphoonSummary[] {
    const stmt = this.db.prepare('SELECT id, tfbh, name, ename FROM typhoons ORDER BY id');
    const out: TyphoonSummary[] = [];
    while (stmt.step()) {
      const r = stmt.getAsObject();
      out.push({
        id: Number(r.id),
        tfbh: String(r.tfbh),
        name: String(r.name),
        ename: String(r.ename),
      });
    }
    stmt.free();
    return out;
  }

  getTyphoon(id: number): Typhoon | null {
    const stmt = this.db.prepare(
      'SELECT tfbh, name, ename, begin_time, end_time FROM typhoons WHERE id = ?',
    );
    stmt.bind([id]);
    if (!stmt.step()) {
      stmt.free();
      return null;
    }
    const row = stmt.getAsObject();
    stmt.free();

    const pstmt = this.db.prepare(
      'SELECT time, lng, lat, strong, pressure, speed, power, radius7, radius10, radius12, ' +
        'forecast_json FROM points WHERE typhoon_id = ? ORDER BY seq',
    );
    pstmt.bind([id]);
    const points: TrackPoint[] = [];
    while (pstmt.step()) {
      const r = pstmt.getAsObject();
      let forecast: ForecastSet[] = [];
      try {
        const arr = JSON.parse(String(r.forecast_json));
        if (Array.isArray(arr)) {
          forecast = arr.map((f) => {
            const fset = f as Partial<ForecastSet>;
            const pts = Array.isArray(fset.points)
              ? fset.points.map((p) => newPoint(p as Partial<TrackPoint>))
              : [];
            return { sets: String(fset.sets ?? ''), points: pts };
          });
        }
      } catch {
        forecast = [];
      }
      points.push(
        newPoint({
          time: String(r.time),
          lng: Number(r.lng),
          lat: Number(r.lat),
          strong: String(r.strong) as TrackPoint['strong'],
          pressure: Number(r.pressure),
          speed: Number(r.speed),
          power: Number(r.power),
          radius7: parseRadiusInput(String(r.radius7)) ?? 0,
          radius10: parseRadiusInput(String(r.radius10)) ?? 0,
          radius12: parseRadiusInput(String(r.radius12)) ?? 0,
          forecast,
        }),
      );
    }
    pstmt.free();

    const lstmt = this.db.prepare(
      'SELECT land_time, position, lat, lng FROM landings WHERE typhoon_id = ? ORDER BY seq',
    );
    lstmt.bind([id]);
    const land: Landing[] = [];
    while (lstmt.step()) {
      const r = lstmt.getAsObject();
      land.push({
        land_time: String(r.land_time),
        position: String(r.position),
        lat: Number(r.lat),
        lng: Number(r.lng),
      });
    }
    lstmt.free();

    return {
      tfbh: String(row.tfbh),
      name: String(row.name),
      ename: String(row.ename),
      begin_time: String(row.begin_time),
      end_time: String(row.end_time),
      points,
      land,
    };
  }

  createTyphoon(t: Typhoon): number {
    const now = new Date().toISOString();
    this.db.run(
      'INSERT INTO typhoons (tfbh, name, ename, begin_time, end_time, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?)',
      [t.tfbh, t.name, t.ename, t.begin_time, t.end_time, now, now],
    );
    const res = this.db.exec('SELECT last_insert_rowid() AS id');
    const id = Number(res[0].values[0][0]);
    this.savePoints(id, t.points);
    this.saveLandings(id, t);
    return id;
  }

  saveTyphoon(id: number, t: Typhoon): void {
    const now = new Date().toISOString();
    this.db.run(
      'UPDATE typhoons SET tfbh = ?, name = ?, ename = ?, begin_time = ?, end_time = ?, ' +
        'updated_at = ? WHERE id = ?',
      [t.tfbh, t.name, t.ename, t.begin_time, t.end_time, now, id],
    );
    this.savePoints(id, t.points);
    this.saveLandings(id, t);
  }

  deleteTyphoon(id: number): void {
    this.db.run('DELETE FROM points WHERE typhoon_id = ?', [id]);
    this.db.run('DELETE FROM landings WHERE typhoon_id = ?', [id]);
    this.db.run('DELETE FROM typhoons WHERE id = ?', [id]);
  }

  private saveLandings(id: number, t: Typhoon): void {
    this.db.run('DELETE FROM landings WHERE typhoon_id = ?', [id]);
    const stmt = this.db.prepare(
      'INSERT INTO landings (typhoon_id, seq, land_time, position, lat, lng) VALUES (?, ?, ?, ?, ?, ?)',
    );
    (t.land ?? []).forEach((l, i) => {
      stmt.run([id, i, l.land_time, l.position, l.lat, l.lng]);
    });
    stmt.free();
  }

  private savePoints(id: number, points: TrackPoint[]): void {
    this.db.run('DELETE FROM points WHERE typhoon_id = ?', [id]);
    const stmt = this.db.prepare(
      'INSERT INTO points (typhoon_id, seq, time, lng, lat, strong, pressure, speed, power, ' +
        'radius7, radius10, radius12, forecast_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    points.forEach((p, i) => {
      stmt.run([
        id,
        i,
        p.time,
        p.lng,
        p.lat,
        p.strong,
        p.pressure,
        p.speed,
        p.power,
        formatRadiusValue(p.radius7),
        formatRadiusValue(p.radius10),
        formatRadiusValue(p.radius12),
        JSON.stringify(p.forecast ?? []),
      ]);
    });
    stmt.free();
  }

  async flush(): Promise<void> {
    const bytes = this.db.export();
    if (hasNativeBridge()) {
      await saveDbBytes(bytes);
      return;
    }
    await idbSet(IDB_KEY, bytes);
  }
}
