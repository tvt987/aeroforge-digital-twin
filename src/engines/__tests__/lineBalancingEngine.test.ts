import { describe, expect, it } from 'vitest';
import {
  analyzeProductionLineBalance,
  autoBalanceBottleneckStation,
  DEFAULT_FACTORY_LINE_STATIONS,
  DEFAULT_LINE_BALANCING_INPUT,
  LINE_MAX_CYCLE_SEC,
  LINE_MAX_ROBOTS,
  LINE_MIN_CYCLE_SEC,
} from '../lineBalancingEngine';

describe('Production Line Cycle-Time Bottleneck & TOC Balancing Engine', () => {
  it('defines all 5 smart factory stations in exact physical sequence', () => {
    expect(DEFAULT_FACTORY_LINE_STATIONS).toHaveLength(5);
    expect(DEFAULT_FACTORY_LINE_STATIONS.map((s) => s.id)).toEqual([
      'cnc-milling',
      'deburring',
      'laser-marking',
      'optical-qa',
      'agv-palletizing',
    ]);
  });

  it('identifies CNC Milling (52s) as initial TOC bottleneck violating 36.0s Takt Time', () => {
    const res = analyzeProductionLineBalance(DEFAULT_LINE_BALANCING_INPUT);

    expect(res.taktTimeSec).toBe(36.0);
    expect(res.taktCompliant).toBe(false);
    expect(res.taktDeltaSec).toBe(16.0);
    expect(res.bottleneckStationId).toBe('cnc-milling');
    expect(res.bottleneckCycleTimeSec).toBe(52.0);
    expect(res.lineBalanceEfficiencyPct).toBeCloseTo(59.2, 1);
    expect(res.balanceDelayPct).toBeCloseTo(40.8, 1);
    expect(res.hourlyThroughputUnits).toBeCloseTo(69.2, 1);
    expect(res.shiftCapacityUnits).toBe(553);
    expect(res.demandGapUnits).toBe(-247);
    expect(res.shiftRevenueCapacityVnd).toBe(553 * 420_000);
    expect(res.shiftRevenueCapacityUsd).toBeGreaterThan(9_000);
  });

  it('recommends adding a 2nd parallel robot to CNC Milling with exact projected gains', () => {
    const res = analyzeProductionLineBalance(DEFAULT_LINE_BALANCING_INPUT);

    expect(res.recommendation.stationId).toBe('cnc-milling');
    expect(res.recommendation.action).toBe('ADD_PARALLEL_ROBOT');
    expect(res.recommendation.currentRobots).toBe(1);
    expect(res.recommendation.recommendedRobots).toBe(2);
    expect(res.recommendation.projectedBottleneckSec).toBe(32.0);
    expect(res.recommendation.projectedEfficiencyPct).toBe(80.0);
    expect(res.recommendation.projectedThroughputGainPct).toBeCloseTo(62.5, 1);
    expect(res.recommendation.projectedShiftRevenueGainVnd).toBeGreaterThan(140_000_000);
  });

  it('achieves Takt compliance, 80.0% LBE, and 900 u/shift after 1-click Auto-Balance', () => {
    const balancedStations = autoBalanceBottleneckStation(DEFAULT_LINE_BALANCING_INPUT.stations);
    expect(balancedStations[0].parallelRobots).toBe(2);

    const after = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      stations: balancedStations,
    });

    expect(after.taktCompliant).toBe(true);
    expect(after.bottleneckStationId).toBe('optical-qa');
    expect(after.bottleneckCycleTimeSec).toBe(32.0);
    expect(after.lineBalanceEfficiencyPct).toBe(80.0);
    expect(after.hourlyThroughputUnits).toBe(112.5);
    expect(after.shiftCapacityUnits).toBe(900);
    expect(after.demandGapUnits).toBe(100);
    expect(after.shiftRevenueCapacityVnd).toBe(900 * 420_000);
  });

  it('does not mutate the caller stations array during autoBalanceBottleneckStation', () => {
    const original = DEFAULT_FACTORY_LINE_STATIONS.map((s) => ({ ...s }));
    const next = autoBalanceBottleneckStation(original);
    expect(original[0].parallelRobots).toBe(1);
    expect(next[0].parallelRobots).toBe(2);
  });

  it('applies Kaizen cycle-time reduction when bottleneck is already at max 3 parallel robots', () => {
    const maxedStations = DEFAULT_FACTORY_LINE_STATIONS.map((s) =>
      s.id === 'cnc-milling' ? { ...s, cycleTimeSec: 65, parallelRobots: 3 } : { ...s, cycleTimeSec: 15, parallelRobots: 1 },
    );
    const before = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      stations: maxedStations,
    });
    expect(before.bottleneckStationId).toBe('cnc-milling');
    expect(before.recommendation.action).toBe('KAIZEN_CYCLE_REDUCTION');

    const afterStations = autoBalanceBottleneckStation(maxedStations);
    expect(afterStations[0].parallelRobots).toBe(LINE_MAX_ROBOTS);
    expect(afterStations[0].cycleTimeSec).toBeLessThan(65);
    expect(afterStations[0].cycleTimeSec).toBeGreaterThanOrEqual(LINE_MIN_CYCLE_SEC);
  });

  it('assigns exactly 100% utilization and 0s idle time to the bottleneck station', () => {
    const res = analyzeProductionLineBalance(DEFAULT_LINE_BALANCING_INPUT);
    const bottleneck = res.stations.find((s) => s.isBottleneck);
    const others = res.stations.filter((s) => !s.isBottleneck);

    expect(bottleneck).toBeDefined();
    expect(bottleneck?.utilizationPct).toBe(100);
    expect(bottleneck?.idleTimeSec).toBe(0);
    for (const st of others) {
      expect(st.utilizationPct).toBeLessThan(100);
      expect(st.idleTimeSec).toBeGreaterThan(0);
    }
  });

  it('reaches 100% Line Balancing Efficiency when all 5 stations share identical effective cycle time', () => {
    const uniformStations = DEFAULT_FACTORY_LINE_STATIONS.map((s) => ({
      ...s,
      cycleTimeSec: 30,
      parallelRobots: 1,
    }));
    const res = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      stations: uniformStations,
    });
    expect(res.lineBalanceEfficiencyPct).toBe(100);
    expect(res.balanceDelayPct).toBe(0);
    expect(res.taktCompliant).toBe(true);
    expect(res.hourlyThroughputUnits).toBe(120);
  });

  it('clamps extreme cycle times (below 12s or above 65s) and robot counts (1..3) safely', () => {
    const extremeStations = DEFAULT_FACTORY_LINE_STATIONS.map((s, idx) => ({
      ...s,
      cycleTimeSec: idx === 0 ? 120 : 2,
      parallelRobots: idx === 0 ? 0 : 9,
    }));
    const res = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      stations: extremeStations,
    });
    expect(res.stations[0].rawCycleTimeSec).toBe(LINE_MAX_CYCLE_SEC);
    expect(res.stations[0].parallelRobots).toBe(1);
    expect(res.stations[1].rawCycleTimeSec).toBe(LINE_MIN_CYCLE_SEC);
    expect(res.stations[1].parallelRobots).toBe(LINE_MAX_ROBOTS);
  });

  it('recomputes Takt Time dynamically when shift hours or target shift demand changes', () => {
    const highDemand = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      shiftHours: 8,
      targetShiftDemandUnits: 1200,
    });
    const longShift = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      shiftHours: 10,
      targetShiftDemandUnits: 800,
    });
    expect(highDemand.taktTimeSec).toBe(24.0);
    expect(longShift.taktTimeSec).toBe(45.0);
  });

  it('keeps shift throughput strictly increasing across sequential TOC Auto-Balance steps', () => {
    let current = DEFAULT_FACTORY_LINE_STATIONS.map((s) => ({ ...s }));
    const step0 = analyzeProductionLineBalance({ ...DEFAULT_LINE_BALANCING_INPUT, stations: current });
    current = autoBalanceBottleneckStation(current);
    const step1 = analyzeProductionLineBalance({ ...DEFAULT_LINE_BALANCING_INPUT, stations: current });
    current = autoBalanceBottleneckStation(current);
    const step2 = analyzeProductionLineBalance({ ...DEFAULT_LINE_BALANCING_INPUT, stations: current });

    expect(step1.hourlyThroughputUnits).toBeGreaterThan(step0.hourlyThroughputUnits);
    expect(step2.hourlyThroughputUnits).toBeGreaterThan(step1.hourlyThroughputUnits);
    expect(step2.shiftRevenueCapacityVnd).toBeGreaterThan(step1.shiftRevenueCapacityVnd);
  });

  it('flags every station exceeding Takt Time accurately', () => {
    const res = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      targetShiftDemandUnits: 1000, // Takt = 28.8s -> CNC (52s) and Optical QA (32s) exceed Takt
    });
    const overTaktIds = res.stations.filter((s) => s.exceedsTakt).map((s) => s.id);
    expect(overTaktIds).toEqual(['cnc-milling', 'optical-qa']);
  });

  it('throws a clear error when stations list is empty', () => {
    expect(() =>
      analyzeProductionLineBalance({
        ...DEFAULT_LINE_BALANCING_INPUT,
        stations: [],
      }),
    ).toThrow(/At least 1 production station/);
  });

  it('maintains sum of effective cycle times plus idle times equal to N * bottleneck cycle time', () => {
    const res = analyzeProductionLineBalance(DEFAULT_LINE_BALANCING_INPUT);
    const sumEffPlusIdle = res.stations.reduce(
      (acc, st) => acc + st.effectiveCycleTimeSec + st.idleTimeSec,
      0,
    );
    expect(sumEffPlusIdle).toBeCloseTo(res.stations.length * res.bottleneckCycleTimeSec, 1);
  });

  it('scales station hourly capacity linearly with parallel robot count', () => {
    const oneRobot = analyzeProductionLineBalance(DEFAULT_LINE_BALANCING_INPUT);
    const threeRobots = analyzeProductionLineBalance({
      ...DEFAULT_LINE_BALANCING_INPUT,
      stations: DEFAULT_FACTORY_LINE_STATIONS.map((s) =>
        s.id === 'cnc-milling' ? { ...s, parallelRobots: 3 } : { ...s },
      ),
    });
    expect(threeRobots.stations[0].capacityUnitsPerHr).toBeCloseTo(
      oneRobot.stations[0].capacityUnitsPerHr * 3,
      0,
    );
  });
});
