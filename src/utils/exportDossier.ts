import { PLANT_METADATA } from '../data/factoryCatalog';
import type {
  ActiveFaults,
  EnergyOptimizerResult,
  ForwardKinematicsResult,
  JointAnglesDeg,
  OeeTelemetry,
  PredictiveWorkOrder,
  VibrationFftResult,
  WeibullRulResult,
} from '../types/factory';

export const UTF8_BOM = '\uFEFF';

/**
 * RFC 4180 CSV cell escaping with spreadsheet formula-injection neutralization (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(raw: string | number | boolean): string {
  let str = String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface DossierExportInput {
  timestampIso: string;
  angles: JointAnglesDeg;
  fk: ForwardKinematicsResult;
  telemetry: OeeTelemetry;
  fft: VibrationFftResult;
  rul: WeibullRulResult;
  faults: ActiveFaults;
  workOrders: PredictiveWorkOrder[];
  energy: EnergyOptimizerResult;
}

/**
 * Builds a UTF-8 BOM CSV containing factory telemetry, 6-axis kinematics, vibration FFT,
 * EVN energy savings, and generated AI Predictive Maintenance work orders.
 */
export function buildTelemetryCsv(data: DossierExportInput): string {
  const rows: Array<Array<string | number | boolean>> = [
    ['Section', 'Metric / WorkOrder ID', 'Value', 'Unit / Priority', 'Notes'],
    ['PLANT', 'Plant ID', PLANT_METADATA.plantId, 'ISO-9001', data.timestampIso],
    ['OEE', 'Overall Equipment Effectiveness', data.telemetry.oeePct, '%', data.telemetry.statusLevel],
    ['OEE', 'Availability', data.telemetry.availabilityPct, '%', `Conveyor ${data.telemetry.conveyorSpeedMps} m/s`],
    ['OEE', 'Performance', data.telemetry.performancePct, '%', `Cycle ${data.telemetry.cycleTimeSec}s`],
    ['OEE', 'Quality Yield', data.telemetry.qualityPct, '%', `Pass ${data.telemetry.passedParts} / Reject ${data.telemetry.rejectedParts}`],
    ['THERMAL', 'Spindle #2 Temperature', data.telemetry.spindleTempC, 'C', `Bearing ${data.telemetry.bearingTempC} C`],
    ['VIBRATION', 'Broadband RMS Velocity', data.fft.rmsVelocityMmS, 'mm/s', `ISO 10816 Zone ${data.fft.isoZone}`],
    ['VIBRATION', 'Dominant Peak Frequency', data.fft.peakFreqHz, 'Hz', `${data.fft.peakAmplitudeMmS} mm/s`],
    ['VIBRATION', 'BPFI 388Hz Amplitude', data.fft.bpfiAmplitudeMmS, 'mm/s', `BPFO ${data.fft.bpfoAmplitudeMmS} mm/s`],
    ['WEIBULL', 'Remaining Useful Life (RUL)', data.rul.rulHours, 'hours', `Health Index ${data.rul.healthIndexPct}%`],
    ['KINEMATICS', 'End-Effector X', data.fk.endEffectorMm.x, 'mm', `J1=${data.angles.j1}deg J2=${data.angles.j2}deg`],
    ['KINEMATICS', 'End-Effector Y', data.fk.endEffectorMm.y, 'mm', `J3=${data.angles.j3}deg J4=${data.angles.j4}deg`],
    ['KINEMATICS', 'End-Effector Z', data.fk.endEffectorMm.z, 'mm', `J5=${data.angles.j5}deg Gripper=${data.angles.gripper}%`],
    ['ENERGY', 'Monthly EVN Savings', data.energy.monthlySavingsVnd, 'VND', `Peak shaving ${data.energy.peakShavingPct}%`],
    ['ENERGY', 'Annual CO2e Avoided', data.energy.annualCo2AvoidedTons, 'tons/yr', `Payback ${data.energy.paybackYears} yrs`],
  ];

  if (data.workOrders.length === 0) {
    rows.push([
      'WORK_ORDER',
      'NONE',
      'All assets operating inside nominal ISO 10816 Zone A/B envelope',
      'NOMINAL',
      '0 VND downtime risk',
    ]);
  } else {
    for (const wo of data.workOrders) {
      rows.push([
        'WORK_ORDER',
        wo.id,
        wo.titleEn,
        wo.priority,
        `Repair ${wo.estimatedRepairMin}m | BOM ${wo.bomTotalVnd} VND | Prevented ${wo.downtimePreventedVnd} VND`,
      ]);
    }
  }

  return (
    UTF8_BOM +
    rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(',')).join('\r\n')
  );
}

/**
 * Builds a clean UTF-8 BOM JSON Digital Twin Snapshot.
 */
export function buildDigitalTwinSnapshotJson(data: DossierExportInput): string {
  return (
    UTF8_BOM +
    JSON.stringify(
      {
        schema: 'aeroforge.digital-twin.snapshot.v1',
        plant: PLANT_METADATA,
        capturedAt: data.timestampIso,
        kinematics: {
          jointsDeg: data.angles,
          endEffectorMm: data.fk.endEffectorMm,
          jointTorquesNm: data.fk.jointTorquesNm,
          withinEnvelope: data.fk.withinEnvelope,
        },
        oeeTelemetry: data.telemetry,
        vibrationAnalysis: {
          rmsVelocityMmS: data.fft.rmsVelocityMmS,
          iso10816Zone: data.fft.isoZone,
          peakFreqHz: data.fft.peakFreqHz,
          bpfiAmplitudeMmS: data.fft.bpfiAmplitudeMmS,
          bpfoAmplitudeMmS: data.fft.bpfoAmplitudeMmS,
        },
        weibullRul: {
          rulHours: data.rul.rulHours,
          healthIndexPct: data.rul.healthIndexPct,
          failureProbability30dPct: data.rul.failureProbability30dPct,
          mtbfHours: data.rul.mtbfHours,
        },
        activeFaults: data.faults,
        workOrders: data.workOrders,
        evnEnergySummary: {
          monthlyBaselineVnd: data.energy.monthlyBaselineVnd,
          monthlyOptimizedVnd: data.energy.monthlyOptimizedVnd,
          monthlySavingsVnd: data.energy.monthlySavingsVnd,
          annualCo2AvoidedTons: data.energy.annualCo2AvoidedTons,
          paybackYears: data.energy.paybackYears,
        },
      },
      null,
      2,
    )
  );
}

export function triggerTextDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}
