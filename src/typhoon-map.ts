import L from 'leaflet';
import { createTileLayer } from './tiles';
import 'leaflet/dist/leaflet.css';
import type { Landing, TrackPoint, Typhoon, WindQuad, WindRadius } from './types';
import {
  INTENSITY_LEVELS,
  intensityOf,
  radiusToText,
  formatPointTitleTime,
  formatLastTimeLabel,
  TRACK_LINE_STYLE,
  FORECAST_COLORS,
  FORECAST_MIN_ZOOM,
  WARN_LINE_24H,
  latestForecastByAgency,
} from './typhoon-model';

export interface TyphoonMapOptions {
  onMapClick?: (latlng: L.LatLng) => void;
  onMapLongPress?: (latlng: L.LatLng, x: number, y: number) => void;
  onMapContextMenu?: (latlng: L.LatLng, x: number, y: number) => void;
  onPointSelect?: (index: number) => void;
  onPointContextMenu?: (index: number, x: number, y: number) => void;
  onPointDragEnd?: (index: number, latlng: L.LatLng) => void;
}

const KM_PER_RADIAN = 6371.0088;

// 触屏长按（当作右键）：按住多久算长按、手指挪多远算拖图、离点多远还算按在点上
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 10;
const LONG_PRESS_RADIUS = 26;
// 触屏双击（当作双击加点）：两次点击的最大间隔和位移
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLOP = 32;
export function haversineKm(a: L.LatLng, b: L.LatLng): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * KM_PER_RADIAN * Math.asin(Math.min(1, Math.sqrt(h)));
}

// 从一点按方位角（正北为 0，顺时针）和距离（km）推算另一点
function destinationPoint(
  lat: number,
  lng: number,
  bearingDeg: number,
  distKm: number,
): [number, number] {
  const delta = distKm / KM_PER_RADIAN;
  const theta = (bearingDeg * Math.PI) / 180;
  const phi1 = (lat * Math.PI) / 180;
  const lambda1 = (lng * Math.PI) / 180;
  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta),
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2),
    );
  return [(phi2 * 180) / Math.PI, (lambda2 * 180) / Math.PI];
}

function hasRadius(r: WindRadius): boolean {
  return Array.isArray(r) ? r.some((n) => n > 0) : r > 0;
}

// 经纬网格：各缩放级别对应的网格间隔（度），取自参考站 Graticule
const GRATICULE_INTERVALS: Record<number, number> = {
  2: 20, 3: 20, 4: 20, 5: 10, 6: 5, 7: 2, 8: 1, 9: 0.5, 10: 0.5, 11: 0.2, 12: 0.1,
};

function formatGridNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatLandTime(timeStr: string): string {
  if (!timeStr) return '';
  const d = new Date(timeStr);
  if (Number.isNaN(d.getTime())) return timeStr;
  const p = (n: number) => String(n).padStart(2, '0');
  const base = `${d.getMonth() + 1}月${d.getDate()}日${p(d.getHours())}时`;
  const min = d.getMinutes();
  return min === 0 ? base : `${base}${min}分`;
}

function landingText(name: string, land: Landing): string {
  return `台风“${name}”${formatLandTime(land.land_time)}前后在${
    land.position || '（地点）'
  }登陆`;
}

interface WarnLine {
  title: string;
  color: string;
  weight: number;
  opacity: number;
  dashArray?: number[];
  points: [number, number][];
  label: {
    latlng: [number, number];
    iconSize: [number, number];
    iconAnchor: [number, number];
    minZoom: number;
  };
}

// 24/48 小时警戒线（坐标、颜色、虚线取自参考站 warn_line）
const WARN_LINES: WarnLine[] = [
  {
    title: '热带气旋警戒线',
    color: '#FF7F50',
    weight: 1,
    opacity: 0.9,
    dashArray: [8, 2],
    points: [[30, 110], [18.3, 110], [18.3, 120], [20, 125], [25, 130], [30, 130], [30, 110]],
    label: { latlng: [29, 130], iconSize: [21, 21], iconAnchor: [6, 20], minZoom: 5 },
  },
  {
    title: '24小时警戒线',
    color: 'red',
    weight: 1,
    opacity: 0.8,
    points: WARN_LINE_24H,
    label: { latlng: [28, 127], iconSize: [21, 18], iconAnchor: [6, 20], minZoom: 5 },
  },
  {
    title: '48小时警戒线',
    color: 'green',
    weight: 1,
    opacity: 0.9,
    dashArray: [8, 2],
    points: [[0, 105], [0, 120], [15, 132], [34, 132]],
    label: { latlng: [28, 132], iconSize: [21, 18], iconAnchor: [6, 20], minZoom: 5 },
  },
];

type PixelRadii = [number, number, number, number];

interface WindCircleInternals {
  _map: L.Map;
  _latlng: L.LatLng;
  _point: L.Point;
  _pxBounds: L.Bounds;
  _radius: number;
  _renderer: {
    _setPath?: (layer: L.Layer, path: string) => void;
    _updateCircle?: (layer: L.Layer) => void;
  };
  _empty(): boolean;
  _clickTolerance(): number;
}

// 四象限风圈：沿用参考站 DirectionWindCircle 的做法，用 SVG 圆弧命令绘制，
// 任意缩放级别下弧线都是真正的圆弧（不是折线近似）。
class DirectionWindCircle extends L.Circle {
  private readonly quadKm: WindQuad;
  private pixelRadii: PixelRadii = [1, 1, 1, 1];

  constructor(
    latlng: L.LatLngExpression,
    quadKm: WindQuad,
    options: L.CircleMarkerOptions,
  ) {
    super(latlng, { ...options, radius: Math.max(...quadKm) * 1000 });
    this.quadKm = quadKm;
  }

  // Leaflet 内部钩子：按四象限分别算出像素半径
  protected _project(): void {
    const self = this as unknown as WindCircleInternals;
    const map = self._map;
    const latlng = self._latlng;
    const point = map.latLngToLayerPoint(latlng);
    self._point = point;
    this.pixelRadii = this.quadKm.map((km, q) => {
      const [lat, lng] = destinationPoint(
        latlng.lat,
        latlng.lng,
        q * 90 + 45,
        Math.min(km, 3000),
      );
      const p = map.latLngToLayerPoint(L.latLng(lat, lng));
      return Math.max(point.distanceTo(p), 1);
    }) as PixelRadii;
    const r = Math.max(...this.pixelRadii);
    self._radius = r;
    const w = r + self._clickTolerance();
    self._pxBounds = L.bounds(point.subtract([w, w]), point.add([w, w]));
  }

  // Leaflet 内部钩子：输出 SVG 路径（四个象限各一段圆弧）
  protected _updatePath(): void {
    const self = this as unknown as WindCircleInternals;
    if (self._empty() || !self._renderer._setPath) {
      self._renderer._updateCircle?.(this);
      return;
    }
    self._renderer._setPath(this, this.arcPath());
  }

  private arcPath(): string {
    const center = (this as unknown as WindCircleInternals)._point;
    const radii = this.pixelRadii;
    const at = (bearing: number, r: number): L.Point => {
      const a = ((bearing - 90) * Math.PI) / 180;
      return L.point(
        Math.round(center.x + Math.cos(a) * r),
        Math.round(center.y + Math.sin(a) * r),
      );
    };
    let d = '';
    for (let q = 0; q < 4; q++) {
      const start = at(q * 90, radii[q]);
      const end = at((q + 1) * 90, radii[q]);
      d += q === 0 ? `M${start.x},${start.y}` : `L${start.x},${start.y}`;
      d += `A ${radii[q]},${radii[q]}, 0, 0, 1, ${end.x},${end.y} `;
    }
    return `${d}z`;
  }
}

// 点击弹窗内容，结构参照参考站 typhoonPopup
function popupHtml(name: string, p: TrackPoint, titleOverride?: string): string {
  const level = intensityOf(p.strong);
  const lngText = `${p.lng < 0 ? '西经' : '东经'}${Math.abs(p.lng)}°`;
  const latText = `${p.lat < 0 ? '南纬' : '北纬'}${Math.abs(p.lat)}°`;
  const powerText = p.power > 17 ? '17级以上' : `${p.power}级`;

  const rows: Array<[string, string]> = [
    ['中心位置：', `${lngText}&nbsp;&nbsp;&nbsp;${latText}`],
    ['风速风力：', `${p.speed}米/秒,${powerText}（${level.label}）`],
    ['中心气压：', `${p.pressure}百帕`],
  ];
  const radii: string[] = [];
  if (hasRadius(p.radius7)) radii.push(`7级${radiusToText(p.radius7)}公里`);
  if (hasRadius(p.radius10)) radii.push(`10级${radiusToText(p.radius10)}公里`);
  if (hasRadius(p.radius12)) radii.push(`12级${radiusToText(p.radius12)}公里`);
  if (radii.length) rows.push(['风圈半径：', radii.join('<br/>')]);

  const body = rows
    .map(
      ([label, value], idx) =>
        `${idx ? '<div class="typhoonPopupContonthr"></div>' : ''}` +
        `<div><table><tr><td class="typhoonPopupLabel">${label}</td>` +
        `<td class="typhoonPopupValue">${value}</td></tr></table></div>`,
    )
    .join('');

  return (
    `<div class="typhoonPopupContont">` +
    `<div class="typhoonPopupTitle">${
      titleOverride ?? `[${name || '-'}]&nbsp;${formatPointTitleTime(p.time)}`
    }` +
    `<span class="typhoonPopupClose"></span></div>` +
    body +
    `</div>`
  );
}

export class TyphoonMap {
  readonly map: L.Map;
  private suppressClickUntil = 0;
  private suppressMapClickUntil = 0;
  private layerGroup: L.LayerGroup;
  private graticuleLayer: L.LayerGroup;
  private warnLayer: L.LayerGroup;
  private markers: L.Marker[] = [];
  private points: TrackPoint[] = [];
  private yuntuanMarker: L.Marker | null = null;
  private yuntuanMarkers: L.Marker[] = [];
  private labelMarkers: Array<{ marker: L.Marker; minZoom: number; layer: L.LayerGroup }> = [];
  private staticLabelMarkers: Array<{ marker: L.Marker; minZoom: number; layer: L.LayerGroup }> = [];
  private forecastLayer: L.LayerGroup;
  private forecastGroups: Array<{ group: L.LayerGroup; minZoom: number }> = [];
  private typhoonName = '';
  private popupEl: HTMLDivElement | null = null;
  private popupLatLng: L.LatLng | null = null;
  private options: TyphoonMapOptions;

  constructor(container: HTMLElement, options: TyphoonMapOptions = {}) {
    this.options = options;
    this.map = L.map(container, {
      center: [24.46325, 120.89355],
      zoom: 4,
      minZoom: 3,
      worldCopyJump: true,
      doubleClickZoom: false,
    });

    // 底图瓦片取自参考站配置（高德地图）；走本地缓存，看过的瓦片离线也能显示
    createTileLayer().addTo(this.map);

    this.layerGroup = L.layerGroup().addTo(this.map);
    this.graticuleLayer = L.layerGroup().addTo(this.map);
    this.drawGraticule();

    this.warnLayer = L.layerGroup().addTo(this.map);
    this.addWarnLines();
    this.forecastLayer = L.layerGroup().addTo(this.map);

    this.map.on('dblclick', (e: L.LeafletMouseEvent) => {
      if (Date.now() < this.suppressMapClickUntil) return;
      this.options.onMapClick?.(e.latlng);
    });
    this.map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      const oe = e.originalEvent as MouseEvent;
      L.DomEvent.preventDefault(oe);
      this.options.onMapContextMenu?.(e.latlng, oe.clientX, oe.clientY);
    });
    this.map.on('click', () => this.closePopup());
    this.map.on('move', () => this.positionPopup());
    this.map.on('zoomend', () => {
      this.updateLabelVisibility();
      this.updateForecastVisibility();
    });
    this.map.on('moveend', () => this.drawGraticule());

    this.setupTouchGestures();
  }

  // 触屏手势：长按轨迹点 = 电脑上的右键，连点两下地图空白 = 电脑上的双击加点
  private setupTouchGestures(): void {
    const container = this.map.getContainer();
    let timer: number | undefined;
    let origin: { x: number; y: number } | null = null;
    let moved = false;
    let longPressFired = false;
    let lastTap: { t: number; x: number; y: number } | null = null;

    const cancelTimer = (): void => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };

    const latLngAt = (x: number, y: number): L.LatLng => {
      const rect = container.getBoundingClientRect();
      return this.map.containerPointToLatLng([x - rect.left, y - rect.top]);
    };

    container.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      cancelTimer();
      origin = { x: e.clientX, y: e.clientY };
      moved = false;
      longPressFired = false;
      const at = origin;
      timer = window.setTimeout(() => {
        timer = undefined;
        longPressFired = true;
        // 松手时 Leaflet 还会补一个 click，别让它把弹窗也弹出来
        this.suppressClickUntil = Date.now() + 800;
        const index = this.pointAt(at.x, at.y);
        if (index === undefined) {
          this.options.onMapLongPress?.(latLngAt(at.x, at.y), at.x, at.y);
          return;
        }
        this.options.onPointSelect?.(index);
        this.options.onPointContextMenu?.(index, at.x, at.y);
      }, LONG_PRESS_MS);
    });

    container.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' || !origin) return;
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > LONG_PRESS_SLOP) {
        moved = true;
        cancelTimer();
      }
    });

    container.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch') return;
      cancelTimer();
      origin = null;
      if (moved || longPressFired) {
        lastTap = null;
        return;
      }
      const now = Date.now();
      const isDoubleTap =
        lastTap !== null &&
        now - lastTap.t <= DOUBLE_TAP_MS &&
        Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <= DOUBLE_TAP_SLOP;
      lastTap = isDoubleTap ? null : { t: now, x: e.clientX, y: e.clientY };
      if (!isDoubleTap) return;
      // 连点在轨迹点上是选点，不当加点
      if (this.pointAt(e.clientX, e.clientY) !== undefined) return;
      // Leaflet 自己可能也补一个 dblclick，别一次连点加出两个点
      this.suppressMapClickUntil = Date.now() + 600;
      this.suppressClickUntil = Date.now() + 400;
      this.options.onMapClick?.(latLngAt(e.clientX, e.clientY));
    });

    container.addEventListener('pointercancel', () => {
      cancelTimer();
      origin = null;
      lastTap = null;
    });
  }

  // 长按位置附近（一个指尖的容差）最近的轨迹点
  private pointAt(x: number, y: number): number | undefined {
    let best: number | undefined;
    let bestDist = LONG_PRESS_RADIUS;
    this.markers.forEach((marker, i) => {
      const el = marker.getElement();
      if (!el) return;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (d <= bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  render(typhoon: Typhoon, selectedIndex: number, editable = true): void {
    this.closePopup();
    this.layerGroup.clearLayers();
    this.forecastLayer.clearLayers();
    this.forecastGroups = [];
    this.markers = [];
    this.labelMarkers = [];
    this.yuntuanMarkers = [];
    this.yuntuanMarker = null;
    this.typhoonName = typhoon.name;

    const points = typhoon.points;
    this.points = points;

    // 风圈只画最后一个（最新）轨迹点
    const lastPoint = points[points.length - 1];
    if (lastPoint) this.drawWindCircles(lastPoint);

    // 轨迹线：单色（参考站 style.line）
    if (points.length > 1) {
      L.polyline(
        points.map((p) => [p.lat, p.lng] as [number, number]),
        { ...TRACK_LINE_STYLE, lineJoin: 'round' },
      ).addTo(this.layerGroup);
    }

    // 轨迹点（可拖拽）
    points.forEach((p, i) => {
      const level = intensityOf(p.strong);
      const marker = L.marker([p.lat, p.lng], {
        draggable: editable,
        icon: L.divIcon({
          className: 'tf-marker',
          html: `<span class="tf-dot" style="background:${level.color}"></span>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
        zIndexOffset: i === selectedIndex ? 1000 : 0,
      })
        .addTo(this.layerGroup);

      marker.on('click', () => {
        if (Date.now() < this.suppressClickUntil) return;
        this.options.onPointSelect?.(i);
        this.openPopup(i);
      });
      marker.on('contextmenu', (e) => {
        L.DomEvent.stopPropagation(e.originalEvent);
        this.options.onPointSelect?.(i);
        const oe = e.originalEvent as MouseEvent;
        this.options.onPointContextMenu?.(i, oe.clientX, oe.clientY);
      });
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        this.options.onPointDragEnd?.(i, ll);
      });

      if (i === selectedIndex) {
        marker.getElement()?.classList.add('selected');
      }
      this.markers.push(marker);
    });

    // 旋转的台风眼始终固定在最后一个（最新时间）轨迹点
    this.updateYuntuan(points.length ? points.length - 1 : -1);

    this.addPointLabels(lastPoint, points.length);

    this.drawForecast(typhoon);
    this.drawLandings(typhoon);
  }

  // 预览模式：同时绘制多个台风（不可编辑，点击点可看弹窗）
  renderMany(typhoons: Typhoon[]): void {
    this.closePopup();
    this.layerGroup.clearLayers();
    this.forecastLayer.clearLayers();
    this.forecastGroups = [];
    this.markers = [];
    this.labelMarkers = [];
    this.yuntuanMarkers = [];
    this.yuntuanMarker = null;
    this.typhoonName = typhoons[0]?.name ?? '';

    for (const t of typhoons) {
      const points = t.points;
      if (!points.length) continue;
      const last = points[points.length - 1];

      if (points.length > 1) {
        L.polyline(
          points.map((p) => [p.lat, p.lng] as [number, number]),
          { ...TRACK_LINE_STYLE, lineJoin: 'round' },
        ).addTo(this.layerGroup);
      }

      points.forEach((p) => {
        const level = intensityOf(p.strong);
        const marker = L.marker([p.lat, p.lng], {
          icon: L.divIcon({
            className: 'tf-marker',
            html: `<span class="tf-dot" style="background:${level.color}"></span>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
        }).addTo(this.layerGroup);
        marker.on('click', () => {
          this.openPopupAt(L.latLng(p.lat, p.lng), popupHtml(t.name, p));
        });
        this.markers.push(marker);
      });

      this.drawWindCircles(last);
      this.addYuntuanFor(t);
      this.addPointLabels(last, points.length);
      this.drawForecast(t);
      this.drawLandings(t);
    }

    this.updateLabelVisibility();
    this.updateForecastVisibility();
  }

  // 多台风模式下的台风眼（每个台风固定在其最新点）
  private addYuntuanFor(typhoon: Typhoon): void {
    const points = typhoon.points;
    const p = points[points.length - 1];
    if (!p) return;
    const levelIdx = Math.max(0, INTENSITY_LEVELS.findIndex((l) => l.id === p.strong));
    const marker = L.marker([p.lat, p.lng], {
      icon: L.divIcon({
        className: 'tf-yuntuan-wrap',
        html: `<span class="tf-yuntuan" style="background-position:-${35 * levelIdx}px 0"></span>`,
        iconSize: [51, 51],
        iconAnchor: [25.5, 25.5],
      }),
      zIndexOffset: 2000,
    })
      .addTo(this.layerGroup)
      .on('click', () => {
        this.openPopupAt(L.latLng(p.lat, p.lng), popupHtml(typhoon.name, p));
      });
    this.yuntuanMarkers.push(marker);
  }

  // 登陆小旗（旧版样式：flag.png + .landing 气泡）
  private drawLandings(typhoon: Typhoon): void {
    for (const land of typhoon.land ?? []) {
      const info = escapeHtml(landingText(typhoon.name, land));
      const html =
        `<img src="/flag.png" class="landing-flag" style="width:26px;height:24px;margin-left:-13px;margin-top:-25px" />` +
        `<div class="landing"><div>${info}</div><div class="landing-border"></div></div>`;
      const marker = L.marker([land.lat, land.lng], {
        icon: L.divIcon({
          className: 'landing-marker',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
        zIndexOffset: 500,
      }).addTo(this.layerGroup);
      const el = marker.getElement();
      el?.querySelector('.landing-flag')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        el.querySelector('.landing')?.classList.toggle('is-hidden');
      });
    }
  }

  // 预报路径（参照参考站 _drawForecastPath）：每个机构取最新一份（可在任意轨迹点上）
  private drawForecast(typhoon: Typhoon): void {
    const typhoonName = typhoon.name;
    for (const { origin, set } of latestForecastByAgency(typhoon.points)) {
      const color = FORECAST_COLORS[set.sets] ?? '#FF4050';
      const group = L.layerGroup();
      const latlngs: L.LatLngExpression[] = [];
      latlngs.push([origin.lat, origin.lng]);
      for (const fp of set.points) latlngs.push([fp.lat, fp.lng]);
      if (latlngs.length > 1) {
        L.polyline(latlngs, {
          color,
          weight: 2,
          opacity: 0.8,
          dashArray: '10 8',
          lineCap: 'square',
          interactive: false,
        }).addTo(group);
      }
      set.points.forEach((fp) => {
        const level = intensityOf(fp.strong);
        const marker = L.marker([fp.lat, fp.lng], {
          icon: L.divIcon({
            className: 'tf-marker',
            html: `<span class="tf-dot" style="background:${level.color}"></span>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
        }).addTo(group);
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          this.openPopupAt(
            L.latLng(fp.lat, fp.lng),
            popupHtml(
              typhoonName,
              fp,
              `[${set.sets}预报]&nbsp;${formatPointTitleTime(fp.time)}`,
            ),
          );
        });
      });
      group.addTo(this.forecastLayer);
      this.forecastGroups.push({
        group,
        minZoom: FORECAST_MIN_ZOOM[set.sets] ?? 5,
      });
    }
    this.updateForecastVisibility();
  }

  private updateForecastVisibility(): void {
    const zoom = this.map.getZoom();
    for (const { group, minZoom } of this.forecastGroups) {
      const has = this.forecastLayer.hasLayer(group);
      if (zoom >= minZoom && !has) this.forecastLayer.addLayer(group);
      else if (zoom < minZoom && has) this.forecastLayer.removeLayer(group);
    }
  }

  // 放大后显示的文字：风圈名称 + 最新时间（参考站 minZoom 6）
  private addPointLabels(lastPoint: TrackPoint | undefined, pointCount: number): void {
    if (lastPoint) {
      const levels: Array<[WindRadius, string]> = [
        [lastPoint.radius7, '7级风圈'],
        [lastPoint.radius10, '10级风圈'],
        [lastPoint.radius12, '12级风圈'],
      ];
      for (const [r, text] of levels) {
        const maxR = Array.isArray(r) ? Math.max(...r) : r;
        if (!Number.isFinite(maxR) || maxR <= 0) continue;
        const [northLat, northLng] = destinationPoint(
          lastPoint.lat,
          lastPoint.lng,
          0,
          Math.min(maxR, 3000),
        );
        const marker = L.marker([northLat, northLng], {
          icon: L.divIcon({
            className: 'tf-windlabel',
            html: text,
            iconSize: [50, 14],
            iconAnchor: [25, 6],
          }),
          interactive: false,
        }).addTo(this.layerGroup);
        this.labelMarkers.push({ marker, minZoom: 6, layer: this.layerGroup });
      }

      if (pointCount > 2) {
        const marker = L.marker([lastPoint.lat, lastPoint.lng], {
          icon: L.divIcon({
            className: 'tf-lasttime',
            html: formatLastTimeLabel(lastPoint.time),
            iconAnchor: [-20, 6],
          }),
          interactive: false,
          zIndexOffset: 400,
        }).addTo(this.layerGroup);
        this.labelMarkers.push({ marker, minZoom: 6, layer: this.layerGroup });
      }
    }
    this.updateLabelVisibility();
  }

  private updateLabelVisibility(): void {
    const zoom = this.map.getZoom();
    for (const { marker, minZoom, layer } of [
      ...this.labelMarkers,
      ...this.staticLabelMarkers,
    ]) {
      const has = layer.hasLayer(marker);
      if (zoom >= minZoom && !has) layer.addLayer(marker);
      else if (zoom < minZoom && has) layer.removeLayer(marker);
    }
  }

  // 24/48 小时警戒线（参照参考站 warn_line）
  private addWarnLines(): void {
    // 国际日期变更线（180° 经线）：沿用警戒线的样式（细线 + 虚线 + 竖排标签），黄色
    for (const lng of [180, -180]) {
      L.polyline(
        [[-60, lng], [60, lng]],
        {
          color: '#D4A017',
          weight: 1,
          opacity: 0.9,
          dashArray: '8 2',
          lineCap: 'square',
          interactive: false,
        },
      )
        .addTo(this.warnLayer)
        .bringToBack();
      const marker = L.marker([30, lng], {
        icon: L.divIcon({
          className: 'tf-warnlabel',
          html: `<span style="color:#D4A017;font-size:12px">国际日期变更线</span>`,
          iconSize: [21, 21],
          iconAnchor: [6, 20],
        }),
        interactive: false,
      }).addTo(this.warnLayer);
      this.staticLabelMarkers.push({ marker, minZoom: 5, layer: this.warnLayer });
    }

    for (const line of WARN_LINES) {
      const path = L.polyline(line.points, {
        color: line.color,
        weight: line.weight,
        opacity: line.opacity,
        dashArray: line.dashArray ? line.dashArray.join(' ') : undefined,
        lineCap: line.dashArray ? 'square' : 'round',
        interactive: false,
      }).addTo(this.warnLayer);
      path.bringToBack();

      const marker = L.marker(line.label.latlng, {
        icon: L.divIcon({
          className: 'tf-warnlabel',
          html: `<span style="color:${line.color};font-size:12px">${line.title}</span>`,
          iconSize: line.label.iconSize,
          iconAnchor: line.label.iconAnchor,
        }),
        interactive: false,
      }).addTo(this.warnLayer);
      this.staticLabelMarkers.push({
        marker,
        minZoom: line.label.minZoom,
        layer: this.warnLayer,
      });
    }
    this.updateLabelVisibility();
  }

  // 经纬网格（参照参考站 Graticule）
  private drawGraticule(): void {
    this.graticuleLayer.clearLayers();
    const zoom = this.map.getZoom();
    const interval = GRATICULE_INTERVALS[Math.round(zoom)];
    if (interval === undefined || zoom < 2 || zoom > 12) return;

    const inner = this.map.getBounds().pad(-0.001);
    const outer = this.map.getBounds().pad(0.5);
    const lineStyle: L.PolylineOptions = {
      color: '#666666',
      dashArray: '8 4',
      opacity: 0.4,
      weight: 1,
      interactive: false,
    };

    const startLng = Math.floor(outer.getWest() / interval) * interval;
    const lngCount = Math.ceil((outer.getEast() - outer.getWest()) / interval);
    for (let i = 0; i <= lngCount; i++) {
      const lng = startLng + i * interval;
      L.polyline(
        [[outer.getSouth(), lng], [outer.getNorth(), lng]],
        lineStyle,
      ).addTo(this.graticuleLayer);
      const text = `${formatGridNum(Math.abs(lng))}°${lng < 0 ? 'W' : 'E'}`;
      this.graticuleLabel([inner.getNorth(), lng], text, L.point(0, -6));
      this.graticuleLabel([inner.getSouth(), lng], text, L.point(0, 24));
    }

    const startLat = Math.floor(outer.getSouth() / interval) * interval;
    const latCount = Math.ceil((outer.getNorth() - outer.getSouth()) / interval);
    for (let j = 0; j <= latCount; j++) {
      const lat = startLat + j * interval;
      L.polyline(
        [[lat, outer.getWest()], [lat, outer.getEast()]],
        lineStyle,
      ).addTo(this.graticuleLayer);
      const text = `${formatGridNum(Math.abs(lat))}°${lat < 0 ? 'S' : 'N'}`;
      this.graticuleLabel([lat, inner.getWest()], text, L.point(-21, 0));
      this.graticuleLabel([lat, inner.getEast()], text, L.point(21, 0));
    }

    this.graticuleLayer.eachLayer((layer) => {
      if (layer instanceof L.Polyline) layer.bringToBack();
    });
  }

  private graticuleLabel(
    latlng: L.LatLngExpression,
    text: string,
    offset: L.Point,
  ): void {
    L.marker(latlng, {
      icon: L.divIcon({
        html: text,
        className: 'tf-graticule-label',
        iconSize: [0, 0],
        iconAnchor: L.point(15, 0).add(offset),
      }),
      opacity: 0.5,
      interactive: false,
    }).addTo(this.graticuleLayer);
  }

  private drawWindCircles(p: TrackPoint): void {
    // 颜色与透明度取自参考站 style.radius7 / radius10 / radius12
    const levels: Array<[WindRadius, string, number, number]> = [
      [p.radius7, 'green', 0.5, 0.1],
      [p.radius10, '#F8D500', 0.8, 0.1],
      [p.radius12, 'red', 0.4, 0.05],
    ];
    for (const [radius, color, opacity, fillOpacity] of levels) {
      const style: L.CircleMarkerOptions = {
        color,
        weight: 1,
        opacity,
        fill: true,
        fillColor: color,
        fillOpacity,
        interactive: false,
      };
      if (Array.isArray(radius)) {
        if (hasRadius(radius)) {
          new DirectionWindCircle([p.lat, p.lng], radius, style).addTo(this.layerGroup);
        }
      } else {
        if (!Number.isFinite(radius) || radius <= 0) continue;
        L.circle([p.lat, p.lng], {
          ...style,
          radius: Math.min(radius, 3000) * 1000,
        }).addTo(this.layerGroup);
      }
    }
  }

  setSelected(index: number): void {
    this.markers.forEach((m, i) => {
      m.getElement()?.classList.toggle('selected', i === index);
    });
  }

  // 在指定点（固定为最新时间点）显示旋转的台风眼图案（参考站 TyphoonYuntuan）
  private updateYuntuan(index: number): void {
    if (this.yuntuanMarker) {
      this.layerGroup.removeLayer(this.yuntuanMarker);
      this.yuntuanMarker = null;
    }
    const p = this.points[index];
    if (!p) return;

    const levelIdx = Math.max(
      0,
      INTENSITY_LEVELS.findIndex((l) => l.id === p.strong),
    );
    const marker = L.marker([p.lat, p.lng], {
      icon: L.divIcon({
        className: 'tf-yuntuan-wrap',
        html: `<span class="tf-yuntuan" style="background-position:-${35 * levelIdx}px 0"></span>`,
        iconSize: [51, 51],
        iconAnchor: [25.5, 25.5],
      }),
      zIndexOffset: 2000,
    })
      .addTo(this.layerGroup)
      .on('click', () => {
        if (Date.now() < this.suppressClickUntil) return;
        this.options.onPointSelect?.(index);
        this.openPopup(index);
      })
      .on('contextmenu', (e) => {
        L.DomEvent.stopPropagation(e.originalEvent);
        this.options.onPointSelect?.(index);
        const oe = e.originalEvent as MouseEvent;
        this.options.onPointContextMenu?.(index, oe.clientX, oe.clientY);
      });
    this.yuntuanMarker = marker;
  }

  setView(latlng: L.LatLngExpression, zoom?: number): void {
    this.map.setView(latlng, zoom ?? this.map.getZoom());
  }

  // ---------- 点击弹窗（自绘，参照参考站 typhoonPopup） ----------
  private openPopup(index: number): void {
    const p = this.points[index];
    if (!p) return;
    this.openPopupAt(L.latLng(p.lat, p.lng), popupHtml(this.typhoonName, p));
  }

  private openPopupAt(latlng: L.LatLng, html: string): void {
    this.closePopup();

    const el = document.createElement('div');
    el.className = 'typhoonPopup';
    el.innerHTML = `<em></em>${html}`;
    el.addEventListener('click', (e) => e.stopPropagation());
    el.querySelector('.typhoonPopupClose')?.addEventListener('click', () =>
      this.closePopup(),
    );
    this.map.getContainer().appendChild(el);
    this.popupEl = el;
    this.popupLatLng = latlng;
    this.positionPopup();

    // 弹窗超出可视区域时自动平移地图，保证完整可见
    const elRect = el.getBoundingClientRect();
    const mapRect = this.map.getContainer().getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    if (elRect.bottom > mapRect.bottom - 8) dy = elRect.bottom - (mapRect.bottom - 8);
    if (elRect.top < mapRect.top + 8) dy = elRect.top - (mapRect.top + 8);
    if (elRect.right > mapRect.right - 8) dx = elRect.right - (mapRect.right - 8);
    if (elRect.left < mapRect.left + 8) dx = elRect.left - (mapRect.left + 8);
    if (dx || dy) this.map.panBy([dx, dy], { animate: true });
  }

  private positionPopup(): void {
    if (!this.popupEl || !this.popupLatLng) return;
    const pt = this.map.latLngToContainerPoint(this.popupLatLng);
    // 参照参考站 TyphoonInfoPopup：box 顶部 = 点 y + 20，箭头(top:-20) 尖端正好落在点上；
    // 横向 left = 点 x - round(width/2) + offset.x = 点 x - 139，箭头中心对准点。
    const left = Math.round(pt.x - 139);
    const top = Math.round(pt.y + 20);
    this.popupEl.style.left = `${left}px`;
    this.popupEl.style.top = `${top}px`;
  }

  private closePopup(): void {
    if (!this.popupEl) return;
    this.popupEl.remove();
    this.popupEl = null;
    this.popupLatLng = null;
  }
}
