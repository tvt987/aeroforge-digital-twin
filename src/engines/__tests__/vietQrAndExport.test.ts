import { describe, expect, it } from 'vitest';
import {
  ENTERPRISE_LICENSE_VND,
  INITIAL_ACTIVE_FAULTS,
  VIETQR_ACCOUNT,
} from '../../data/factoryCatalog';
import { computeEnergyOptimization } from '../energyOptimizer';
import {
  computeOeeTelemetry,
  computeVibrationFft,
  computeWeibullRul,
  generateWorkOrders,
} from '../factoryTwin';
import { computeForwardKinematics, HOME_JOINT_ANGLES } from '../kinematics';
import {
  buildLiveVietQrImageUrl,
  buildVietQrPayload,
  computeCrc16Ccitt,
  generateQrMatrix,
} from '../vietQr';
import {
  buildDigitalTwinSnapshotJson,
  buildTelemetryCsv,
  escapeCsvCell,
  UTF8_BOM,
} from '../../utils/exportDossier';

describe('MBBank VietQR Engine & UTF-8 BOM Dossier Exporters', () => {
  it('computes standard ISO/IEC 13239 CRC-16/CCITT-FALSE check value 29B1 for "123456789"', () => {
    expect(computeCrc16Ccitt('123456789')).toBe('29B1');
  });

  it('builds valid EMVCo NAPAS 247 VietQR payload for MBBank 970422 / 0325456574 / 29.9M VND', () => {
    const payload = buildVietQrPayload(ENTERPRISE_LICENSE_VND, VIETQR_ACCOUNT.defaultMemo);
    expect(payload.startsWith('000201010212')).toBe(true);
    expect(payload).toContain('A000000727');
    expect(payload).toContain(VIETQR_ACCOUNT.bankBin);
    expect(payload).toContain(VIETQR_ACCOUNT.accountNumber);
    expect(payload).toContain('5303704'); // VND currency
    expect(payload).toContain('540829900000'); // 29,900,000 VND
    expect(payload).toContain('5802VN');

    // Verify self-consistent trailing 4-char CRC-16 checksum
    const body = payload.slice(0, -4);
    const crc = payload.slice(-4);
    expect(computeCrc16Ccitt(body)).toBe(crc);
  });

  it('switches EMVCo payload initiation method to static (11) when amount is 0', () => {
    const payload = buildVietQrPayload(0, 'AEROFORGE TEST');
    expect(payload.startsWith('000201010211')).toBe(true);
    // Currency tag 5303704 flows directly into country tag 5802VN with no tag 54 amount
    expect(payload).toContain('53037045802VN');
  });

  it('builds official MBBank Live VietQR Quick Link URL with compact2 template', () => {
    const url = buildLiveVietQrImageUrl(
      ENTERPRISE_LICENSE_VND,
      VIETQR_ACCOUNT.defaultMemo,
      'compact2',
    );
    expect(url).toContain('https://img.vietqr.io/image/970422-0325456574-compact2.png?');
    expect(url).toContain('amount=29900000');
    expect(url).toContain('accountName=TRUONG+VAN+TINH');
    expect(url).toContain('addInfo=AEROFORGE+DIGITAL+TWIN+ENT');
  });

  it('strips unsafe special characters from VietQR memo safely', () => {
    const url = buildLiveVietQrImageUrl(29_900_000, '<script>alert(1)</script> AEROFORGE', 'compact2');
    expect(url).not.toContain('<');
    expect(url).not.toContain('>');
    expect(url).toContain('AEROFORGE');
  });

  it('generates synchronous square boolean QR matrix via QRCode.create', () => {
    const payload = buildVietQrPayload(ENTERPRISE_LICENSE_VND, VIETQR_ACCOUNT.defaultMemo);
    const matrix = generateQrMatrix(payload);
    expect(matrix.size).toBeGreaterThanOrEqual(25);
    expect(matrix.modules.length).toBe(matrix.size * matrix.size);
    expect(matrix.modules.some(Boolean)).toBe(true);
    expect(matrix.modules.some((m) => !m)).toBe(true);
  });

  it('neutralizes spreadsheet formula-injection prefixes (=, +, -, @) in CSV cells', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(escapeCsvCell('+1+2')).toBe("'+1+2");
    expect(escapeCsvCell('-50')).toBe("'-50");
    expect(escapeCsvCell('@SUM(A1:A5)')).toBe("'@SUM(A1:A5)");
    expect(escapeCsvCell('SAFE,CELL')).toBe('"SAFE,CELL"');
  });

  it('exports UTF-8 BOM CSV containing telemetry, kinematics, EVN energy, and work orders', () => {
    const faults = { ...INITIAL_ACTIVE_FAULTS, 'bearing-crack': true };
    const fk = computeForwardKinematics(HOME_JOINT_ANGLES);
    const telemetry = computeOeeTelemetry(faults, 410, 6);
    const fft = computeVibrationFft(faults);
    const rul = computeWeibullRul(faults, fft.rmsVelocityMmS, telemetry.spindleTempC);
    const workOrders = generateWorkOrders(faults, telemetry, fft, rul);
    const energy = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 18,
    });

    const csv = buildTelemetryCsv({
      timestampIso: '2026-11-27T09:00:00.000Z',
      angles: HOME_JOINT_ANGLES,
      fk,
      telemetry,
      fft,
      rul,
      faults,
      workOrders,
      energy,
    });

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('HCM-FAB-04');
    expect(csv).toContain('WO-AF-2026-388');
    expect(csv).toContain('BPFI 388Hz Amplitude');
    expect(csv).toContain('Monthly EVN Savings');
  });

  it('exports valid UTF-8 BOM JSON Digital Twin Snapshot matching schema v1', () => {
    const fk = computeForwardKinematics(HOME_JOINT_ANGLES);
    const telemetry = computeOeeTelemetry(INITIAL_ACTIVE_FAULTS, 415, 3);
    const fft = computeVibrationFft(INITIAL_ACTIVE_FAULTS);
    const rul = computeWeibullRul(INITIAL_ACTIVE_FAULTS, fft.rmsVelocityMmS, telemetry.spindleTempC);
    const energy = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });

    const rawJson = buildDigitalTwinSnapshotJson({
      timestampIso: '2026-11-27T09:00:00.000Z',
      angles: HOME_JOINT_ANGLES,
      fk,
      telemetry,
      fft,
      rul,
      faults: INITIAL_ACTIVE_FAULTS,
      workOrders: [],
      energy,
    });

    expect(rawJson.startsWith(UTF8_BOM)).toBe(true);
    const parsed = JSON.parse(rawJson.slice(1));
    expect(parsed.schema).toBe('aeroforge.digital-twin.snapshot.v1');
    expect(parsed.plant.plantId).toBe('HCM-FAB-04');
    expect(parsed.kinematics.endEffectorMm.x).toBeCloseTo(1040, 1);
    expect(parsed.workOrders).toHaveLength(0);
  });
});
