import type {
  ForecastSet,
  IntensityId,
  IntensityLevel,
  TrackPoint,
  Typhoon,
  WindQuad,
  WindRadius,
} from './types';

// 强度分级与配色，色值取自参考站 typhoon_legend（按风力等级 6~17 映射）
export const INTENSITY_LEVELS: IntensityLevel[] = [
  { id: 'TD',      label: '热带低压',   color: '#00FF03' },
  { id: 'TS',      label: '热带风暴',   color: '#0062FE' },
  { id: 'STS',     label: '强热带风暴', color: '#FDFA00' },
  { id: 'TY',      label: '台风',       color: '#FDAC03' },
  { id: 'STY',     label: '强台风',     color: '#F072F6' },
  { id: 'SuperTY', label: '超强台风',   color: '#FD0002' },
];

// 轨迹线样式（参考站 style.line）
export const TRACK_LINE_STYLE = { color: '#0096FF', weight: 3, opacity: 0.8 } as const;

const INTENSITY_MAP: Record<IntensityId, IntensityLevel> = Object.fromEntries(
  INTENSITY_LEVELS.map((l) => [l.id, l]),
) as Record<IntensityId, IntensityLevel>;

export function intensityOf(id: IntensityId): IntensityLevel {
  return INTENSITY_MAP[id] ?? INTENSITY_LEVELS[0];
}

export function newPoint(overrides: Partial<TrackPoint> = {}): TrackPoint {
  return {
    time: '',
    lng: 125,
    lat: 20,
    strong: 'TS',
    pressure: 1000,
    speed: 20,
    power: 8,
    radius7: 120,
    radius10: 0,
    radius12: 0,
    forecast: [],
    ...overrides,
  };
}

// 从导入的 JSON 中取出台风条目：支持单个台风、台风数组、台风包 { typhoons: [...] }
export function extractTyphoonEntries(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const box = raw as { typhoons?: unknown; points?: unknown; tfbh?: unknown };
    if (Array.isArray(box.typhoons)) return box.typhoons;
    if (Array.isArray(box.points) || typeof box.tfbh === 'string') return [raw];
  }
  throw new Error('不是有效的台风 JSON');
}

// 分享用的 JSON 台风包（同时兼容单个台风 / 台风数组）
export const TYPHOON_PACKAGE_FORMAT = 'decsurf-typhoons';

export function makeTyphoonPackage(typhoons: Typhoon[]): {
  format: string;
  version: number;
  exportedAt: string;
  typhoons: Typhoon[];
} {
  return {
    format: TYPHOON_PACKAGE_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    typhoons,
  };
}

export function newTyphoon(overrides: Partial<Typhoon> = {}): Typhoon {
  return {
    tfbh: '',
    name: '',
    ename: '',
    begin_time: '',
    end_time: '',
    points: [],
    land: [],
    ...overrides,
  };
}

// 预报机构（配色/minZoom 取自参考站 forecast_stations）
export const FORECAST_AGENCIES = ['中国', '日本', '美国', '韩国', '欧洲', '香港', '台湾'] as const;

export interface LatestForecast {
  originIndex: number;
  origin: TrackPoint;
  set: ForecastSet;
}

// 每个机构取最新一份预报：从最后一个轨迹点往前，取该机构首次出现的预报（可在任意轨迹点上）
export function latestForecastByAgency(points: TrackPoint[]): LatestForecast[] {
  const found = new Map<string, LatestForecast>();
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const origin = points[i];
    for (const set of origin.forecast ?? []) {
      if (!found.has(set.sets)) found.set(set.sets, { originIndex: i, origin, set });
    }
  }
  const order = (name: string): number => {
    const i = FORECAST_AGENCIES.indexOf(name as (typeof FORECAST_AGENCIES)[number]);
    return i === -1 ? FORECAST_AGENCIES.length : i;
  };
  return [...found.values()].sort((a, b) => order(a.set.sets) - order(b.set.sets));
}

export const FORECAST_COLORS: Record<string, string> = {
  中国: '#FF4050',
  日本: '#43FF4B',
  美国: '#40DDFF',
  韩国: '#669999',
  欧洲: '#185CBA',
  香港: '#FF66FF',
  台湾: '#FFA040',
};

export const FORECAST_MIN_ZOOM: Record<string, number> = {
  中国: 2,
  日本: 5,
  美国: 5,
  韩国: 5,
  欧洲: 5,
  香港: 5,
  台湾: 5,
};

// 各数值字段的合理区间，用于防止极端/非有限值破坏渲染
export const FIELD_LIMITS: Partial<Record<keyof TrackPoint, [number, number]>> = {
  lng: [-180, 180],
  lat: [-90, 90],
  pressure: [500, 1100],
  speed: [0, 150],
  power: [0, 17],
  radius7: [0, 2000],
  radius10: [0, 1000],
  radius12: [0, 500],
};

// 由风速(m/s)推断风力等级（国标 GB/T 28591，0~17 级）
const POWER_BANDS = [
  0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7, 37.0, 41.5, 46.2, 51.0,
  56.1,
];
export function powerFromSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  let level = 0;
  for (const band of POWER_BANDS) {
    if (speed >= band) level += 1;
  }
  return Math.min(level, 17);
}

// 由风速(m/s)推断强度等级（中央气象台标准）
export function intensityFromSpeed(speed: number): IntensityId {
  if (!Number.isFinite(speed)) return 'TD';
  if (speed < 17.2) return 'TD';
  if (speed < 24.5) return 'TS';
  if (speed < 32.7) return 'STS';
  if (speed < 41.5) return 'TY';
  if (speed < 51.0) return 'STY';
  return 'SuperTY';
}

export function clampField(field: keyof TrackPoint, value: number): number {
  const v = Number.isFinite(value) ? value : 0;
  const lim = FIELD_LIMITS[field];
  return lim ? Math.max(lim[0], Math.min(lim[1], v)) : v;
}

// 风圈输入解析：单值，或 "东北,东南,西南,西北"（逗号分隔，允许空格）
export function parseRadiusInput(input: string): WindRadius | null {
  const parts = input.split(/[,，\s]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const nums = parts.map((s) => Number(s));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  if (nums.length === 1) return nums[0];
  if (nums.length === 4) return [nums[0], nums[1], nums[2], nums[3]];
  return null;
}

export function formatRadiusValue(r: WindRadius): string {
  return Array.isArray(r) ? r.join(',') : String(r);
}

export function clampRadiusValue(
  field: 'radius7' | 'radius10' | 'radius12',
  r: WindRadius,
): WindRadius {
  if (Array.isArray(r)) {
    return r.map((n) => clampField(field, Number(n))) as WindQuad;
  }
  return clampField(field, Number(r));
}

// 弹窗展示用文本
export function radiusToText(r: WindRadius): string {
  return Array.isArray(r) ? r.join(',') : String(r);
}

/* ---------- 时间工具（本地时间字符串 YYYY-MM-DDTHH:MM，一律整点） ---------- */

const pad = (n: number) => String(n).padStart(2, '0');

// 官方时间都是整点，分钟固定为 00
function toLocalInput(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, '0');
  return `${y}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

export function nowLocalInput(): string {
  return toLocalInput(new Date());
}

// 台风年份取自编号前四位（202601 → 2026），没有合法编号时返回 null
export function typhoonYear(tfbh: string): number | null {
  const m = /^(\d{4})/.exec(tfbh ?? '');
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 1000 && y <= 9999 ? y : null;
}

// 时间输入框显示格式：年份等于编号年份时只写 01-01 08:00，跨年才带上年份
export function formatTimeInput(timeStr: string, year?: number | null): string {
  if (!timeStr) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/.exec(timeStr);
  if (!m) return timeStr.replace('T', ' ');
  return year != null && Number(m[1]) === year
    ? `${m[2]}-${m[3]} ${m[4]}`
    : `${m[1]}-${m[2]}-${m[3]} ${m[4]}`;
}

// 解析手工输入的时间：01-01 08 用编号年份补全；也可写全 2026-01-01 08:00 / 2026/1/1 8:00
// 分钟一律归零（官方时间只有整点），写的 08:30 会落成 08:00
export function parseTimeInput(input: string, year?: number | null): string | null {
  let s = input.trim().replace(/[年月]/g, '-').replace(/日/g, ' ').replace(/[时分]/g, ':');
  if (year != null) {
    const short = /^(\d{1,2})[-/.](\d{1,2})(?:[T ]+(\d{1,2})(?::(\d{1,2}))?)?$/.exec(s);
    if (short) {
      const time = short[3] ? ` ${short[3]}${short[4] ? `:${short[4]}` : ''}` : '';
      s = `${year}-${short[1]}-${short[2]}${time}`;
    }
  }
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]+(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?)?$/.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi] = [
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
    m[4] ? Number(m[4]) : 0,
    m[5] ? Number(m[5]) : 0,
  ];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const probe = new Date(y, mo - 1, d, h, 0);
  if (probe.getMonth() !== mo - 1 || probe.getDate() !== d) return null;
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${String(y).padStart(4, '0')}-${p2(mo)}-${p2(d)}T${p2(h)}:00`;
}

// 规范化已存的时间：年份不足四位（早期手工输入留下的 2-12-31T17:00）用编号年份补上，分钟归零
export function normalizeTime(timeStr: string, year?: number | null): string {
  const s = (timeStr ?? '').trim();
  if (!s) return '';
  const m = /^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,2})/.exec(s);
  if (!m || m[1].length === 4) return parseTimeInput(s, year) ?? s;
  const y = year != null ? String(year) : m[1].padStart(4, '0');
  return parseTimeInput(`${y}${s.slice(m[1].length)}`, year) ?? s;
}

// 把时间的年份换成给定年份（月、日、时、分不变）
export function withYear(timeStr: string, year: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(timeStr ?? '');
  if (!m) return timeStr;
  return `${String(year).padStart(4, '0')}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
}

// 把时间字符串整体平移 deltaMs 毫秒（整点对齐）
export function shiftTime(timeStr: string, deltaMs: number): string {
  if (!timeStr) return timeStr;
  const d = new Date(timeStr);
  if (Number.isNaN(d.getTime())) return timeStr;
  return toLocalInput(new Date(d.getTime() + deltaMs));
}

export function addHours(timeStr: string, hours: number): string {
  const d = timeStr ? new Date(timeStr) : new Date();
  if (Number.isNaN(d.getTime())) return nowLocalInput();
  d.setHours(d.getHours() + hours);
  return toLocalInput(d);
}

// 24 小时警戒线（[lat, lng]，坐标为参考站 warn_line 原始数据）
export const WARN_LINE_24H: [number, number][] = [
  [0, 105],
  [4.5, 113],
  [11, 119],
  [18, 119],
  [22, 127],
  [34, 127],
];

// 警戒线在给定纬度上的经度（线段线性插值；超出端点纬度时取端点经度）
function warnLine24hLngAt(lat: number): number {
  const pts = WARN_LINE_24H;
  if (lat <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    const [lat0, lng0] = pts[i - 1];
    const [lat1, lng1] = pts[i];
    if (lat <= lat1) {
      if (lat1 === lat0) return lng1;
      return lng0 + ((lat - lat0) / (lat1 - lat0)) * (lng1 - lng0);
    }
  }
  return pts[pts.length - 1][1];
}

// 台风在 24 小时警戒线内：位于该线以西（靠近中国大陆一侧）
export function isInside24hWarnLine(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lng <= warnLine24hLngAt(lat);
}

// 参考站实况时间间隔：警戒线内 1 小时，线外 3 小时；
// 但热带低压（TD）及更低级别即使在警戒线内也仍用 3 小时
export function trackIntervalHours(lat: number, lng: number, strong?: IntensityId): number {
  if (strong === 'TD') return 3;
  return isInside24hWarnLine(lat, lng) ? 1 : 3;
}

export function formatTime(timeStr: string): string {
  if (!timeStr) return '—';
  const d = new Date(timeStr);
  if (Number.isNaN(d.getTime())) return timeStr;
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 弹窗标题时间格式（参考站：M月d日h时，分钟非 0 时追加 m分）
export function formatPointTitleTime(timeStr: string): string {
  if (!timeStr) return '-';
  const d = new Date(timeStr);
  if (Number.isNaN(d.getTime())) return timeStr;
  const base = `${d.getMonth() + 1}月${d.getDate()}日${pad(d.getHours())}时`;
  const min = d.getMinutes();
  return min === 0 ? base : `${base}${pad(min)}分`;
}

// 最新点时间标注（参考站：M月d日h时）
export function formatLastTimeLabel(timeStr: string): string {
  if (!timeStr) return '';
  const d = new Date(timeStr);
  if (Number.isNaN(d.getTime())) return timeStr;
  return `${d.getMonth() + 1}月${d.getDate()}日${pad(d.getHours())}时`;
}

// 台风编号统一为 6 位：4 位输入按世纪规则补齐（前两位 >=50 → 19xx，否则 20xx）
export function normalizeTfbh(input: string): string | null {
  const s = input.trim().replace(/\s+/g, '');
  if (/^\d{6}$/.test(s)) return s;
  if (/^\d{4}$/.test(s)) {
    const yy = Number(s.slice(0, 2));
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    return `${year}${s.slice(2)}`;
  }
  return null;
}

// 根据轨迹点重算起止时间
export function deriveTimes(typhoon: Typhoon): void {
  const times = typhoon.points.map((p) => p.time).filter(Boolean).sort();
  typhoon.begin_time = times[0] ?? '';
  typhoon.end_time = times[times.length - 1] ?? '';
}

/* ---------- 示例台风 ---------- */

export const SAMPLE_TYPHOON: Typhoon = {
  tfbh: '202601',
  name: '模拟台风',
  ename: 'Demo',
  begin_time: '',
  end_time: '',
  points: [
    newPoint({ time: '2026-07-18T08:00', lng: 135.0, lat: 18.0, strong: 'TD',  pressure: 1002, speed: 15, power: 7,  radius7: 100, radius10: 0 }),
    newPoint({ time: '2026-07-18T20:00', lng: 131.5, lat: 18.8, strong: 'TS',  pressure: 998,  speed: 20, power: 8,  radius7: 150, radius10: 0 }),
    newPoint({ time: '2026-07-19T08:00', lng: 128.0, lat: 19.8, strong: 'STS', pressure: 985,  speed: 28, power: 10, radius7: 200, radius10: 60 }),
    newPoint({ time: '2026-07-19T20:00', lng: 124.5, lat: 21.0, strong: 'TY',  pressure: 965,  speed: 38, power: 12, radius7: [250, 230, 200, 240], radius10: 100, radius12: 20 }),
    newPoint({ time: '2026-07-20T08:00', lng: 121.0, lat: 22.3, strong: 'STY', pressure: 945,  speed: 48, power: 14, radius7: 300, radius10: 130, radius12: 30 }),
    newPoint({ time: '2026-07-20T20:00', lng: 118.5, lat: 23.8, strong: 'TY',  pressure: 970,  speed: 35, power: 12, radius7: 220, radius10: 80 }),
    newPoint({ time: '2026-07-21T08:00', lng: 117.0, lat: 25.0, strong: 'TS',  pressure: 995,  speed: 18, power: 8,  radius7: [120, 100, 80, 110], radius10: 0 }),
  ],
  land: [],
};
