import { describe, expect, it } from 'vitest';
import { INITIAL_ACTIVE_FAULTS, PLANT_METADATA } from '../../data/factoryCatalog';
import {
  classifyIso10816Zone,
  computeAgvFleetTelemetry,
  computeOeeTelemetry,
  computeVibrationFft,
  computeWeibullRul,
  countActiveFaults,
  FFT_HARMONICS_HZ,
  generateWorkOrders,
  temperatureToIronbowHex,
} from '../factoryTwin';

describe('Factory Twin OEE, Bearing FFT, Weibull RUL & Predictive Work Orders', () => {
  it('computes nominal OEE strictly equal to (Availability * Performance * Quality) / 10000', () => {
    const tel = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 420, 4);
    const expectedOee =
      Math.round(((tel.availabilityPct * tel.performancePct * tel.qualityPct) / 10000) * 10) / 10;
    expect(tel.oeePct).toBeCloseTo(expectedOee, 1);
    expect(tel.statusLevel).toBe('nominal');
    expect(tel.oeePct).toBeGreaterThan(85);
    expect(tel.spindleTempC).toBeCloseTo(58.2, 1);
    expect(tel.activeFaultCount).toBe(0);
  });

  it('raises Spindle #2 temperature by +54C on spindle-overheat injection', () => {
    const base = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 400, 4);
    const hot = computeOeeTelemetry(
      { ...INITIAL_ACTIVE_FAULTS, 'spindle-overheat': true },
      400,
      4,
    );
    expect(hot.spindleTempC - base.spindleTempC).toBeCloseTo(54.0, 1);
    expect(hot.statusLevel).toBe('critical');
    expect(hot.oeePct).toBeLessThan(base.oeePct);
  });

  it('halts conveyor speed to 0.00 m/s and zero throughput on conveyor-jam fault', () => {
    const jammed = computeOeeTelemetry(
      { ...INITIAL_ACTIVE_FAULTS, 'conveyor-jam': true },
      400,
      10,
    );
    expect(jammed.conveyorSpeedMps).toBe(0);
    expect(jammed.throughputUnitsPerHr).toBe(0);
    expect(jammed.availabilityPct).toBeLessThan(70);
    expect(jammed.statusLevel).toBe('critical');
  });

  it('drops grid voltage to 342V and increases THD to 9.4% on grid-sag fault', () => {
    const sag = computeOeeTelemetry(
      { ...INITIAL_ACTIVE_FAULTS, 'grid-sag': true },
      400,
      4,
    );
    expect(sag.gridVoltageV).toBe(342);
    expect(sag.gridThdPct).toBe(9.4);
    expect(sag.statusLevel).toBe('warning');
    expect(sag.conveyorSpeedMps).toBeLessThan(0.85);
  });

  it('counts active faults accurately across single and compound combinations', () => {
    expect(countActiveFaults(INITIAL_ACTIVE_FAULTS)).toBe(0);
    expect(
      countActiveFaults({
        'spindle-overheat': true,
        'bearing-crack': true,
        'conveyor-jam': false,
        'grid-sag': true,
      }),
    ).toBe(3);
  });

  it('maintains bounded positive telemetry even when all 4 faults are active simultaneously', () => {
    const allFaults = {
      'spindle-overheat': true,
      'bearing-crack': true,
      'conveyor-jam': true,
      'grid-sag': true,
    };
    const tel = computeOeeTelemetry(allFaults, 200, 40);
    expect(tel.activeFaultCount).toBe(4);
    expect(tel.oeePct).toBeGreaterThan(0);
    expect(tel.oeePct).toBeLessThan(40);
    expect(tel.motorLoadPct).toBeLessThanOrEqual(100);
    expect(tel.statusLevel).toBe('critical');
  });

  it('classifies ISO 10816-3 vibration velocity boundaries A/B/C/D accurately', () => {
    expect(classifyIso10816Zone(1.2)).toBe('A');
    expect(classifyIso10816Zone(1.8)).toBe('A');
    expect(classifyIso10816Zone(1.81)).toBe('B');
    expect(classifyIso10816Zone(4.5)).toBe('B');
    expect(classifyIso10816Zone(4.51)).toBe('C');
    expect(classifyIso10816Zone(11.2)).toBe('C');
    expect(classifyIso10816Zone(11.21)).toBe('D');
  });

  it('produces complete 0..2500 Hz FFT spectrum including all 5 exact characteristic frequencies', () => {
    const fft = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    expect(fft.bins[0].freqHz).toBe(0);
    expect(fft.bins[fft.bins.length - 1].freqHz).toBe(2500);
    const freqs = new Set(fft.bins.map((b) => b.freqHz));
    expect(freqs.has(FFT_HARMONICS_HZ.shaft1x)).toBe(true);
    expect(freqs.has(FFT_HARMONICS_HZ.bpfo)).toBe(true);
    expect(freqs.has(FFT_HARMONICS_HZ.bpfi)).toBe(true);
    expect(freqs.has(FFT_HARMONICS_HZ.gearMesh)).toBe(true);
    expect(freqs.has(FFT_HARMONICS_HZ.resonance)).toBe(true);
    expect(fft.isoZone).toBe('A');
  });

  it('spikes BPFI 388Hz and escalates to ISO 10816 Zone D on bearing-crack fault', () => {
    const nominal = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    const cracked = computeVibrationFft({
      ...INITIAL_ACTIVE_FAULTS,
      'bearing-crack': true,
    });
    expect(cracked.bpfiAmplitudeMmS).toBeGreaterThan(nominal.bpfiAmplitudeMmS + 8);
    expect(cracked.peakFreqHz).toBe(FFT_HARMONICS_HZ.bpfi);
    expect(cracked.rmsVelocityMmS).toBeGreaterThan(11.2);
    expect(cracked.isoZone).toBe('D');
  });

  it('elevates Gear Mesh 960Hz harmonic on conveyor-jam and 1X 30Hz on grid-sag', () => {
    const nominal = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    const jam = computeVibrationFft({ ...INITIAL_ACTIVE_FAULTS, 'conveyor-jam': true });
    const sag = computeVibrationFft({ ...INITIAL_ACTIVE_FAULTS, 'grid-sag': true });

    expect(jam.gearMeshAmplitudeMmS).toBeGreaterThan(nominal.gearMeshAmplitudeMmS + 2);
    expect(sag.shaft1xAmplitudeMmS).toBeGreaterThan(nominal.shaft1xAmplitudeMmS + 1);
  });

  it('computes high nominal Weibull RUL (>5,000h) and monotonically decreasing survival curve', () => {
    const fft = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    const rul = computeWeibullRul(INITIAL_ACTIVE_FAULTS, fft.rmsVelocityMmS, 58.2);
    expect(rul.rulHours).toBeGreaterThan(5000);
    expect(rul.healthIndexPct).toBeGreaterThan(85);
    expect(rul.curve.length).toBe(17);
    expect(rul.curve[0].survivalPct).toBe(100);
    for (let i = 1; i < rul.curve.length; i += 1) {
      expect(rul.curve[i].survivalPct).toBeLessThanOrEqual(rul.curve[i - 1].survivalPct);
    }
  });

  it('collapses Weibull RUL dramatically under bearing-crack + spindle-overheat stress', () => {
    const healthyRul = computeWeibullRul(INITIAL_ACTIVE_FAULTS, 1.18, 58.2);
    const faults = {
      ...INITIAL_ACTIVE_FAULTS,
      'bearing-crack': true,
      'spindle-overheat': true,
    };
    const fft = computeVibrationFft(faults);
    const tel = computeOeeTelemetry(faults, 400, 12);
    const stressedRul = computeWeibullRul(faults, fft.rmsVelocityMmS, tel.spindleTempC);

    expect(stressedRul.stressMultiplier).toBeGreaterThan(healthyRul.stressMultiplier * 8);
    expect(stressedRul.rulHours).toBeLessThan(300);
    expect(stressedRul.healthIndexPct).toBeLessThan(35);
    expect(stressedRul.failureProbability30dPct).toBeGreaterThan(85);
  });

  it('generates zero work orders when factory is nominal', () => {
    const tel = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 400, 2);
    const fft = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    const rul = computeWeibullRul(INITIAL_ACTIVE_FAULTS, fft.rmsVelocityMmS, tel.spindleTempC);
    const orders = generateWorkOrders(INITIAL_ACTIVE_FAULTS, tel, fft, rul);
    expect(orders).toHaveLength(0);
  });

  it('generates 4 distinct work orders with valid BOM sums and downtime prevention when all faults active', () => {
    const allFaults = {
      'spindle-overheat': true,
      'bearing-crack': true,
      'conveyor-jam': true,
      'grid-sag': true,
    };
    const tel = computeOeeTelemetry(allFaults, 400, 20);
    const fft = computeVibrationFft(allFaults);
    const rul = computeWeibullRul(allFaults, fft.rmsVelocityMmS, tel.spindleTempC);
    const orders = generateWorkOrders(allFaults, tel, fft, rul);

    expect(orders).toHaveLength(4);
    for (const wo of orders) {
      const expectedBom = wo.spareParts.reduce((s, p) => s + p.qty * p.unitCostVnd, 0);
      expect(wo.bomTotalVnd).toBe(expectedBom);
      expect(wo.downtimePreventedVnd).toBeGreaterThanOrEqual(PLANT_METADATA.downtimeCostPerHrVnd * 2);
      expect(wo.titleEn.length).toBeGreaterThan(5);
      expect(wo.titleVi.length).toBeGreaterThan(5);
    }
  });

  it('maps FLIR Ironbow thermal colors continuously from indigo (25C) to cream-white (130C)', () => {
    const cold = temperatureToIronbowHex(25);
    const mid = temperatureToIronbowHex(75);
    const hot = temperatureToIronbowHex(130);
    const clampedLow = temperatureToIronbowHex(-10);
    const clampedHigh = temperatureToIronbowHex(300);

    expect(cold).toBe('#0c0826');
    expect(hot).toBe('#fff8dc');
    expect(clampedLow).toBe(cold);
    expect(clampedHigh).toBe(hot);
    expect(mid).toMatch(/^#[0-9a-f]{6}$/);
    expect(mid).not.toBe(cold);
    expect(mid).not.toBe(hot);
  });

  it('slows AGV fleet to yielding status when grid-sag or conveyor-jam fault occurs', () => {
    const normalAgvs = computeAgvFleetTelemetry(INITIAL_ACTIVE_FAULTS, 10);
    const sagAgvs = computeAgvFleetTelemetry({ ...INITIAL_ACTIVE_FAULTS, 'grid-sag': true }, 10);

    expect(normalAgvs).toHaveLength(2);
    expect(normalAgvs[0].status).toBe('patrol');
    expect(sagAgvs[0].status).toBe('yielding');
    expect(sagAgvs[0].speedMps).toBeLessThan(normalAgvs[0].speedMps);
  });
});
