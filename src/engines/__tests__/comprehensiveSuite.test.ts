import { describe, expect, it } from 'vitest';
import {
  CAMERA_PRESETS,
  ENTERPRISE_LICENSE_VND,
  FAULT_CATALOG,
  IK_TARGET_PRESETS,
  INITIAL_ACTIVE_FAULTS,
  PLANT_METADATA,
  VIETQR_ACCOUNT,
} from '../../data/factoryCatalog';
import { formatCompactVnd, formatVnd, I18N, STAGE_LABELS } from '../../data/i18n';
import type { ActiveFaults, FaultId } from '../../types/factory';
import {
  computeEnergyOptimization,
  EVN_TARIFF_VND_KWH,
  getEvnTariffRateVnd,
  getEvnTariffTierForHour,
} from '../energyOptimizer';
import {
  classifyIso10816Zone,
  computeAgvFleetTelemetry,
  computeOeeTelemetry,
  computeVibrationFft,
  computeWeibullRul,
  generateWorkOrders,
  temperatureToIronbowHex,
} from '../factoryTwin';
import {
  computeForwardKinematics,
  HOME_JOINT_ANGLES,
  JOINT_LIMITS_DEG,
  sampleAutoCycle,
  solveInverseKinematics,
} from '../kinematics';
import { buildLiveVietQrImageUrl, buildVietQrPayload } from '../vietQr';
import { buildTelemetryCsv, escapeCsvCell } from '../../utils/exportDossier';

describe('AeroForge Comprehensive Industrial Validation & Edge-Case Matrix', () => {
  const workspaceWaypoints: Array<{ name: string; x: number; y: number; z: number; pitch: number }> = [
    { name: 'Conveyor Entry Pick', x: 700, y: 780, z: 680, pitch: 170 },
    { name: 'Conveyor Mid Pick', x: 820, y: 800, z: 420, pitch: 165 },
    { name: 'Jig Seam Start', x: 960, y: 850, z: -200, pitch: 155 },
    { name: 'Jig Seam End', x: 1020, y: 860, z: -340, pitch: 158 },
    { name: 'High Transfer Arc', x: 760, y: 1420, z: 120, pitch: 115 },
    { name: 'Spindle Bay Inspection', x: -580, y: 1080, z: -640, pitch: 125 },
    { name: 'Right Rear Clearance', x: 640, y: 1120, z: -720, pitch: 135 },
    { name: 'Front Low Reach', x: 940, y: 660, z: 220, pitch: 175 },
  ];

  it.each(workspaceWaypoints)(
    'achieves < 2.5mm FK(IK) round-trip accuracy for waypoint: $name',
    ({ x, y, z, pitch }) => {
      const ik = solveInverseKinematics({ x, y, z }, pitch, 10, 25);
      expect(ik.reachable).toBe(true);
      expect(ik.positionErrorMm).toBeLessThan(2.5);
      const fk = computeForwardKinematics(ik.angles);
      expect(fk.endEffectorMm.x).toBeCloseTo(x, 0);
      expect(fk.endEffectorMm.y).toBeCloseTo(y, 0);
      expect(fk.endEffectorMm.z).toBeCloseTo(z, 0);
    },
  );

  it('verifies all 16 combinations of the 4 live fault injectors produce coherent OEE, FFT, RUL, and WOs', () => {
    const ids: FaultId[] = ['spindle-overheat', 'bearing-crack', 'conveyor-jam', 'grid-sag'];
    for (let mask = 0; mask < 16; mask += 1) {
      const faults: ActiveFaults = {
        'spindle-overheat': Boolean(mask & 1),
        'bearing-crack': Boolean(mask & 2),
        'conveyor-jam': Boolean(mask & 4),
        'grid-sag': Boolean(mask & 8),
      };
      const expectedCount = ids.filter((id) => faults[id]).length;
      const tel = computeOeeTelemetry(faults, 400, 5);
      const fft = computeVibrationFft(faults);
      const rul = computeWeibullRul(faults, fft.rmsVelocityMmS, tel.spindleTempC);
      const wos = generateWorkOrders(faults, tel, fft, rul);

      expect(tel.activeFaultCount).toBe(expectedCount);
      expect(wos).toHaveLength(expectedCount);
      expect(tel.oeePct).toBeGreaterThan(0);
      expect(tel.oeePct).toBeLessThanOrEqual(100);
      expect(rul.rulHours).toBeGreaterThan(0);
      expect(rul.healthIndexPct).toBeGreaterThanOrEqual(8);
      expect(rul.healthIndexPct).toBeLessThanOrEqual(99);
      expect(fft.rmsVelocityMmS).toBeGreaterThan(0);
      expect(classifyIso10816Zone(fft.rmsVelocityMmS)).toBe(fft.isoZone);
    }
  });

  it('defines exactly 6 distinct 3D industrial camera presets with valid coordinates', () => {
    expect(CAMERA_PRESETS).toHaveLength(6);
    const ids = new Set(CAMERA_PRESETS.map((c) => c.id));
    expect(ids.size).toBe(6);
    for (const cam of CAMERA_PRESETS) {
      expect(cam.position.every(Number.isFinite)).toBe(true);
      expect(cam.target.every(Number.isFinite)).toBe(true);
      expect(cam.labelEn.length).toBeGreaterThan(3);
      expect(cam.labelVi.length).toBeGreaterThan(3);
    }
  });

  it('defines 3 distinct IK target presets including Weld Jig with welding enabled', () => {
    expect(IK_TARGET_PRESETS).toHaveLength(3);
    const weld = IK_TARGET_PRESETS.find((p) => p.id === 'weld-jig');
    expect(weld?.isWelding).toBe(true);
    const home = IK_TARGET_PRESETS.find((p) => p.id === 'park-home');
    expect(home?.isWelding).toBe(false);
  });

  it('defines all 4 fault catalog specifications with unique fault codes', () => {
    expect(FAULT_CATALOG).toHaveLength(4);
    const codes = new Set(FAULT_CATALOG.map((f) => f.code));
    expect(codes.size).toBe(4);
  });

  it('maintains 100% EN / VI dictionary key parity with zero emoji codepoints', () => {
    const enKeys = Object.keys(I18N.en).sort();
    const viKeys = Object.keys(I18N.vi).sort();
    expect(enKeys).toEqual(viKeys);

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
    const allStrings = [
      ...Object.values(I18N.en).flat(),
      ...Object.values(I18N.vi).flat(),
      ...Object.values(STAGE_LABELS).flatMap((s) => [s.en, s.vi]),
      ...FAULT_CATALOG.flatMap((f) => [f.labelEn, f.labelVi, f.impactEn, f.impactVi]),
      ...CAMERA_PRESETS.flatMap((c) => [c.labelEn, c.labelVi]),
    ];

    for (const text of allStrings) {
      expect(emojiRegex.test(String(text))).toBe(false);
    }
  });

  it('formats Vietnamese VND and compact VND strings cleanly for both EN and VI', () => {
    expect(formatVnd(29_900_000, 'en')).toContain('29.900.000');
    expect(formatVnd(29_900_000, 'en')).toContain('VND');
    expect(formatVnd(29_900_000, 'vi')).toContain('₫');
    expect(formatCompactVnd(1_450_000_000, 'en')).toBe('1.45B VND');
    expect(formatCompactVnd(1_450_000_000, 'vi')).toBe('1.45 Tỷ ₫');
    expect(formatCompactVnd(288_000_000, 'en')).toBe('288.0M VND');
    expect(formatCompactVnd(288_000_000, 'vi')).toBe('288.0 Tr ₫');
    expect(formatCompactVnd(450_000, 'en')).toContain('450.000');
  });

  it('verifies enterprise license price & MBBank VietQR beneficiary constants', () => {
    expect(ENTERPRISE_LICENSE_VND).toBe(29_900_000);
    expect(VIETQR_ACCOUNT.bankBin).toBe('970422');
    expect(VIETQR_ACCOUNT.accountNumber).toBe('0325456574');
    expect(VIETQR_ACCOUNT.accountHolder).toBe('TRUONG VAN TINH');
    expect(PLANT_METADATA.downtimeCostPerHrVnd).toBe(48_000_000);
  });

  it('verifies exact 24-hour EVN tariff breakdown counts (6 off-peak, 5 peak, 13 normal)', () => {
    let offPeak = 0;
    let normal = 0;
    let peak = 0;
    for (let h = 0; h < 24; h += 1) {
      const tier = getEvnTariffTierForHour(h);
      if (tier === 'off-peak') offPeak += 1;
      else if (tier === 'peak') peak += 1;
      else normal += 1;
    }
    expect(offPeak).toBe(6);
    expect(peak).toBe(5);
    expect(normal).toBe(13);
    expect(getEvnTariffRateVnd('peak')).toBeGreaterThan(getEvnTariffRateVnd('normal'));
    expect(getEvnTariffRateVnd('normal')).toBeGreaterThan(getEvnTariffRateVnd('off-peak'));
    expect(EVN_TARIFF_VND_KWH.peak).toBe(3171);
  });

  it('confirms EVN solar self-consumption stays within 0..100% across solar range 100..1000 kWp', () => {
    for (const solarKwp of [100, 300, 600, 1000]) {
      const res = computeEnergyOptimization({
        solarKwp,
        bessKwh: 400,
        shiftUtilizationPct: 80,
        activeFaultPenaltyKw: 0,
      });
      expect(res.solarSelfConsumptionPct).toBeGreaterThan(0);
      expect(res.solarSelfConsumptionPct).toBeLessThanOrEqual(100);
      expect(res.monthlyOptimizedVnd).toBeLessThan(res.monthlyBaselineVnd);
    }
  });

  it('increases thermal Ironbow red channel brightness as temperature rises from 25C to 118C', () => {
    const redByte = (hex: string) => Number.parseInt(hex.slice(1, 3), 16);
    const r25 = redByte(temperatureToIronbowHex(25));
    const r62 = redByte(temperatureToIronbowHex(62));
    const r118 = redByte(temperatureToIronbowHex(118));
    expect(r62).toBeGreaterThan(r25);
    expect(r118).toBeGreaterThan(r62);
  });

  it('verifies AGV telemetry stays within valid battery SOC 24..100% over extended shifts', () => {
    for (const simSec of [0, 50, 250, 900, 3600]) {
      const fleet = computeAgvFleetTelemetry(INITIAL_ACTIVE_FAULTS, simSec);
      for (const agv of fleet) {
        expect(agv.socPct).toBeGreaterThanOrEqual(24);
        expect(agv.socPct).toBeLessThanOrEqual(100);
        expect(agv.payloadKg).toBeGreaterThan(0);
      }
    }
  });

  it('keeps all joint angles inside mechanical limits throughout full auto-cycle sweep (100 samples)', () => {
    for (let i = 0; i < 100; i += 1) {
      const { angles } = sampleAutoCycle(i / 100);
      expect(angles.j1).toBeGreaterThanOrEqual(JOINT_LIMITS_DEG.j1.min);
      expect(angles.j1).toBeLessThanOrEqual(JOINT_LIMITS_DEG.j1.max);
      expect(angles.j2).toBeGreaterThanOrEqual(JOINT_LIMITS_DEG.j2.min);
      expect(angles.j2).toBeLessThanOrEqual(JOINT_LIMITS_DEG.j2.max);
      expect(angles.j3).toBeGreaterThanOrEqual(JOINT_LIMITS_DEG.j3.min);
      expect(angles.j3).toBeLessThanOrEqual(JOINT_LIMITS_DEG.j3.max);
      expect(angles.j4).toBeGreaterThanOrEqual(JOINT_LIMITS_DEG.j4.min);
      expect(angles.j4).toBeLessThanOrEqual(JOINT_LIMITS_DEG.j4.max);
      expect(angles.gripper).toBeGreaterThanOrEqual(0);
      expect(angles.gripper).toBeLessThanOrEqual(100);
    }
  });

  it('generates nominal CSV work-order row when zero faults are active', () => {
    const fk = computeForwardKinematics(HOME_JOINT_ANGLES);
    const tel = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 412, 4);
    const fft = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    const rul = computeWeibullRul(INITIAL_ACTIVE_FAULTS, fft.rmsVelocityMmS, tel.spindleTempC);
    const energy = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    const csv = buildTelemetryCsv({
      timestampIso: '2026-11-27T09:00:00.000Z',
      angles: HOME_JOINT_ANGLES,
      fk,
      telemetry: tel,
      fft,
      rul,
      faults: INITIAL_ACTIVE_FAULTS,
      workOrders: [],
      energy,
    });
    expect(csv).toContain('WORK_ORDER,NONE');
  });

  it('handles embedded quotes and newlines safely in CSV cell escaping', () => {
    expect(escapeCsvCell('Line "A"\nLine B')).toBe('"Line ""A""\nLine B"');
    expect(escapeCsvCell(12345)).toBe('12345');
  });

  it('supports compact and qr_only VietQR template variants and default parameters', () => {
    const defaultUrl = buildLiveVietQrImageUrl();
    const compactUrl = buildLiveVietQrImageUrl(29_900_000, 'ENT', 'compact');
    const qrOnlyUrl = buildLiveVietQrImageUrl(29_900_000, 'ENT', 'qr_only');
    const defaultPayload = buildVietQrPayload();

    expect(defaultUrl).toContain('compact2.png');
    expect(compactUrl).toContain('compact.png');
    expect(qrOnlyUrl).toContain('qr_only.png');
    expect(defaultPayload).toContain('540829900000');
  });

  it('tracks live optical QA reject rate impact on OEE quality yield', () => {
    const highYield = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 500, 1);
    const lowYield = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 300, 120);
    expect(highYield.qualityPct).toBeGreaterThan(lowYield.qualityPct);
    expect(highYield.yieldPct).toBeGreaterThan(99);
    expect(lowYield.yieldPct).toBeLessThan(75);
  });

  it('ensures FFT bins are strictly sorted in ascending frequency order', () => {
    const fft = computeVibrationFft({ ...INITIAL_ACTIVE_FAULTS, 'bearing-crack': true });
    for (let i = 1; i < fft.bins.length; i += 1) {
      expect(fft.bins[i].freqHz).toBeGreaterThan(fft.bins[i - 1].freqHz);
    }
  });
});
