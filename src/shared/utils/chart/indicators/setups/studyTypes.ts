export type SetupSide = "bull" | "bear";
export interface SetupSignal {
  time: number;
  price: number;
  side: SetupSide;
  score: number;
  reason: string;
}
export interface RibbonPoint {
  time: number;
  fast: number;
  mid: number;
  slow: number;
  trend: -1 | 0 | 1;
}
export interface LiquidityZone {
  major?: boolean;
  pivotTime: number;
  confirmedAt: number;
  end: number;
  lower: number;
  upper: number;
  level: number;
  side: SetupSide;
  strength: number;
  sweptAt?: number;
}
export interface SetupActivity {
  time: number;
  price: number;
  side: SetupSide;
  kind: "volume" | "breakout" | "release" | "rejection";
  strength: number;
  detail: string;
}
export interface SetupCompression {
  start: number;
  end: number;
  upper: number;
  lower: number;
}
export interface SetupLevel {
  start: number;
  end: number;
  price: number;
  side: SetupSide;
}
export interface SetupStudy {
  kind: "sniper" | "liquidity";
  ribbon?: RibbonPoint[];
  signals?: SetupSignal[];
  zones?: LiquidityZone[];
  activity?: SetupActivity[];
  compressions?: SetupCompression[];
  levels?: SetupLevel[];
}
