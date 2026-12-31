export type IntensityId = 'TD' | 'TS' | 'STS' | 'TY' | 'STY' | 'SuperTY';

// 风圈四象限半径，顺序固定为 [东北, 东南, 西南, 西北]（顺时针，从东北开始）
export type WindQuad = [number, number, number, number];
export type WindRadius = number | WindQuad;

export interface IntensityLevel {
  id: IntensityId;
  label: string;
  color: string;
}

export interface ForecastSet {
  sets: string;      // 机构名，如 中国 / 日本 / 美国 / 韩国 / 欧洲 / 香港 / 台湾
  points: TrackPoint[];
}

export interface TrackPoint {
  time: string;      // 本地时间字符串 YYYY-MM-DDTHH:MM
  lng: number;       // 经度：东经为正、西经为负（-180 ~ 180）
  lat: number;       // 纬度：北纬为正、南纬为负（-90 ~ 90）
  strong: IntensityId;
  pressure: number;  // 中心气压 hPa
  speed: number;     // 最大风速 m/s
  power: number;     // 风力等级
  radius7: WindRadius;   // 7 级风圈半径 km（0 表示不画）；单值或 [东北,东南,西南,西北]
  radius10: WindRadius;  // 10 级风圈半径 km
  radius12: WindRadius;  // 12 级风圈半径 km
  forecast?: ForecastSet[]; // 该点的机构预报（只有最后一个轨迹点的预报会绘制）
}

export interface Landing {
  land_time: string; // 登陆时间 YYYY-MM-DDTHH:MM
  position: string;  // 登陆地点
  lat: number;
  lng: number;
}

export interface Typhoon {
  tfbh: string;      // 台风编号
  name: string;      // 中文名
  ename: string;     // 英文名
  begin_time: string;
  end_time: string;
  points: TrackPoint[];
  land: Landing[];
}
