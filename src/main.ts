import './style.css';
import termsMarkdown from '../Agreements/Decsurf-1.md?raw';
import welcomeMarkdown from '../Agreements/welcome.md?raw';
import licenseMarkdown from '../LICENSE?raw';
import type { ForecastSet, IntensityId, Landing, TrackPoint, Typhoon, WindRadius } from './types';
import {
  FORECAST_AGENCIES,
  INTENSITY_LEVELS,
  SAMPLE_TYPHOON,
  addHours,
  clampField,
  clampRadiusValue,
  deriveTimes,
  extractTyphoonEntries,
  newPoint,
  newTyphoon,
  normalizeTfbh,
  nowLocalInput,
  latestForecastByAgency,
  makeTyphoonPackage,
  intensityFromSpeed,
  normalizeTime,
  parseRadiusInput,
  formatTimeInput,
  parseTimeInput,
  powerFromSpeed,
  shiftTime,
  trackIntervalHours,
  typhoonYear,
  withYear,
} from './typhoon-model';
import { TyphoonMap } from './typhoon-map';
import { TableEditor, type PointField, type PointValue } from './editor';
import { TyphoonDB } from './db';
import { saveFileToNative } from './native';
import { cachedTileStats, clearTiles, downloadTiles, estimateSize, tilesFor, type TileKey } from './tiles';

const LEGACY_KEY = 'decsurf:typhoon:v1';
const ACTIVE_KEY = 'decsurf:active-id';
const INTERVAL_KEY = 'decsurf:point-interval';
const CROSSHAIR_KEY = 'decsurf:crosshair';

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`缺少元素: ${sel}`);
  return el;
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

const NUM_FIELDS = ['lng', 'lat', 'pressure', 'speed', 'power'] as const;
const RADIUS_FIELDS = ['radius7', 'radius10', 'radius12'] as const;

function clampPointFields(p: TrackPoint): TrackPoint {
  for (const f of NUM_FIELDS) p[f] = clampField(f, Number(p[f]));
  for (const f of RADIUS_FIELDS) {
    const rawVal = p[f] as unknown;
    const parsed =
      typeof rawVal === 'string' ? parseRadiusInput(rawVal) : (rawVal as WindRadius);
    p[f] = clampRadiusValue(f, parsed ?? 0);
  }
  return p;
}

function sanitizeForecastSets(raw: unknown): ForecastSet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((f) => {
      const fs = f as Partial<ForecastSet>;
      const sets = typeof fs.sets === 'string' ? fs.sets : '';
      const pts = Array.isArray(fs.points)
        ? fs.points.map((p) => clampPointFields(newPoint(p as Partial<TrackPoint>)))
        : [];
      return { sets, points: pts };
    })
    .filter((f) => f.sets);
}

function sanitizePoint(raw: Partial<TrackPoint>): TrackPoint {
  const p = clampPointFields(newPoint(raw));
  p.forecast = sanitizeForecastSets((raw as { forecast?: unknown }).forecast);
  return p;
}

// 东经为正/西经为负，规范到 [-180,180]；北纬为正/南纬为负，规范到 [-90,90]
function normalizeLng(lng: number): number {
  let x = ((((lng + 180) % 360) + 360) % 360) - 180;
  if (x === -180 && lng > 0) x = 180;
  return round3(x);
}
function normalizeLat(lat: number): number {
  return round3(Math.max(-90, Math.min(90, lat)));
}

const cloneSample = (): Typhoon => normalizeTyphoon(JSON.parse(JSON.stringify(SAMPLE_TYPHOON)));

function normalizeTyphoon(raw: unknown): Typhoon {
  if (!raw || typeof raw !== 'object') return newTyphoon();
  const r = raw as Partial<Typhoon>;
  const rawTfbh = typeof r.tfbh === 'string' ? r.tfbh : '';
  const year = typhoonYear(normalizeTfbh(rawTfbh) ?? rawTfbh);
  const points = Array.isArray(r.points)
    ? r.points.map((p) => {
        const pt = sanitizePoint(p as Partial<TrackPoint>);
        pt.time = normalizeTime(pt.time, year);
        pt.forecast = (pt.forecast ?? []).map((f) => ({
          ...f,
          points: f.points.map((q) => ({ ...q, time: normalizeTime(q.time, year) })),
        }));
        return pt;
      })
    : [];
  // 兼容旧格式：顶层 forecast 迁移到最后一条轨迹点上
  const legacyForecast = sanitizeForecastSets((r as { forecast?: unknown }).forecast);
  const lastPoint = points[points.length - 1];
  if (legacyForecast.length && lastPoint && !(lastPoint.forecast?.length)) {
    lastPoint.forecast = legacyForecast;
  }
  const land = Array.isArray(r.land)
    ? r.land.map((l) => {
        const ll = l as Partial<Landing>;
        return {
          land_time: normalizeTime(typeof ll.land_time === 'string' ? ll.land_time : '', year),
          position: typeof ll.position === 'string' ? ll.position : '',
          lat: Math.max(-90, Math.min(90, Number(ll.lat) || 0)),
          lng: Math.max(-180, Math.min(180, Number(ll.lng) || 0)),
        };
      })
    : [];
  return newTyphoon({
    tfbh: normalizeTfbh(rawTfbh) ?? rawTfbh,
    name: typeof r.name === 'string' ? r.name : '',
    ename: typeof r.ename === 'string' ? r.ename : '',
    points,
    land,
  });
}

// ---------- 数据库 / 状态 ----------
let db: TyphoonDB | null = null;
let typhoon: Typhoon = newTyphoon();
let currentId = -1;
let selectedIndex = -1;
let activeForecastSets: string | null = null;
let previewMode = false;
let previewTyphoon: Typhoon = newTyphoon();
let previewTyphoonId = -1;
const previewIds: number[] = [];
let previewDate = '';
let previewYear = '';

// ---------- 撤销 / 重做（⌘Z / ⇧⌘Z） ----------
const UNDO_LIMIT = 100;
type UndoEntry =
  | { type: 'edit'; id: number; snapshot: string }
  | { type: 'delete-typhoon'; data: Typhoon };
const undoStack: UndoEntry[] = [];
const redoStack: UndoEntry[] = [];
let lastSnapshot = '';
let lastUndoAt = 0;
let restoring = false;

const snapshotOf = (t: Typhoon): string => JSON.stringify(t);

function resetUndo(): void {
  undoStack.length = 0;
  redoStack.length = 0;
  lastSnapshot = snapshotOf(typhoon);
  lastUndoAt = 0;
}

let flushTimer: number | null = null;
function scheduleFlush(): void {
  if (flushTimer !== null) window.clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void db?.flush();
  }, 250);
}

function saveCurrent(): void {
  if (!db || currentId < 0) return;
  deriveTimes(typhoon);
  const snap = snapshotOf(typhoon);
  // 连续快速改动（打字、连续微调）合并为一步撤销
  if (!restoring && snap !== lastSnapshot) {
    if (Date.now() - lastUndoAt >= 600) {
      undoStack.push({ type: 'edit', id: currentId, snapshot: lastSnapshot });
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      redoStack.length = 0;
    }
    lastSnapshot = snap;
    lastUndoAt = Date.now();
  }
  const norm = normalizeTfbh(typhoon.tfbh);
  const toSave: Typhoon = norm && norm !== typhoon.tfbh ? { ...typhoon, tfbh: norm } : typhoon;
  db.saveTyphoon(currentId, toSave);
  scheduleFlush();
}

function loadLegacy(): Typhoon | null {
  try {
    const s = localStorage.getItem(LEGACY_KEY);
    if (!s) return null;
    return normalizeTyphoon(JSON.parse(s));
  } catch {
    return null;
  }
}

// ---------- 地图 ----------
const tmap = new TyphoonMap($<HTMLDivElement>('#map'), {
  onMapClick: (latlng) => {
    if (!previewMode) addPointAt(latlng.lat, latlng.lng);
  },
  onMapLongPress: (latlng, x, y) => {
    if (!previewMode) showMapMenu(latlng, x, y);
  },
  onMapContextMenu: (latlng, x, y) => {
    if (!previewMode) showMapMenu(latlng, x, y);
  },
  onPointSelect: (i) => {
    if (!previewMode) selectPoint(i);
  },
  onPointContextMenu: (i, x, y) => {
    if (!previewMode) showPointMenu(i, x, y);
  },
  onPointDragEnd: (i, latlng) => {
    if (previewMode) return;
    const p = typhoon.points[i];
    if (!p) return;
    p.lng = normalizeLng(latlng.lng);
    p.lat = normalizeLat(latlng.lat);
    selectedIndex = i;
    table.syncRow(i, p);
    table.setSelected(i);
    refreshMap();
    saveCurrent();
  },
});

// ---------- 表格 ----------
const currentYear = (): number | null => typhoonYear(typhoon.tfbh);

const table = new TableEditor($<HTMLTableSectionElement>('#track-tbody'), {
  getYear: currentYear,
  onChange: (i, field, value) => onCellChange(i, field, value, false),
  onCommit: (i, field, value) => onCellChange(i, field, value, true),
  onInvalidCommit: (i) => {
    const p = typhoon.points[i];
    if (p) table.syncRow(i, p);
  },
  onSelect: (i) => selectPoint(i),
  onDelete: (i) => deletePoint(i),
});

// ---------- 预报（机构预报路径） ----------
function getLastPoint(): TrackPoint | undefined {
  return typhoon.points[typhoon.points.length - 1];
}

function getActiveForecast(): ForecastSet | null {
  if (!activeForecastSets) return null;
  const hit = latestForecastByAgency(typhoon.points).find(
    (f) => f.set.sets === activeForecastSets,
  );
  return hit?.set ?? null;
}

function applyCellValue(field: PointField, value: PointValue, commit: boolean): PointValue | null {
  let v: PointValue = value;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    if (commit) v = clampField(field, round3(v));
  } else if (Array.isArray(v)) {
    if (commit) {
      v = clampRadiusValue(field as 'radius7' | 'radius10' | 'radius12', v as WindRadius);
    }
  }
  return v;
}

const forecastTable = new TableEditor($<HTMLTableSectionElement>('#forecast-tbody'), {
  getYear: currentYear,
  onChange: (i, field, value) => onForecastCellChange(i, field, value, false),
  onCommit: (i, field, value) => onForecastCellChange(i, field, value, true),
  onInvalidCommit: (i) => {
    const f = getActiveForecast();
    if (f && f.points[i]) forecastTable.syncRow(i, f.points[i]);
  },
  onSelect: () => {},
  onDelete: (i) => deleteForecastPoint(i),
});

function onForecastCellChange(
  index: number,
  field: PointField,
  value: PointValue,
  commit: boolean,
): void {
  const f = getActiveForecast();
  const p = f?.points[index];
  if (!p) return;
  const v = applyCellValue(field, value, commit);
  if (v === null) return;
  (p as unknown as Record<string, unknown>)[field] = v;
  if (field === 'speed') {
    p.power = powerFromSpeed(p.speed);
    p.strong = intensityFromSpeed(p.speed);
  }
  if (commit) forecastTable.syncRow(index, p);
  refreshMap();
  saveCurrent();
}

function deleteForecastPoint(index: number): void {
  const f = getActiveForecast();
  if (!f) return;
  f.points.splice(index, 1);
  refreshAll();
}

function deleteForecastSet(sets: string): void {
  for (const p of typhoon.points) {
    if (p.forecast?.some((f) => f.sets === sets)) {
      p.forecast = p.forecast.filter((f) => f.sets !== sets);
    }
  }
  if (activeForecastSets === sets) activeForecastSets = null;
  refreshAll();
}

function refreshForecastUI(): void {
  const last = getLastPoint();
  const sets = latestForecastByAgency(typhoon.points).map((f) => f.set);
  if (activeForecastSets && !sets.some((s) => s.sets === activeForecastSets)) {
    activeForecastSets = null;
  }
  if (!activeForecastSets && sets.length > 0) {
    activeForecastSets = sets[0].sets;
  }

  const tabs = $<HTMLDivElement>('#forecast-tabs');
  tabs.replaceChildren(
    ...sets.map((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'forecast-chip' + (s.sets === activeForecastSets ? ' active' : '');
      btn.title = '点击切换编辑该机构预报';
      const label = document.createElement('span');
      label.textContent = `${s.sets} (${s.points.length})`;
      const del = document.createElement('span');
      del.className = 'forecast-chip-del';
      del.textContent = '×';
      del.title = '删除该机构预报';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        deleteForecastSet(s.sets);
      });
      btn.append(label, del);
      btn.addEventListener('click', () => {
        activeForecastSets = s.sets;
        refreshForecastUI();
      });
      return btn;
    }),
  );

  const active = getActiveForecast();
  if (active) {
    forecastTable.render({ ...newTyphoon(), points: active.points }, -1);
  } else {
    $<HTMLTableSectionElement>('#forecast-tbody').replaceChildren();
  }
  const emptyEl = $<HTMLDivElement>('#forecast-empty');
  emptyEl.textContent = !last
    ? '先添加轨迹点，预报会挂到最后一个轨迹点上。'
    : '每个机构只显示最新一份预报（可来自任意轨迹点）；选择机构后点「＋ 添加预报」创建预报。';
  emptyEl.style.display = active && active.points.length ? 'none' : 'block';
}

// ---------- 交互逻辑 ----------
function selectPoint(index: number): void {
  selectedIndex = index;
  table.setSelected(index);
  tmap.setSelected(index);
}

// 各点最近一次"已提交"的时间，用来算用户改了多少时间差
let timeBaseline: string[] = [];

// 改某一点的时间后，其余轨迹点/登陆点按同样的时间差一起平移
function shiftOtherTimes(anchorIndex: number, oldTime: string, newTime: string): boolean {
  const a = new Date(oldTime).getTime();
  const b = new Date(newTime).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const delta = b - a;
  if (delta === 0) return false;
  typhoon.points.forEach((p, i) => {
    if (i === anchorIndex) return;
    p.time = shiftTime(p.time, delta);
  });
  for (const l of typhoon.land ?? []) l.land_time = shiftTime(l.land_time, delta);
  return true;
}

function onCellChange(index: number, field: PointField, value: PointValue, commit: boolean): void {
  const p = typhoon.points[index];
  if (!p) return;
  const oldTime = timeBaseline[index] ?? p.time;
  const v = applyCellValue(field, value, commit);
  if (v === null) return;
  if (field === 'time') {
    if (typeof v !== 'string' || Number.isNaN(new Date(v).getTime())) {
      if (commit) table.syncRow(index, p);
      return;
    }
  }
  (p as unknown as Record<string, unknown>)[field] = v;
  // 风速改动时自动推算强度等级与风力（手动改过的强度/风力在下次改风速前保持不变）
  if (field === 'speed') {
    p.power = powerFromSpeed(p.speed);
    p.strong = intensityFromSpeed(p.speed);
  }
  let timesShifted = false;
  // 提交时（失焦/回车）才整体平移，避免边输入边累计偏移
  if (field === 'time' && commit) {
    timesShifted = shiftOtherTimes(index, oldTime, p.time);
    timeBaseline = typhoon.points.map((pt) => pt.time);
  }
  if (commit) {
    if (timesShifted) {
      table.render(typhoon, selectedIndex);
      refreshLandingUI();
    } else {
      table.syncRow(index, p);
    }
  }
  deriveTimes(typhoon);
  refreshMap();
  updateStatus();
  saveCurrent();
}

// 新增点时间间隔：'auto' 按 24 小时警戒线自动判断，其余为固定小时数
let intervalMode = localStorage.getItem(INTERVAL_KEY) ?? 'auto';

function nextPointHours(lat: number, lng: number, strong?: IntensityId): number {
  if (intervalMode === 'auto') return trackIntervalHours(lat, lng, strong);
  const h = Number(intervalMode);
  return Number.isFinite(h) && h > 0 ? h : trackIntervalHours(lat, lng, strong);
}

function addPointAt(lat: number, lng: number): void {
  const last = typhoon.points[typhoon.points.length - 1];
  const normLng = normalizeLng(lng);
  const normLat = normalizeLat(lat);
  const strong: IntensityId = last?.strong ?? 'TS';
  const year = currentYear();
  // 轨迹还没跨年时，新点直接落在编号年份里
  const inTyphoonYear =
    year != null &&
    (typhoon.points.length === 0 ||
      typhoon.points.every((p) => Number(p.time.slice(0, 4)) === year));
  const rawTime = last ? addHours(last.time, nextPointHours(normLat, normLng, strong)) : nowLocalInput();
  typhoon.points.push(
    newPoint({
      time: inTyphoonYear ? withYear(rawTime, year) : rawTime,
      lng: normLng,
      lat: normLat,
      strong,
      pressure: last?.pressure ?? 998,
      speed: last?.speed ?? 18,
      power: last?.power ?? 8,
      radius7: last?.radius7 ?? 120,
      radius10: last?.radius10 ?? 0,
      radius12: last?.radius12 ?? 0,
    }),
  );
  selectedIndex = typhoon.points.length - 1;
  refreshAll();
}

function deletePoint(index: number): void {
  typhoon.points.splice(index, 1);
  if (selectedIndex === index) selectedIndex = -1;
  else if (selectedIndex > index) selectedIndex -= 1;
  refreshAll();
}

// 在选中的轨迹点上放一个登陆点（地点文字之后在「登陆」面板里补）
function addLandingFromPoint(index: number): Landing | null {
  const p = typhoon.points[index];
  if (!p) return null;
  typhoon.land = typhoon.land ?? [];
  const exists = typhoon.land.some(
    (l) =>
      l.land_time === p.time && Math.abs(l.lat - p.lat) < 1e-4 && Math.abs(l.lng - p.lng) < 1e-4,
  );
  if (exists) return null;
  const landing: Landing = { land_time: p.time, position: '', lat: p.lat, lng: p.lng };
  typhoon.land.push(landing);
  refreshAll();
  focusLastLandingPosition();
  return landing;
}

// 登陆点不一定压在轨迹点上：直接按经纬度放一个
function addLandingAt(lat: number, lng: number): Landing {
  const last = getLastPoint();
  typhoon.land = typhoon.land ?? [];
  const landing: Landing = {
    land_time: last?.time ?? nowLocalInput(),
    position: '',
    lat: round3(lat),
    lng: round3(lng),
  };
  typhoon.land.push(landing);
  refreshAll();
  focusLastLandingPosition();
  return landing;
}

function focusLastLandingPosition(): void {
  const rows = document.querySelectorAll<HTMLDivElement>('#landing-list .landing-row');
  const posInput = rows[rows.length - 1]?.querySelector<HTMLInputElement>(
    'input[data-field="position"]',
  );
  posInput?.focus();
  posInput?.scrollIntoView({ block: 'nearest' });
}

// ⌥F：第一下加登陆点，对同一个点再按一下就把刚加的那个撤掉
let lastLandingAdd: { pointIndex: number; landing: Landing } | null = null;

function toggleLandingFromPoint(index: number): void {
  const added = lastLandingAdd?.pointIndex === index ? lastLandingAdd.landing : null;
  const list = typhoon.land ?? [];
  if (added && list.includes(added)) {
    list.splice(list.indexOf(added), 1);
    lastLandingAdd = null;
    refreshAll();
    return;
  }
  const created = addLandingFromPoint(index);
  lastLandingAdd = created ? { pointIndex: index, landing: created } : null;
}

function restoreSnapshot(snap: string): void {
  typhoon = normalizeTyphoon(JSON.parse(snap));
  if (selectedIndex >= typhoon.points.length) selectedIndex = typhoon.points.length - 1;
  activeForecastSets = null;
  restoring = true;
  syncMetaInputs();
  refreshAll();
  restoring = false;
  lastSnapshot = snapshotOf(typhoon);
  lastUndoAt = 0;
  refreshTyphoonSelect();
}

function undo(): void {
  if (previewMode) return;
  const entry = undoStack.pop();
  if (!entry) return;
  if (entry.type === 'edit') {
    redoStack.push({ type: 'edit', id: currentId, snapshot: lastSnapshot });
    restoreSnapshot(entry.snapshot);
    return;
  }
  if (!db) return;
  const restoredId = db.createTyphoon(entry.data);
  void db.flush();
  refreshTyphoonSelect();
  loadTyphoon(restoredId);
}

function redo(): void {
  if (previewMode) return;
  const entry = redoStack.pop();
  if (!entry || entry.type !== 'edit') return;
  undoStack.push({ type: 'edit', id: currentId, snapshot: lastSnapshot });
  restoreSnapshot(entry.snapshot);
}

// 右键选中点后，按 Delete/Backspace 删除（在输入框内编辑时不触发）
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    hidePointMenu();
    setExportMenu(false);
    if (confirmResolve) closeConfirmDialog(false);
    return;
  }
  if (!termsDialog.hidden) return;
  if (previewMode) return;

  // ⌘Z / ⇧⌘Z：撤销 / 重做
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.code === 'KeyZ') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }

  const el = document.activeElement as HTMLElement | null;
  const typing =
    !!el &&
    (el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable);

  // ⌥F：给选中的轨迹点加登陆点，再按一下撤销刚加的那个
  // （macOS 上 Option+F 的 e.key 是 ƒ，所以用 e.code 判断；刚加完焦点在「登陆地点」输入框里，那里也认）
  // ⌥A：和「＋ 添加点」一样，在地图中心加一个轨迹点（同样用 e.code，避开 macOS 的 å）
  if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyA' && !typing) {
    e.preventDefault();
    hidePointMenu();
    const c = tmap.map.getCenter();
    addPointAt(c.lat, c.lng);
    return;
  }

  const inLandingPos = el instanceof HTMLInputElement && el.dataset.field === 'position';
  if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyF') {
    if (typing && !inLandingPos) return;
    e.preventDefault();
    hidePointMenu();
    if (selectedIndex >= 0 && typhoon.points[selectedIndex]) {
      toggleLandingFromPoint(selectedIndex);
    } else {
      // 没选中轨迹点：登陆点放在地图中心，不必压在点上
      const c = tmap.map.getCenter();
      addLandingAt(c.lat, c.lng);
    }
    return;
  }

  if (e.key !== 'Backspace' && e.key !== 'Delete') return;
  if (typing) return;
  if (selectedIndex < 0) return;
  if (!typhoon.points[selectedIndex]) return;
  e.preventDefault();
  deletePoint(selectedIndex);
  hidePointMenu();
});

// ---------- 轨迹点右键菜单 ----------
const pointMenu = $<HTMLDivElement>('#point-menu');
let menuIndex = -1;

function placeMenu(menu: HTMLElement, x: number, y: number): void {
  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  const px = Math.max(4, Math.min(x, window.innerWidth - rect.width - 4));
  const py = Math.max(4, Math.min(y, window.innerHeight - rect.height - 4));
  menu.style.left = `${px}px`;
  menu.style.top = `${py}px`;
}

function showPointMenu(index: number, x: number, y: number): void {
  hideMapMenu();
  menuIndex = index;
  placeMenu(pointMenu, x, y);
}

function hidePointMenu(): void {
  if (pointMenu.hidden) return;
  pointMenu.hidden = true;
  menuIndex = -1;
}

pointMenu.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('[data-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-action');
  const index = menuIndex;
  hidePointMenu();
  if (index < 0) return;
  if (action === 'delete') deletePoint(index);
  else if (action === 'landing') addLandingFromPoint(index);
});

// ---------- 地图空白处菜单（触屏长按代替双击加点） ----------
const mapMenu = $<HTMLDivElement>('#map-menu');
let mapMenuLatLng: { lat: number; lng: number } | null = null;

function showMapMenu(latlng: { lat: number; lng: number }, x: number, y: number): void {
  hidePointMenu();
  mapMenuLatLng = latlng;
  placeMenu(mapMenu, x, y);
}

function hideMapMenu(): void {
  if (mapMenu.hidden) return;
  mapMenu.hidden = true;
  mapMenuLatLng = null;
}

mapMenu.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!btn) return;
  const at = mapMenuLatLng;
  hideMapMenu();
  if (!at) return;
  if (btn.dataset.action === 'add-landing') addLandingAt(at.lat, at.lng);
  else addPointAt(at.lat, at.lng);
});

// 点别处收起（pointerdown 同时覆盖鼠标和手指）
document.addEventListener('pointerdown', (e) => {
  const target = e.target as Node;
  if (!pointMenu.hidden && !pointMenu.contains(target)) hidePointMenu();
  if (!mapMenu.hidden && !mapMenu.contains(target)) hideMapMenu();
});

tmap.map.on('movestart zoomstart', () => {
  hidePointMenu();
  hideMapMenu();
});

window.addEventListener('resize', () => {
  hidePointMenu();
  hideMapMenu();
});

function refreshMap(): void {
  tmap.render(typhoon, selectedIndex);
}

function refreshAll(): void {
  deriveTimes(typhoon);
  timeBaseline = typhoon.points.map((p) => p.time);
  table.render(typhoon, selectedIndex);
  tmap.render(typhoon, selectedIndex);
  updateStatus();
  refreshForecastUI();
  refreshLandingUI();
  saveCurrent();
}

function refreshLandingUI(): void {
  const container = $<HTMLDivElement>('#landing-list');
  const list = typhoon.land ?? [];
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-hint';
    empty.textContent = '手动添加登陆点后，地图上会出现小旗。';
    container.replaceChildren(empty);
    return;
  }
  container.replaceChildren(
    ...list.map((landing, index) => {
      const row = document.createElement('div');
      row.className = 'landing-row';
      const mk = (
        type: string,
        field: keyof Landing,
        value: string,
        title: string,
      ): HTMLInputElement => {
        const inp = document.createElement('input');
        inp.type = type;
        inp.dataset.field = field;
        inp.value = value;
        inp.title = title;
        if (type === 'number') inp.step = '0.001';
        inp.addEventListener('input', () => {
          const cur = typhoon.land[index];
          if (!cur) return;
          if (field === 'land_time') {
            const t = parseTimeInput(inp.value, currentYear());
            if (t === null) return;
            cur.land_time = t;
          } else if (field === 'position') {
            cur.position = inp.value;
          } else {
            const num = Number(inp.value);
            if (!Number.isFinite(num)) return;
            let v = round3(num);
            if (field === 'lng') v = Math.max(-180, Math.min(180, v));
            if (field === 'lat') v = Math.max(-90, Math.min(90, v));
            (cur as unknown as Record<string, unknown>)[field] = v;
          }
          refreshMap();
          saveCurrent();
        });
        if (field === 'land_time') {
          inp.addEventListener('change', () => {
            const cur = typhoon.land[index];
            if (cur) inp.value = formatTimeInput(cur.land_time, currentYear());
          });
        }
        return inp;
      };
      row.append(
        mk(
          'text',
          'land_time',
          formatTimeInput(landing.land_time, currentYear()),
          '登陆时间：只填月-日 时（整点），年份取编号前四位；跨年可写全 2101-01-01 14',
        ),
        mk('text', 'position', landing.position, '登陆地点'),
        mk('number', 'lng', String(landing.lng), '经度'),
        mk('number', 'lat', String(landing.lat), '纬度'),
      );
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn-del';
      del.title = '删除该登陆点';
      del.textContent = '×';
      del.addEventListener('click', () => {
        typhoon.land.splice(index, 1);
        refreshAll();
      });
      row.append(del);
      return row;
    }),
  );
}

// ---------- 台风列表 / 元信息 / 状态栏 ----------
const typhoonSelect = $<HTMLSelectElement>('#typhoon-select');
const metaTfbh = $<HTMLInputElement>('#meta-tfbh');
const metaName = $<HTMLInputElement>('#meta-name');
const metaEname = $<HTMLInputElement>('#meta-ename');

function refreshTyphoonSelect(): void {
  const list = db?.listTyphoons() ?? [];
  const frag = document.createDocumentFragment();
  for (const t of list) {
    const opt = document.createElement('option');
    opt.value = String(t.id);
    opt.textContent = `${t.tfbh || '（未编号）'} ${t.name || '（未命名）'}`;
    frag.appendChild(opt);
  }
  typhoonSelect.replaceChildren(frag);
  if (currentId >= 0) typhoonSelect.value = String(currentId);
}

function loadTyphoon(id: number): void {
  if (!db) return;
  const t = db.getTyphoon(id);
  if (!t) return;
  typhoon = normalizeTyphoon(t);
  currentId = id;
  selectedIndex = -1;
  activeForecastSets = null;
  syncMetaInputs();
  refreshAll();
  typhoonSelect.value = String(currentId);
  try {
    localStorage.setItem(ACTIVE_KEY, String(id));
  } catch {
    /* ignore */
  }
  resetUndo();
}

function syncMetaInputs(): void {
  metaTfbh.value = typhoon.tfbh;
  metaName.value = typhoon.name;
  metaEname.value = typhoon.ename;
}

metaTfbh.addEventListener('input', () => {
  typhoon.tfbh = metaTfbh.value;
  saveCurrent();
});
// 编号改了年份：把旧年份里的时间整体搬到新年份（月、日、时、分不变）
function rebaseYears(oldYear: number, newYear: number): void {
  const move = (t: string): string =>
    Number(t.slice(0, 4)) === oldYear ? withYear(t, newYear) : t;
  for (const p of typhoon.points) {
    p.time = move(p.time);
    for (const f of p.forecast ?? []) for (const q of f.points) q.time = move(q.time);
  }
  for (const l of typhoon.land ?? []) l.land_time = move(l.land_time);
}

metaTfbh.addEventListener('change', () => {
  const norm = normalizeTfbh(metaTfbh.value);
  if (!norm) {
    alert('台风编号需为 6 位数字（如 202601）；输入 4 位会按世纪规则自动补全。');
    metaTfbh.value = typhoon.tfbh;
    return;
  }
  const oldYear = typhoonYear(typhoon.tfbh);
  const newYear = typhoonYear(norm);
  typhoon.tfbh = norm;
  metaTfbh.value = norm;
  if (oldYear !== null && newYear !== null && oldYear !== newYear) {
    rebaseYears(oldYear, newYear);
    refreshAll();
  } else {
    saveCurrent();
  }
  refreshTyphoonSelect();
});
metaName.addEventListener('input', () => {
  typhoon.name = metaName.value;
  saveCurrent();
  refreshTyphoonSelect();
});
metaEname.addEventListener('input', () => {
  typhoon.ename = metaEname.value;
  saveCurrent();
});

function updateStatus(): void {
  $<HTMLSpanElement>('#point-count').textContent = `${typhoon.points.length} 点`;
  const range = $<HTMLSpanElement>('#time-range');
  const year = currentYear();
  range.textContent =
    typhoon.begin_time && typhoon.end_time
      ? `${formatTimeInput(typhoon.begin_time, year)} ~ ${formatTimeInput(typhoon.end_time, year)}`
      : '';
  $<HTMLDivElement>('#empty-hint').style.display = typhoon.points.length ? 'none' : 'block';
}

// ---------- 图例 ----------
$<HTMLDivElement>('#legend').innerHTML = INTENSITY_LEVELS.map(
  (l) => `<span class="legend-item"><i style="background:${l.color}"></i>${l.label}</span>`,
).join('');

// ---------- 按钮 ----------
$<HTMLButtonElement>('#btn-add').addEventListener('click', () => {
  const c = tmap.map.getCenter();
  addPointAt(c.lat, c.lng);
});

// 中心十字线（开关状态记在 localStorage，默认开）
const crosshairEl = $<HTMLDivElement>('#crosshair');
const crosshairBtn = $<HTMLButtonElement>('#btn-crosshair');

function setCrosshair(on: boolean): void {
  crosshairEl.hidden = !on;
  crosshairBtn.classList.toggle('active', on);
  crosshairBtn.setAttribute('aria-pressed', String(on));
}

setCrosshair(localStorage.getItem(CROSSHAIR_KEY) !== '0');
crosshairBtn.addEventListener('click', () => {
  const on = crosshairEl.hidden === true;
  setCrosshair(on);
  try {
    localStorage.setItem(CROSSHAIR_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
});

const intervalSelect = $<HTMLSelectElement>('#point-interval');
if ([...intervalSelect.options].some((o) => o.value === intervalMode)) {
  intervalSelect.value = intervalMode;
} else {
  intervalMode = 'auto';
  intervalSelect.value = 'auto';
}
intervalSelect.addEventListener('change', () => {
  intervalMode = intervalSelect.value;
  localStorage.setItem(INTERVAL_KEY, intervalMode);
});

$<HTMLButtonElement>('#btn-add-landing').addEventListener('click', () => {
  const last = getLastPoint();
  typhoon.land = typhoon.land ?? [];
  typhoon.land.push({
    land_time: last?.time ?? nowLocalInput(),
    position: '',
    lat: last?.lat ?? 20,
    lng: last?.lng ?? 125,
  });
  refreshAll();
});

// ---------- 预报按钮 ----------
const agencySelect = $<HTMLSelectElement>('#forecast-agency');
agencySelect.replaceChildren(
  ...FORECAST_AGENCIES.map((a) => {
    const o = document.createElement('option');
    o.value = a;
    o.textContent = a;
    return o;
  }),
);

$<HTMLButtonElement>('#btn-add-forecast').addEventListener('click', () => {
  const agency = agencySelect.value;
  if (!agency) return;
  const last = getLastPoint();
  if (!last) {
    alert('请先添加轨迹点，预报将挂在最后一个轨迹点上');
    return;
  }
  last.forecast = last.forecast ?? [];
  if (last.forecast.some((f) => f.sets === agency)) {
    activeForecastSets = agency;
    refreshForecastUI();
    return;
  }
  const pts: TrackPoint[] = [];
  for (let k = 1; k <= 3; k++) {
    pts.push(newPoint({ ...last, forecast: [], time: addHours(last.time, 6 * k) }));
  }
  last.forecast.push({ sets: agency, points: pts });
  activeForecastSets = agency;
  refreshAll();
});

$<HTMLButtonElement>('#btn-add-forecast-point').addEventListener('click', () => {
  const f = getActiveForecast();
  if (!f) {
    alert('请先添加/选择一个机构预报');
    return;
  }
  const base =
    f.points[f.points.length - 1] ??
    getLastPoint() ??
    newPoint({ time: nowLocalInput() });
  f.points.push(newPoint({ ...base, forecast: [], time: addHours(base.time, 6) }));
  refreshAll();
});

typhoonSelect.addEventListener('change', () => {
  const id = Number(typhoonSelect.value);
  if (!Number.isNaN(id) && id !== currentId) loadTyphoon(id);
});

$<HTMLButtonElement>('#btn-new').addEventListener('click', () => {
  if (!db) return;
  const id = db.createTyphoon(newTyphoon());
  void db.flush();
  refreshTyphoonSelect();
  loadTyphoon(id);
});

$<HTMLButtonElement>('#btn-delete-typhoon').addEventListener('click', async () => {
  if (!db || currentId < 0) return;
  const label = `${typhoon.tfbh || '（未编号）'} ${typhoon.name || ''}`.trim();
  const ok = await confirmDialog({
    message: `确定删除台风 ${label}？`,
    okText: '删除',
    danger: true,
  });
  if (!ok) return;
  const deleted = JSON.parse(snapshotOf(typhoon)) as Typhoon;
  db.deleteTyphoon(currentId);
  void db.flush();
  const list = db.listTyphoons();
  if (list.length === 0) {
    const id = db.createTyphoon(newTyphoon());
    void db.flush();
    refreshTyphoonSelect();
    loadTyphoon(id);
  } else {
    refreshTyphoonSelect();
    loadTyphoon(list[0].id);
  }
  // 允许 ⌘Z 把刚删掉的台风找回来
  undoStack.push({ type: 'delete-typhoon', data: deleted });
});

$<HTMLButtonElement>('#btn-sample').addEventListener('click', () => {
  if (!db) return;
  const id = db.createTyphoon(cloneSample());
  void db.flush();
  refreshTyphoonSelect();
  loadTyphoon(id);
});

$<HTMLButtonElement>('#btn-clear').addEventListener('click', async () => {
  if (
    typhoon.points.length &&
    !(await confirmDialog({ message: '确定清空当前台风的全部轨迹点？', okText: '清空', danger: true }))
  ) {
    return;
  }
  typhoon = newTyphoon();
  selectedIndex = -1;
  syncMetaInputs();
  refreshAll();
});

function downloadJson(data: unknown, filename: string): void {
  const text = JSON.stringify(data, null, 2);
  // iOS 原生壳：交给原生写文件 + 分享面板（WebView 里 <a download> 不起作用）
  if (saveFileToNative(filename, text)) return;
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function prepareForExport(t: Typhoon): Typhoon {
  deriveTimes(t);
  for (const p of t.points) {
    for (const f of NUM_FIELDS) p[f] = clampField(f, p[f]);
    for (const f of RADIUS_FIELDS) p[f] = clampRadiusValue(f, p[f]);
  }
  return t;
}

// 导出的两个入口收在「导出」下拉菜单里
const exportToggle = $<HTMLButtonElement>('#btn-export');
const exportMenu = $<HTMLDivElement>('#export-menu');

function setExportMenu(open: boolean): void {
  exportMenu.hidden = !open;
  exportToggle.setAttribute('aria-expanded', String(open));
}

function exportCurrent(): void {
  prepareForExport(typhoon);
  downloadJson(typhoon, `${typhoon.tfbh || 'typhoon'}_${typhoon.name || 'track'}.json`);
}

function exportAll(): void {
  if (!db) return;
  const all = db
    .listTyphoons()
    .map((s) => db?.getTyphoon(s.id))
    .filter((t): t is Typhoon => !!t)
    .map(prepareForExport);
  downloadJson(makeTyphoonPackage(all), `decsurf_typhoons_${all.length}.json`);
}

exportToggle.addEventListener('click', () => setExportMenu(exportMenu.hidden === true));

exportMenu.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-export]');
  if (!btn) return;
  setExportMenu(false);
  if (btn.dataset.export === 'all') exportAll();
  else exportCurrent();
});

document.addEventListener('pointerdown', (e) => {
  const target = e.target as Node;
  if (!exportMenu.hidden && !exportMenu.contains(target) && target !== exportToggle) {
    setExportMenu(false);
  }
});

// 支持的导入格式：单个台风对象、台风数组、台风包 { format, typhoons: [...] }
function parseTyphoonPayload(raw: unknown): Typhoon[] {
  return extractTyphoonEntries(raw).map((r) => normalizeTyphoon(r));
}

const fileInput = $<HTMLInputElement>('#file-import');
$<HTMLButtonElement>('#btn-import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const files = [...(fileInput.files ?? [])];
  fileInput.value = '';
  if (!files.length || !db) return;

  const imported: Typhoon[] = [];
  const failed: string[] = [];
  for (const file of files) {
    try {
      imported.push(...parseTyphoonPayload(JSON.parse(await file.text())));
    } catch {
      failed.push(file.name);
    }
  }
  if (failed.length) alert(`以下文件导入失败（不是有效的台风 JSON）：\n${failed.join('\n')}`);
  if (!imported.length) return;

  const existing = db.listTyphoons();
  let lastId = 0;
  let overwritten = 0;
  let created = 0;
  for (const t of imported) {
    // 编号相同但名称不同（如 画眉-JMA / 画眉-JTWC）视为不同台风，不算冲突
    const dup = t.tfbh ? existing.find((e) => e.tfbh === t.tfbh && e.name === t.name) : undefined;
    if (dup) {
      const yes = await confirmDialog({
        message: `已存在编号 ${t.tfbh} 的台风「${dup.name}」。\n用导入的文件覆盖它，还是另存为新台风？`,
        okText: '覆盖',
        cancelText: '另存为新台风',
        danger: true,
      });
      if (yes) {
        db.saveTyphoon(dup.id, t);
        lastId = dup.id;
        overwritten += 1;
        continue;
      }
    }
    const id = db.createTyphoon(t);
    existing.push({ id, tfbh: t.tfbh, name: t.name, ename: t.ename });
    lastId = id;
    created += 1;
  }
  await db.flush();
  refreshTyphoonSelect();
  if (lastId) loadTyphoon(lastId);
  alert(`导入完成：新增 ${created} 个，覆盖 ${overwritten} 个。`);
});

// ---------- 中间分隔条拖动调整比例 ----------
const workspaceEl = $<HTMLDivElement>('.workspace');
const splitterEl = $<HTMLDivElement>('#splitter');
const RATIO_KEY = 'decsurf:panel-ratio';
const DEFAULT_RATIO = 0.48;

let panelRatio = DEFAULT_RATIO;
try {
  const savedRatio = Number(localStorage.getItem(RATIO_KEY));
  if (Number.isFinite(savedRatio) && savedRatio >= 0.15 && savedRatio <= 0.85) {
    panelRatio = savedRatio;
  }
} catch {
  /* ignore */
}

function applyPanelRatio(): void {
  workspaceEl.style.setProperty('--panel-width', `${Math.round(panelRatio * 1000) / 10}%`);
}
applyPanelRatio();

splitterEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  splitterEl.classList.add('dragging');
  workspaceEl.classList.add('dragging');
  splitterEl.setPointerCapture(e.pointerId);

  const onMove = (ev: PointerEvent): void => {
    const rect = workspaceEl.getBoundingClientRect();
    // 竖屏（手机上）是上下排列，面板在下面，按纵向算比例
    const vertical = getComputedStyle(workspaceEl).flexDirection.startsWith('column');
    const minPx = 160;
    if (vertical) {
      const maxPx = Math.max(minPx, rect.height - minPx);
      const panelPx = Math.max(minPx, Math.min(maxPx, rect.bottom - ev.clientY));
      panelRatio = panelPx / rect.height;
    } else {
      const maxPx = Math.max(minPx, rect.width - minPx);
      const panelPx = Math.max(minPx, Math.min(maxPx, rect.right - ev.clientX));
      panelRatio = panelPx / rect.width;
    }
    applyPanelRatio();
    tmap.map.invalidateSize();
  };
  const onUp = (ev: PointerEvent): void => {
    splitterEl.classList.remove('dragging');
    workspaceEl.classList.remove('dragging');
    try {
      splitterEl.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
    splitterEl.removeEventListener('pointermove', onMove);
    splitterEl.removeEventListener('pointerup', onUp);
    splitterEl.removeEventListener('pointercancel', onUp);
    try {
      localStorage.setItem(RATIO_KEY, String(panelRatio));
    } catch {
      /* ignore */
    }
    tmap.map.invalidateSize();
  };

  splitterEl.addEventListener('pointermove', onMove);
  splitterEl.addEventListener('pointerup', onUp);
  splitterEl.addEventListener('pointercancel', onUp);
});

splitterEl.addEventListener('dblclick', () => {
  panelRatio = DEFAULT_RATIO;
  applyPanelRatio();
  tmap.map.invalidateSize();
  try {
    localStorage.setItem(RATIO_KEY, String(panelRatio));
  } catch {
    /* ignore */
  }
});

// ---------- 预览模式 ----------
const pvUi = $<HTMLDivElement>('#preview-ui');
const pvTitle = $<HTMLDivElement>('#pv-title');
const pvDateY = $<HTMLInputElement>('#pv-date-y');
const pvDateM = $<HTMLInputElement>('#pv-date-m');
const pvDateD = $<HTMLInputElement>('#pv-date-d');

// 预览的日期过滤是年/月/日全手填：模拟台风本来就不在现实日期上，年份不能从编号推
function clearDateInputs(): void {
  pvDateY.value = '';
  pvDateM.value = '';
  pvDateD.value = '';
}

function readDateInputs(): string {
  const y = pvDateY.value.trim();
  const m = pvDateM.value.trim();
  const d = pvDateD.value.trim();
  if (!y || !m || !d) return '';
  if (!/^\d{4}$/.test(y)) return '';
  const mi = Number(m);
  const di = Number(d);
  if (!Number.isInteger(mi) || mi < 1 || mi > 12) return '';
  if (!Number.isInteger(di) || di < 1 || di > 31) return '';
  const dt = new Date(Number(y), mi - 1, di);
  if (dt.getFullYear() !== Number(y) || dt.getMonth() !== mi - 1 || dt.getDate() !== di) {
    return '';
  }
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${y}-${p2(mi)}-${p2(di)}`;
}

function onDateInput(): void {
  previewDate = readDateInputs();
  refreshPreview();
}
const pvYearSelect = $<HTMLSelectElement>('#pv-year');
const pvListTbody = $<HTMLTableSectionElement>('#pv-list-tbody');
const pvList = $<HTMLDivElement>('#pv-list');
const pvLegend = $<HTMLDivElement>('#pv-legend');

pvLegend.innerHTML = INTENSITY_LEVELS.map(
  (l) => `<span class="legend-item"><i style="background:${l.color}"></i>${l.label}</span>`,
).join('');

function filterByPreviewDate(t: Typhoon): Typhoon {
  if (!previewDate) return t;
  const cutoff = `${previewDate}T23:59`;
  return {
    ...t,
    points: t.points.filter((p) => !p.time || p.time <= cutoff),
    land: (t.land ?? []).filter((l) => !l.land_time || l.land_time <= cutoff),
  };
}

// 预览里勾选出来的所有台风（按数据读取，日期过滤后返回）
function previewShownTyphoons(): Array<{ id: number; typhoon: Typhoon }> {
  const out: Array<{ id: number; typhoon: Typhoon }> = [];
  for (const id of previewIds) {
    const raw = id === previewTyphoonId ? previewTyphoon : db?.getTyphoon(id) ?? null;
    if (raw) out.push({ id, typhoon: filterByPreviewDate(normalizeTyphoon(raw)) });
  }
  return out;
}

function refreshPreview(): void {
  const shown = previewShownTyphoons();
  tmap.renderMany(shown.map((s) => s.typhoon));

  // 顶部标题：每个正在显示的台风各占一行
  pvTitle.replaceChildren(
    ...shown.map((s) => {
      const line = document.createElement('div');
      line.className = 'pv-title-line';
      const last = s.typhoon.points[s.typhoon.points.length - 1];
      const power = last ? (last.power > 17 ? '17级以上' : `${last.power}级`) : '';
      line.textContent =
        `${s.typhoon.tfbh || ''}${s.typhoon.name || ''}` + (power ? `(风力${power})` : '');
      return line;
    }),
  );
  pvTitle.hidden = shown.length === 0;
}

function refreshPreviewList(): void {
  if (!db) return;
  const list = db.listTyphoons();
  const years = Array.from(
    new Set(
      list
        .map((t) => (t.tfbh || '').slice(0, 4))
        .filter((y) => /^\d{4}$/.test(y)),
    ),
  )
    .sort()
    .reverse();

  if (!previewYear) {
    const cy = (previewTyphoon.tfbh || '').slice(0, 4);
    previewYear = years.includes(cy) ? cy : years[0] ?? '';
  }

  if (years.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '全部';
    pvYearSelect.replaceChildren(opt);
    previewYear = '';
  } else {
    pvYearSelect.replaceChildren(
      ...years.map((y) => {
        const o = document.createElement('option');
        o.value = y;
        o.textContent = y;
        return o;
      }),
    );
    pvYearSelect.value = previewYear;
  }

  const rows = list
    .filter((t) => !previewYear || (t.tfbh || '').slice(0, 4) === previewYear)
    // 倒序：编号大的在上（新台风靠前），编号相同按创建先后倒序
    .sort((a, b) => (b.tfbh || '').localeCompare(a.tfbh || '') || b.id - a.id);
  pvListTbody.replaceChildren(
    ...rows.map((t) => {
      const tr = document.createElement('tr');
      const td0 = document.createElement('td');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = previewIds.includes(t.id);
      tr.classList.toggle('checked', cb.checked);
      cb.title = '勾选后与其它台风一起显示在地图上';
      cb.addEventListener('change', () => togglePreviewTyphoon(t.id));
      td0.appendChild(cb);
      const td1 = document.createElement('td');
      td1.textContent = t.tfbh;
      const td2 = document.createElement('td');
      td2.textContent = t.name;
      const td3 = document.createElement('td');
      td3.textContent = t.ename;
      tr.append(td0, td1, td2, td3);
      // 整行都是点击热区：点行任意位置等价于点复选框
      tr.addEventListener('click', (ev) => {
        if (ev.target === cb) return;
        cb.checked = !cb.checked;
        togglePreviewTyphoon(t.id);
      });
      return tr;
    }),
  );
}

function fitPreviewView(): void {
  const pts: [number, number][] = [];
  for (const id of previewIds) {
    const t = id === previewTyphoonId ? previewTyphoon : db?.getTyphoon(id) ?? null;
    if (!t) continue;
    for (const p of t.points) pts.push([p.lat, p.lng]);
  }
  if (pts.length === 0) return;
  if (pts.length === 1) {
    tmap.map.setView(pts[0], 7);
    return;
  }
  tmap.map.fitBounds(pts, { padding: [60, 60], maxZoom: 6 });
}

// 勾选/取消勾选：控制哪些台风同时显示
function togglePreviewTyphoon(id: number): void {
  const i = previewIds.indexOf(id);
  if (i >= 0) {
    previewIds.splice(i, 1);
    if (previewTyphoonId === id) {
      const next = previewIds[previewIds.length - 1];
      previewTyphoonId = next ?? -1;
      const t = next != null ? db?.getTyphoon(next) : null;
      previewTyphoon = normalizeTyphoon(t ?? newTyphoon());
    }
  } else {
    previewIds.push(id);
    previewTyphoonId = id;
    const t = db?.getTyphoon(id) ?? null;
    previewTyphoon = normalizeTyphoon(t ?? newTyphoon());
  }
  refreshPreviewList();
  refreshPreview();
  fitPreviewView();
}


function enterPreview(): void {
  if (!db) return;
  previewMode = true;
  document.body.classList.add('preview-mode');
  pvUi.hidden = false;
  previewDate = '';
  clearDateInputs();
  previewYear = '';
  previewTyphoonId = currentId;
  previewIds.length = 0;
  if (currentId >= 0) previewIds.push(currentId);
  const t = currentId >= 0 ? db.getTyphoon(currentId) : null;
  previewTyphoon = normalizeTyphoon(t ?? newTyphoon());
  pvList.hidden = false;
  refreshPreviewList();
  refreshPreview();
  tmap.map.invalidateSize();
  fitPreviewView();
  window.setTimeout(() => {
    tmap.map.invalidateSize();
    fitPreviewView();
  }, 60);
}

function exitPreview(): void {
  previewMode = false;
  document.body.classList.remove('preview-mode');
  pvUi.hidden = true;
  tmap.map.invalidateSize();
  refreshAll();
}

$<HTMLButtonElement>('#btn-toggle-preview').addEventListener('click', () => enterPreview());
$<HTMLButtonElement>('#pv-exit').addEventListener('click', () => exitPreview());
$<HTMLButtonElement>('#pv-list-close').addEventListener('click', () => {
  pvList.hidden = true;
});
pvYearSelect.addEventListener('change', () => {
  previewYear = pvYearSelect.value;
  refreshPreviewList();
});
for (const el of [pvDateY, pvDateM, pvDateD]) {
  el.addEventListener('input', onDateInput);
  el.addEventListener('change', onDateInput);
}

$<HTMLDivElement>('.pv-toolbar').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button[data-pv]');
  if (!btn) return;
  const action = btn.getAttribute('data-pv');
  if (action === 'history') {
    pvList.hidden = !pvList.hidden;
  } else if (action === 'legend') {
    pvLegend.hidden = !pvLegend.hidden;
  }
});


// ---------- 确认弹窗（危险操作用红色按钮） ----------
const confirmDialogEl = $<HTMLDivElement>('#confirm-dialog');
const confirmTextEl = $<HTMLParagraphElement>('#confirm-text');
const confirmOkEl = $<HTMLButtonElement>('#confirm-ok');
const confirmCancelEl = $<HTMLButtonElement>('#confirm-cancel');
let confirmResolve: ((ok: boolean) => void) | null = null;

function confirmDialog(opts: {
  message: string;
  okText?: string;
  cancelText?: string;
  danger?: boolean;
}): Promise<boolean> {
  confirmTextEl.textContent = opts.message;
  confirmOkEl.textContent = opts.okText ?? '确定';
  confirmCancelEl.textContent = opts.cancelText ?? '取消';
  confirmOkEl.classList.toggle('danger', opts.danger !== false);
  confirmDialogEl.hidden = false;
  confirmOkEl.focus();
  return new Promise<boolean>((resolve) => {
    confirmResolve = resolve;
  });
}

function closeConfirmDialog(ok: boolean): void {
  confirmDialogEl.hidden = true;
  const resolve = confirmResolve;
  confirmResolve = null;
  resolve?.(ok);
}

confirmOkEl.addEventListener('click', () => closeConfirmDialog(true));
confirmCancelEl.addEventListener('click', () => closeConfirmDialog(false));
confirmDialogEl.addEventListener('click', (e) => {
  if (e.target === confirmDialogEl) closeConfirmDialog(false);
});

// ---------- 离线地图 ----------
const OFFLINE_ASKED_KEY = 'decsurf:offline-asked';
const offlineDialog = $<HTMLDivElement>('#offline-dialog');
const offlineStart = $<HTMLButtonElement>('#offline-start');
const offlineClear = $<HTMLButtonElement>('#offline-clear');
const offlineProgress = $<HTMLDivElement>('#offline-progress');
const offlineBarFill = $<HTMLElement>('#offline-bar-fill');
const offlineProgressText = $<HTMLSpanElement>('#offline-progress-text');
const offlineCacheInfo = $<HTMLDivElement>('#offline-cache-info');
let offlineAbort: AbortController | null = null;
// 下载跑完后按钮变成「完成」，再点一下就是关闭弹窗
let offlineDone = false;

function viewScope(): { north: number; south: number; east: number; west: number } {
  const b = tmap.map.getBounds();
  return { north: b.getNorth(), south: b.getSouth(), west: b.getWest(), east: b.getEast() };
}

// 各档次的瓦片清单：z 越小越粗，z8 已经够看细节
function tierTiles(tier: string): TileKey[] {
  if (tier === 'view7') return tilesFor(viewScope(), 3, 7);
  if (tier === 'view8') return tilesFor(viewScope(), 3, 8);
  if (tier === 'world5') return tilesFor('world', 3, 5);
  return [];
}

function refreshOfflineEstimates(): void {
  for (const tier of ['view7', 'view8', 'world5']) {
    const el = document.querySelector<HTMLElement>(`#offline-est-${tier}`);
    if (!el) continue;
    const n = tierTiles(tier).length;
    el.textContent = `（${n.toLocaleString()} 张，约 ${estimateSize(n)}）`;
  }
}

async function refreshOfflineCacheInfo(): Promise<void> {
  const { count, bytes } = await cachedTileStats();
  offlineCacheInfo.textContent = count
    ? `本机已缓存 ${count.toLocaleString()} 张瓦片，约 ${(bytes / 1048576).toFixed(1)} MB`
    : '本机还没有缓存任何瓦片';
  offlineClear.disabled = count === 0;
}

function openOfflineDialog(): void {
  offlineDialog.hidden = false;
  offlineDone = false;
  offlineStart.textContent = '开始下载';
  offlineStart.classList.remove('busy');
  offlineProgress.hidden = true;
  offlineProgressText.textContent = '';
  refreshOfflineEstimates();
  void refreshOfflineCacheInfo();
}

function closeOfflineDialog(): void {
  if (offlineAbort) offlineAbort.abort();
  offlineAbort = null;
  offlineStart.disabled = false;
  offlineStart.classList.remove('busy');
  offlineStart.textContent = '开始下载';
  offlineDialog.hidden = true;
  try {
    localStorage.setItem(OFFLINE_ASKED_KEY, '1');
  } catch {
    /* ignore */
  }
}

$<HTMLButtonElement>('#btn-offline').addEventListener('click', openOfflineDialog);
// 换档次就回到「开始下载」
offlineDialog.addEventListener('change', (e) => {
  const target = e.target as HTMLElement;
  if (target instanceof HTMLInputElement && target.name === 'offline-tier') {
    offlineDone = false;
    offlineStart.textContent = '开始下载';
    offlineStart.classList.remove('busy');
  }
});
$<HTMLButtonElement>('#offline-close').addEventListener('click', closeOfflineDialog);
$<HTMLDivElement>('#offline-progress').addEventListener('click', () => undefined);

offlineStart.addEventListener('click', async () => {
  if (offlineDone) {
    closeOfflineDialog();
    return;
  }
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="offline-tier"]:checked',
  );
  const tier = checked?.value ?? 'none';
  if (tier === 'none') {
    closeOfflineDialog();
    return;
  }
  const keys = tierTiles(tier);
  if (keys.length === 0) return;

  offlineProgress.hidden = false;
  offlineBarFill.style.width = '0%';
  offlineProgressText.textContent = `准备下载 ${keys.length.toLocaleString()} 张瓦片…`;
  offlineStart.disabled = true;
  offlineStart.classList.add('busy');
  offlineStart.textContent = '正在下载…';
  const controller = new AbortController();
  offlineAbort = controller;
  const { ok, failed } = await downloadTiles(
    keys,
    (done, total, fail) => {
      offlineBarFill.style.width = `${Math.round((done / total) * 100)}%`;
      offlineProgressText.textContent = `已处理 ${done.toLocaleString()} / ${total.toLocaleString()} 张（失败 ${fail}）`;
    },
    controller.signal,
  );
  const aborted = controller.signal.aborted;
  offlineAbort = null;
  offlineStart.disabled = false;
  offlineStart.classList.remove('busy');
  if (aborted) {
    offlineStart.textContent = '开始下载';
  } else {
    offlineDone = true;
    offlineStart.textContent = '完成';
  }
  offlineProgressText.textContent = aborted
    ? `已取消（成功 ${ok.toLocaleString()} 张）`
    : `完成：成功 ${ok.toLocaleString()} 张，失败 ${failed} 张`;
  await refreshOfflineCacheInfo();
});

offlineClear.addEventListener('click', async () => {
  const ok = await confirmDialog({
    message: '确定清空本机缓存的全部离线瓦片？之后需要联网才能显示地图。',
    okText: '清空',
    danger: true,
  });
  if (!ok) return;
  {
    await clearTiles();
    await refreshOfflineCacheInfo();
    offlineProgressText.textContent = '已清空本机缓存的离线瓦片';
    offlineProgress.hidden = false;
    offlineBarFill.style.width = '0%';
  }
});

// ---------- 用户协议 ----------
const TERMS_KEY = 'decsurf:terms-agreed';
const TERMS_VERSION = '1';

const termsDialog = $<HTMLDivElement>('#terms-dialog');
const termsTitle = $<HTMLSpanElement>('#terms-title');
const termsVersion = $<HTMLSpanElement>('#terms-version');
const termsBody = $<HTMLDivElement>('#terms-body');
const termsFoot = $<HTMLDivElement>('#terms-foot');
const termsBackFoot = $<HTMLDivElement>('#terms-back-foot');
const termsRefuse = $<HTMLDivElement>('#terms-refuse');
const termsRefuseFoot = $<HTMLDivElement>('#terms-refuse-foot');
const termsCheck = $<HTMLInputElement>('#terms-check');
const termsAccept = $<HTMLButtonElement>('#terms-accept');

type TermsView = 'welcome' | 'terms' | 'license';

// 文案来自 Agreements/*.md，只认标题、段落、**加粗** 和 [文字](terms|license) 两种站内链接
function termLines(md: string): { html: string; title: string; version: string } {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(
        /\[([^\]]+)\]\((terms|license)\)/g,
        '<a href="#" data-terms-view="$2">$1</a>',
      );
  const html: string[] = [];
  let title = '';
  let version = '';
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('# ')) {
      if (!title) title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith('## ')) {
      html.push(`<h4>${inline(line.slice(3))}</h4>`);
    } else if (!version && /^v\d/i.test(line)) {
      version = line;
    } else {
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  return { html: html.join('\n'), title, version };
}

function showTermsView(view: TermsView): void {
  const page = view === 'terms' ? termLines(termsMarkdown) : termLines(welcomeMarkdown);
  if (view === 'license') {
    termsBody.innerHTML = '';
    const pre = document.createElement('pre');
    pre.className = 'terms-license';
    pre.textContent = licenseMarkdown.trim();
    termsBody.append(pre);
    termsTitle.textContent = '许可证';
    termsVersion.textContent = 'Apache-2.0';
  } else {
    termsBody.innerHTML = page.html;
    termsTitle.textContent = page.title;
    termsVersion.textContent = page.version;
  }
  termsBody.hidden = false;
  termsBody.scrollTop = 0;
  termsFoot.hidden = view !== 'welcome';
  termsBackFoot.hidden = view === 'welcome';
  termsRefuse.hidden = true;
  termsRefuseFoot.hidden = true;
}

function agreedToTerms(): boolean {
  try {
    return localStorage.getItem(TERMS_KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
}

function openTermsDialog(): void {
  termsCheck.checked = false;
  termsAccept.disabled = true;
  showTermsView('welcome');
  termsDialog.hidden = false;
}

function maybeAskOffline(): void {
  let asked = false;
  try {
    asked = localStorage.getItem(OFFLINE_ASKED_KEY) === '1';
  } catch {
    asked = true;
  }
  if (!asked) window.setTimeout(() => openOfflineDialog(), 400);
}

termsBody.addEventListener('click', (e) => {
  const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-terms-view]');
  if (!link) return;
  e.preventDefault();
  showTermsView(link.dataset.termsView as TermsView);
});

termsCheck.addEventListener('change', () => {
  termsAccept.disabled = !termsCheck.checked;
});

termsAccept.addEventListener('click', () => {
  try {
    localStorage.setItem(TERMS_KEY, TERMS_VERSION);
  } catch {
    /* ignore */
  }
  termsDialog.hidden = true;
  maybeAskOffline();
});

$<HTMLButtonElement>('#terms-decline').addEventListener('click', () => {
  termsBody.hidden = true;
  termsFoot.hidden = true;
  termsBackFoot.hidden = true;
  termsRefuse.hidden = false;
  termsRefuseFoot.hidden = false;
});

$<HTMLButtonElement>('#terms-back').addEventListener('click', () => showTermsView('welcome'));

$<HTMLButtonElement>('#terms-reopen').addEventListener('click', openTermsDialog);

// ---------- 启动 ----------
async function init(): Promise<void> {
  db = new TyphoonDB();
  await db.init();

  let list = db.listTyphoons();
  if (list.length === 0) {
    const seed = loadLegacy() ?? cloneSample();
    db.createTyphoon(seed);
    await db.flush();
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* ignore */
    }
    list = db.listTyphoons();
  }

  refreshTyphoonSelect();
  let activeId = -1;
  try {
    activeId = Number(localStorage.getItem(ACTIVE_KEY) ?? '');
  } catch {
    activeId = -1;
  }
  const target = list.find((t) => t.id === activeId)?.id ?? list[0]?.id;
  if (target !== undefined) loadTyphoon(target);

  // 首次进入：先读协议，同意之后才问要不要把地图瓦片下到本机
  if (agreedToTerms()) maybeAskOffline();
  else openTermsDialog();
}

void init();
