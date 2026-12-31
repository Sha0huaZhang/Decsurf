import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TrackPoint, Typhoon } from './types';
import { intensityOf, formatTime } from './typhoon-model';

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

export class TyphoonMap {
  readonly map: L.Map;
  private layerGroup: L.LayerGroup;
  private markers: L.Marker[] = [];
  private options: TyphoonMapOptions;

  constructor(container: HTMLElement, options: TyphoonMapOptions = {}) {
    this.options = options;
    this.map = L.map(container, { center: [22, 125], zoom: 5, minZoom: 3, worldCopyJump: true });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.map);

    this.layerGroup = L.layerGroup().addTo(this.map);

    this.map.on('click', (e: L.LeafletMouseEvent) => {
      this.options.onMapClick?.(e.latlng);
    });
  }

  render(typhoon: Typhoon, selectedIndex: number): void {
    this.layerGroup.clearLayers();
    this.markers = [];

    const points = typhoon.points;

    // 风圈只画最后一个（最新）轨迹点
    const lastPoint = points[points.length - 1];
    if (lastPoint) this.drawWindCircles(lastPoint);

    // 轨迹分段：每段按起点强度着色
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const color = intensityOf(a.strong).color;
      L.polyline(
        [
          [a.lat, a.lng],
          [b.lat, b.lng],
        ],
        { color, weight: 4, opacity: 0.9, lineJoin: 'round' },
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
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: i === selectedIndex ? 1000 : 0,
      })
        .addTo(this.layerGroup)
        .bindTooltip(
          `${formatTime(p.time)} · ${level.label} · ${p.pressure}hPa · ${p.speed}m/s`,
          { direction: 'top', offset: [0, -10] },
        );

      marker.on('click', () => this.options.onPointSelect?.(i));
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        this.options.onPointDragEnd?.(i, ll);
      });

      if (i === selectedIndex) {
        marker.getElement()?.classList.add('selected');
      }
      this.markers.push(marker);
    });
  }

  private drawWindCircles(p: TrackPoint): void {
    const color = intensityOf(p.strong).color;
    if (p.radius7 > 0) {
      L.circle([p.lat, p.lng], {
        radius: p.radius7 * 1000,
        color,
        weight: 1,
        opacity: 0.9,
        fillColor: color,
        fillOpacity: 0.1,
        interactive: false,
      }).addTo(this.layerGroup);
    }
    if (p.radius10 > 0) {
      L.circle([p.lat, p.lng], {
        radius: p.radius10 * 1000,
        color,
        weight: 1,
        opacity: 0.9,
        fillColor: color,
        fillOpacity: 0.24,
        interactive: false,
      }).addTo(this.layerGroup);
    }
  }

  setSelected(index: number): void {
    this.markers.forEach((m, i) => {
      m.getElement()?.classList.toggle('selected', i === index);
    });
  }

  setView(latlng: L.LatLngExpression, zoom?: number): void {
    this.map.setView(latlng, zoom ?? this.map.getZoom());
  }
}
