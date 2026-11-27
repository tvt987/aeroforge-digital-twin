import type {
  LineBalanceRecommendation,
  LineBalancingInput,
  LineBalancingResult,
  LineStationConfig,
  LineStationMetric,
} from '../types/factory';

export const LINE_MIN_CYCLE_SEC = 12;
export const LINE_MAX_CYCLE_SEC = 65;
export const LINE_MIN_ROBOTS = 1;
export const LINE_MAX_ROBOTS = 3;
export const LINE_DEFAULT_SHIFT_HOURS = 8;
export const LINE_DEFAULT_TARGET_DEMAND = 800;
export const LINE_DEFAULT_UNIT_REVENUE_VND = 420_000;
export const LINE_DEFAULT_USD_RATE_VND = 25_400;

export const DEFAULT_FACTORY_LINE_STATIONS: readonly LineStationConfig[] = [
  {
    id: 'cnc-milling',
    code: 'ST-01',
    nameEn: 'CNC Milling',
    nameVi: 'Phay CNC 5 Trục',
    cycleTimeSec: 52,
    parallelRobots: 1,
  },
  {
    id: 'deburring',
    code: 'ST-02',
    nameEn: 'Deburring',
    nameVi: 'Mài Ba Via Tự Động',
    cycleTimeSec: 28,
    parallelRobots: 1,
  },
  {
    id: 'laser-marking',
    code: 'ST-03',
    nameEn: 'Laser Marking',
    nameVi: 'Khắc Laser Mã QR',
    cycleTimeSec: 18,
    parallelRobots: 1,
  },
  {
    id: 'optical-qa',
    code: 'ST-04',
    nameEn: 'Optical QA',
    nameVi: 'Kiểm Quang Học QA',
    cycleTimeSec: 32,
    parallelRobots: 1,
  },
  {
    id: 'agv-palletizing',
    code: 'ST-05',
    nameEn: 'AGV Palletizing',
    nameVi: 'Xếp Pallet & Xe AGV',
    cycleTimeSec: 24,
    parallelRobots: 1,
  },
];

export const DEFAULT_LINE_BALANCING_INPUT: LineBalancingInput = {
  stations: DEFAULT_FACTORY_LINE_STATIONS.map((s) => ({ ...s })),
  shiftHours: LINE_DEFAULT_SHIFT_HOURS,
  targetShiftDemandUnits: LINE_DEFAULT_TARGET_DEMAND,
  unitRevenueVnd: LINE_DEFAULT_UNIT_REVENUE_VND,
  usdExchangeRateVnd: LINE_DEFAULT_USD_RATE_VND,
};

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function cloneStations(stations: readonly LineStationConfig[]): LineStationConfig[] {
  return stations.map((s) => ({ ...s }));
}

function computeEfficiencyAndBottleneck(
  stations: readonly LineStationConfig[],
): { bottleneckSec: number; sumEffectiveSec: number; efficiencyPct: number } {
  let bottleneckSec = 0;
  let sumEffectiveSec = 0;
  for (const s of stations) {
    const robots = clamp(Math.round(s.parallelRobots), LINE_MIN_ROBOTS, LINE_MAX_ROBOTS);
    const raw = clamp(s.cycleTimeSec, LINE_MIN_CYCLE_SEC, LINE_MAX_CYCLE_SEC);
    const eff = raw / robots;
    sumEffectiveSec += eff;
    if (eff > bottleneckSec) {
      bottleneckSec = eff;
    }
  }
  const efficiencyPct =
    stations.length > 0 && bottleneckSec > 0
      ? (sumEffectiveSec / (stations.length * bottleneckSec)) * 100
      : 0;
  return { bottleneckSec, sumEffectiveSec, efficiencyPct };
}

/**
 * Evaluates a multi-station production line using Theory-of-Constraints (TOC) and
 * Yamazumi cycle-time balancing mathematics.
 */
export function analyzeProductionLineBalance(
  input: LineBalancingInput,
): LineBalancingResult {
  if (!input.stations || input.stations.length === 0) {
    throw new Error('At least 1 production station is required for line balancing analysis.');
  }

  const shiftHours = clamp(input.shiftHours, 1, 24);
  const shiftSeconds = shiftHours * 3600;
  const targetDemand = Math.max(1, Math.round(input.targetShiftDemandUnits));
  const unitRevenueVnd = Math.max(1, Math.round(input.unitRevenueVnd));
  const usdRate = Math.max(1, input.usdExchangeRateVnd ?? LINE_DEFAULT_USD_RATE_VND);

  const taktTimeSec = roundTo(shiftSeconds / targetDemand, 2);

  const normalized = input.stations.map((s) => {
    const raw = roundTo(clamp(s.cycleTimeSec, LINE_MIN_CYCLE_SEC, LINE_MAX_CYCLE_SEC), 1);
    const robots = clamp(Math.round(s.parallelRobots), LINE_MIN_ROBOTS, LINE_MAX_ROBOTS);
    const eff = raw / robots;
    return {
      station: s,
      raw,
      robots,
      eff,
    };
  });

  // Identify Theory-of-Constraints (TOC) bottleneck station (max effective cycle time)
  let bottleneckIdx = 0;
  for (let i = 1; i < normalized.length; i += 1) {
    if (normalized[i].eff > normalized[bottleneckIdx].eff) {
      bottleneckIdx = i;
    }
  }

  const bottleneck = normalized[bottleneckIdx];
  const bottleneckCycleTimeSec = roundTo(bottleneck.eff, 2);
  const sumEffectiveSec = normalized.reduce((acc, n) => acc + n.eff, 0);
  const lineBalanceEfficiencyPct = roundTo(
    (sumEffectiveSec / (normalized.length * bottleneck.eff)) * 100,
    1,
  );
  const balanceDelayPct = roundTo(Math.max(0, 100 - lineBalanceEfficiencyPct), 1);

  const hourlyThroughputUnits = roundTo(3600 / bottleneck.eff, 1);
  const shiftCapacityUnits = Math.floor(shiftSeconds / bottleneck.eff);
  const demandGapUnits = shiftCapacityUnits - targetDemand;
  const shiftRevenueCapacityVnd = shiftCapacityUnits * unitRevenueVnd;
  const shiftRevenueCapacityUsd = Math.round(shiftRevenueCapacityVnd / usdRate);
  const taktCompliant = bottleneck.eff <= taktTimeSec + 1e-6;
  const taktDeltaSec = roundTo(bottleneck.eff - taktTimeSec, 2);

  const stationMetrics: LineStationMetric[] = normalized.map((n, idx) => {
    const utilizationPct = roundTo((n.eff / bottleneck.eff) * 100, 1);
    const idleTimeSec = roundTo(Math.max(0, bottleneck.eff - n.eff), 2);
    const capacityUnitsPerHr = roundTo(3600 / n.eff, 1);
    return {
      id: n.station.id,
      code: n.station.code,
      nameEn: n.station.nameEn,
      nameVi: n.station.nameVi,
      rawCycleTimeSec: n.raw,
      parallelRobots: n.robots,
      effectiveCycleTimeSec: roundTo(n.eff, 2),
      utilizationPct,
      idleTimeSec,
      capacityUnitsPerHr,
      isBottleneck: idx === bottleneckIdx,
      exceedsTakt: n.eff > taktTimeSec + 1e-6,
    };
  });

  // Build next-step TOC bottleneck expansion recommendation
  const projectedStations = autoBalanceBottleneckStation(input.stations);
  const projected = computeEfficiencyAndBottleneck(projectedStations);
  const projectedShiftUnits = Math.floor(shiftSeconds / projected.bottleneckSec);
  const projectedShiftRevVnd = projectedShiftUnits * unitRevenueVnd;
  const projectedThroughputGainPct =
    bottleneck.eff > 0
      ? roundTo(((bottleneck.eff / projected.bottleneckSec) - 1) * 100, 1)
      : 0;

  const canAddRobot = bottleneck.robots < LINE_MAX_ROBOTS;
  const recommendation: LineBalanceRecommendation = {
    stationId: bottleneck.station.id,
    stationCode: bottleneck.station.code,
    stationNameEn: bottleneck.station.nameEn,
    stationNameVi: bottleneck.station.nameVi,
    action: canAddRobot ? 'ADD_PARALLEL_ROBOT' : 'KAIZEN_CYCLE_REDUCTION',
    currentRobots: bottleneck.robots,
    recommendedRobots: canAddRobot ? bottleneck.robots + 1 : bottleneck.robots,
    projectedBottleneckSec: roundTo(projected.bottleneckSec, 2),
    projectedEfficiencyPct: roundTo(projected.efficiencyPct, 1),
    projectedThroughputGainPct: Math.max(0, projectedThroughputGainPct),
    projectedShiftRevenueGainVnd: Math.max(0, projectedShiftRevVnd - shiftRevenueCapacityVnd),
  };

  return {
    taktTimeSec,
    taktCompliant,
    taktDeltaSec,
    bottleneckStationId: bottleneck.station.id,
    bottleneckStationCode: bottleneck.station.code,
    bottleneckStationNameEn: bottleneck.station.nameEn,
    bottleneckStationNameVi: bottleneck.station.nameVi,
    bottleneckCycleTimeSec,
    sumEffectiveCycleTimeSec: roundTo(sumEffectiveSec, 2),
    lineBalanceEfficiencyPct,
    balanceDelayPct,
    hourlyThroughputUnits,
    shiftCapacityUnits,
    demandGapUnits,
    shiftRevenueCapacityVnd,
    shiftRevenueCapacityUsd,
    stations: stationMetrics,
    recommendation,
  };
}

/**
 * 1-Click TOC Auto-Balance action:
 * Finds the current bottleneck station; if it has fewer than 3 parallel robots, adds
 * one parallel robot cell to cut its effective cycle time; if already at 3 parallel robots,
 * applies a 15% Kaizen cycle-time optimization (clamped to >= 12s).
 */
export function autoBalanceBottleneckStation(
  stations: readonly LineStationConfig[],
): LineStationConfig[] {
  const next = cloneStations(stations);
  if (next.length === 0) return next;

  let bottleneckIdx = 0;
  let maxEff = -1;
  for (let i = 0; i < next.length; i += 1) {
    const robots = clamp(Math.round(next[i].parallelRobots), LINE_MIN_ROBOTS, LINE_MAX_ROBOTS);
    const eff = clamp(next[i].cycleTimeSec, LINE_MIN_CYCLE_SEC, LINE_MAX_CYCLE_SEC) / robots;
    if (eff > maxEff) {
      maxEff = eff;
      bottleneckIdx = i;
    }
  }

  const target = next[bottleneckIdx];
  if (target.parallelRobots < LINE_MAX_ROBOTS) {
    target.parallelRobots += 1;
  } else {
    target.cycleTimeSec = Math.max(
      LINE_MIN_CYCLE_SEC,
      Math.round(target.cycleTimeSec * 0.85),
    );
  }

  return next;
}
