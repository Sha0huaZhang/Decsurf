export type IntensityId = 'TD' | 'TS' | 'STS' | 'TY' | 'STY' | 'SuperTY';

export interface IntensityLevel {
  id: IntensityId;
  label: string;
  color: string;
}

export interface TrackPoint {
  time: string;      // 本地时间字符串 YYYY-MM-DDTHH:MM
  lng: number;       // 经度：东经为正、西经为负（-180 ~ 180）
  lat: number;       // 纬度：北纬为正、南纬为负（-90 ~ 90）
  strong: IntensityId;
  pressure: number;  // 中心气压 hPa
  speed: number;     // 最大风速 m/s
  power: number;     // 风力等级
  radius7: number;   // 7 级风圈半径 km（0 表示不画）
  radius10: number;  // 10 级风圈半径 km（0 表示不画）
  radius12: number;  // 12 级风圈半径 km（0 表示不画）
}

export interface Typhoon {
  tfbh: string;      // 台风编号
  name: string;      // 中文名
  ename: string;     // 英文名
  begin_time: string;
  end_time: string;
  points: TrackPoint[];
}
