import type { IntensityId, TrackPoint, Typhoon } from './types';
import {
  INTENSITY_LEVELS,
  formatRadiusValue,
  formatTimeInput,
  parseRadiusInput,
  parseTimeInput,
} from './typhoon-model';

export type PointField = keyof TrackPoint;
export type PointValue = TrackPoint[PointField];

export interface TableCallbacks {
  // 时间输入不带年份，缺省的年份取台风编号前四位
  getYear?: () => number | null;
  onChange: (index: number, field: PointField, value: PointValue) => void;
  onCommit: (index: number, field: PointField, value: PointValue) => void;
  onInvalidCommit?: (index: number) => void;
  onSelect: (index: number) => void;
  onDelete: (index: number) => void;
}

const NUMBER_FIELDS = new Set<PointField>(['lng', 'lat', 'pressure', 'speed', 'power']);
const RADIUS_FIELDS = new Set<PointField>(['radius7', 'radius10', 'radius12']);
const RADIUS_TITLE = '单值，或四方向逗号分隔（东北,东南,西南,西北）';

export class TableEditor {
  constructor(
    private readonly tbody: HTMLTableSectionElement,
    private readonly cb: TableCallbacks,
  ) {
    tbody.addEventListener('input', (e) => this.handleEdit(e, false));
    tbody.addEventListener('change', (e) => this.handleEdit(e, true));
    tbody.addEventListener('click', (e) => this.handleClick(e));
  }

  private get year(): number | null {
    return this.cb.getYear?.() ?? null;
  }

  render(typhoon: Typhoon, selectedIndex: number): void {
    this.tbody.innerHTML = typhoon.points
      .map((p, i) => this.rowHtml(p, i, i === selectedIndex))
      .join('');
  }

  private rowHtml(p: TrackPoint, i: number, selected: boolean): string {
    const options = INTENSITY_LEVELS.map(
      (l) => `<option value="${l.id}"${l.id === p.strong ? ' selected' : ''}>${l.label}</option>`,
    ).join('');
    return `<tr data-index="${i}" class="${selected ? 'selected' : ''}">
      <td class="col-idx">${i + 1}</td>
      <td><input type="text" data-field="time" value="${formatTimeInput(p.time, this.year)}" placeholder="07-18 20:00" title="只填月-日 时:分，年份取编号前四位；跨年可写全 2002-01-01 14:00" /></td>
      <td><input type="number" step="0.001" min="-180" max="180" data-field="lng" value="${p.lng}" title="东经为正，西经为负" /></td>
      <td><input type="number" step="0.001" min="-90" max="90" data-field="lat" value="${p.lat}" title="北纬为正，南纬为负" /></td>
      <td><select data-field="strong">${options}</select></td>
      <td><input type="number" step="1" data-field="pressure" value="${p.pressure}" /></td>
      <td><input type="number" step="1" data-field="speed" value="${p.speed}" /></td>
      <td><input type="number" step="1" data-field="power" value="${p.power}" /></td>
      <td><input type="text" inputmode="decimal" data-field="radius7" value="${formatRadiusValue(p.radius7)}" placeholder="东北,东南,西南,西北" title="${RADIUS_TITLE}" /></td>
      <td><input type="text" inputmode="decimal" data-field="radius10" value="${formatRadiusValue(p.radius10)}" placeholder="东北,东南,西南,西北" title="${RADIUS_TITLE}" /></td>
      <td><input type="text" inputmode="decimal" data-field="radius12" value="${formatRadiusValue(p.radius12)}" placeholder="东北,东南,西南,西北" title="${RADIUS_TITLE}" /></td>
      <td><button class="btn-del" type="button" title="删除该点">×</button></td>
    </tr>`;
  }

  private handleEdit(e: Event, commit: boolean): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const field = target.getAttribute('data-field') as PointField | null;
    if (!field) return;
    const tr = target.closest('tr');
    const index = Number(tr?.getAttribute('data-index'));
    if (Number.isNaN(index)) return;

    const emit = (value: PointValue): void => {
      (commit ? this.cb.onCommit : this.cb.onChange)(index, field, value);
    };

    if (target instanceof HTMLInputElement) {
      if (field === 'time') {
        const parsed = parseTimeInput(target.value, this.year);
        if (parsed === null) {
          if (commit) this.cb.onInvalidCommit?.(index);
          return;
        }
        emit(parsed);
      } else if (RADIUS_FIELDS.has(field)) {
        const parsed = parseRadiusInput(target.value);
        if (parsed === null) {
          if (commit) this.cb.onInvalidCommit?.(index);
          return;
        }
        emit(parsed);
      } else if (NUMBER_FIELDS.has(field)) {
        const num = target.value === '' ? 0 : Number(target.value);
        if (!Number.isFinite(num)) return;
        emit(num);
      } else {
        emit(target.value);
      }
    } else if (target instanceof HTMLSelectElement) {
      emit(target.value as IntensityId);
    }
  }

  private handleClick(e: Event): void {
    const target = e.target as HTMLElement;
    const tr = target.closest('tr');
    if (!tr) return;
    const index = Number(tr.getAttribute('data-index'));
    if (Number.isNaN(index)) return;
    if (target.closest('.btn-del')) {
      this.cb.onDelete(index);
      return;
    }
    this.cb.onSelect(index);
  }

  // 拖拽地图点后同步该行输入框，不重建整表（避免丢失焦点）
  syncRow(index: number, point: TrackPoint): void {
    const tr = this.tbody.querySelector<HTMLTableRowElement>(`tr[data-index="${index}"]`);
    if (!tr) return;
    tr.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((input) => {
      const field = input.getAttribute('data-field') as PointField;
      input.value = field === 'time' ? formatTimeInput(point.time, this.year) : String(point[field]);
    });
    const sel = tr.querySelector<HTMLSelectElement>('select[data-field="strong"]');
    if (sel) sel.value = point.strong;
  }

  setSelected(index: number): void {
    this.tbody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      tr.classList.toggle('selected', Number(tr.getAttribute('data-index')) === index);
    });
    const row = this.tbody.querySelector<HTMLTableRowElement>(`tr[data-index="${index}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }
}
