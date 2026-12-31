import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TrackPoint, Typhoon } from './types';
import {
  INTENSITY_LEVELS,
  intensityOf,
  formatPointTitleTime,
  TRACK_LINE_STYLE,
} from './typhoon-model';

export interface TyphoonMapOptions {
  onMapClick?: (latlng: L.LatLng) => void;
  onPointSelect?: (index: number) => void;
  onPointDragEnd?: (index: number, latlng: L.LatLng) => void;
}

const KM_PER_RADIAN = 6371.0088;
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

// 点击弹窗内容，结构参照参考站 typhoonPopup
function popupHtml(name: string, p: TrackPoint): string {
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
  if (p.radius7 > 0) radii.push(`7级${p.radius7}公里`);
  if (p.radius10 > 0) radii.push(`10级${p.radius10}公里`);
  if (p.radius12 > 0) radii.push(`12级${p.radius12}公里`);
  if (radii.length) rows.push(['风圈半径：', radii.join(',')]);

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
    `<div class="typhoonPopupTitle">[${name || '-'}]&nbsp;${formatPointTitleTime(p.time)}` +
    `<span class="typhoonPopupClose"></span></div>` +
    body +
    `</div>`
  );
}

export class TyphoonMap {
  readonly map: L.Map;
  private layerGroup: L.LayerGroup;
  private markers: L.Marker[] = [];
  private points: TrackPoint[] = [];
  private yuntuanMarker: L.Marker | null = null;
  private options: TyphoonMapOptions;

  constructor(container: HTMLElement, options: TyphoonMapOptions = {}) {
    this.options = options;
    this.map = L.map(container, {
      center: [24.46325, 120.89355],
      zoom: 4,
      minZoom: 3,
      worldCopyJump: true,
    });

    // 底图瓦片取自参考站配置（高德地图）
    L.tileLayer(
      'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        minZoom: 3,
        attribution: '© 高德地图',
      },
    ).addTo(this.map);

    this.layerGroup = L.layerGroup().addTo(this.map);

    this.map.on('click', (e: L.LeafletMouseEvent) => {
      this.options.onMapClick?.(e.latlng);
    });
  }

  render(typhoon: Typhoon, selectedIndex: number): void {
    this.layerGroup.clearLayers();
    this.markers = [];
    this.yuntuanMarker = null;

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
        draggable: true,
        icon: L.divIcon({
          className: 'tf-marker',
          html: `<span class="tf-dot" style="background:${level.color}"></span>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
        zIndexOffset: i === selectedIndex ? 1000 : 0,
      })
        .addTo(this.layerGroup)
        .bindPopup(popupHtml(typhoon.name, p), {
          className: 'typhoonPopup',
          closeButton: false,
          offset: L.point(0, -4),
          autoPan: true,
        });

      marker.on('click', () => this.options.onPointSelect?.(i));
      marker.on('popupopen', (ev) => {
        const el = (ev as L.PopupEvent).popup.getElement();
        el?.querySelector('.typhoonPopupClose')?.addEventListener('click', () => {
          this.map.closePopup();
        });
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

    this.updateYuntuan(selectedIndex);
  }

  private drawWindCircles(p: TrackPoint): void {
    // 颜色与透明度取自参考站 style.radius7 / radius10 / radius12
    const circles: Array<[number, string, number, number]> = [
      [p.radius7, 'green', 0.5, 0.1],
      [p.radius10, '#F8D500', 0.8, 0.1],
      [p.radius12, 'red', 0.4, 0.05],
    ];
    for (const [radius, color, opacity, fillOpacity] of circles) {
      if (!Number.isFinite(radius) || radius <= 0) continue;
      L.circle([p.lat, p.lng], {
        radius: Math.min(radius, 3000) * 1000,
        color,
        weight: 1,
        opacity,
        fill: true,
        fillColor: color,
        fillOpacity,
        interactive: false,
      }).addTo(this.layerGroup);
    }
  }

  setSelected(index: number): void {
    this.markers.forEach((m, i) => {
      m.getElement()?.classList.toggle('selected', i === index);
    });
    this.updateYuntuan(index);
  }

  // 选中点显示旋转的台风眼图案（参考站 TyphoonYuntuan）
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
        this.options.onPointSelect?.(index);
        this.markers[index]?.openPopup();
      });
    this.yuntuanMarker = marker;
  }

  setView(latlng: L.LatLngExpression, zoom?: number): void {
    this.map.setView(latlng, zoom ?? this.map.getZoom());
  }
}
