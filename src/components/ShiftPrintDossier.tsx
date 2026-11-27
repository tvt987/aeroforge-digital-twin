import { ENTERPRISE_LICENSE_VND, PLANT_METADATA, VIETQR_ACCOUNT } from '../data/factoryCatalog';
import { formatVnd, I18N } from '../data/i18n';
import { buildVietQrPayload } from '../engines/vietQr';
import type {
  EnergyOptimizerResult,
  ForwardKinematicsResult,
  JointAnglesDeg,
  Lang,
  OeeTelemetry,
  PredictiveWorkOrder,
  VibrationFftResult,
  WeibullRulResult,
} from '../types/factory';
import { QrSvg } from './QrSvg';

interface ShiftPrintDossierProps {
  lang: Lang;
  angles: JointAnglesDeg;
  fk: ForwardKinematicsResult;
  telemetry: OeeTelemetry;
  fft: VibrationFftResult;
  rul: WeibullRulResult;
  workOrders: PredictiveWorkOrder[];
  energy: EnergyOptimizerResult;
}

export function ShiftPrintDossier({
  lang,
  angles,
  fk,
  telemetry,
  fft,
  rul,
  workOrders,
  energy,
}: ShiftPrintDossierProps) {
  const t = I18N[lang];
  const qrPayload = buildVietQrPayload(ENTERPRISE_LICENSE_VND, VIETQR_ACCOUNT.defaultMemo);
  const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

  return (
    <div className="print-only p-4 text-[#0a101a]">
      <div className="flex items-start justify-between border-b-2 border-[#0a101a] pb-3">
        <div>
          <p className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#0b4f9e]">
            {PLANT_METADATA.plantId} · {PLANT_METADATA.cellId} · {PLANT_METADATA.standard}
          </p>
          <h1 className="font-display mt-1 text-xl font-bold">{t.printDossierTitle}</h1>
          <p className="font-mono-tech mt-1 text-xs text-[#475569]">
            Captured: {stamp} · Asset: {PLANT_METADATA.robotModel}
          </p>
        </div>
        <div className="flex flex-col items-end">
          <QrSvg
            value={qrPayload}
            sizePx={84}
            label="AeroForge Digital Twin MBBank VietQR"
          />
          <span className="font-mono-tech mt-1 text-[9px] text-[#475569]">
            MBBank {VIETQR_ACCOUNT.accountNumber}
          </span>
        </div>
      </div>

      {/* KPI Summary Grid */}
      <div className="mt-4 grid grid-cols-4 gap-2 font-mono-tech text-xs">
        <div className="rounded border border-[#cbd5e1] p-2">
          <span className="block text-[9px] uppercase text-[#64748b]">{t.oeeOverall}</span>
          <strong className="text-base">{telemetry.oeePct.toFixed(1)}%</strong>
          <span className="block text-[9px]">
            A {telemetry.availabilityPct}% · P {telemetry.performancePct}% · Q {telemetry.qualityPct}%
          </span>
        </div>
        <div className="rounded border border-[#cbd5e1] p-2">
          <span className="block text-[9px] uppercase text-[#64748b]">{t.hudVib}</span>
          <strong className="text-base">{fft.rmsVelocityMmS.toFixed(2)} mm/s</strong>
          <span className="block text-[9px]">ISO 10816 Zone {fft.isoZone} · Peak {fft.peakFreqHz}Hz</span>
        </div>
        <div className="rounded border border-[#cbd5e1] p-2">
          <span className="block text-[9px] uppercase text-[#64748b]">{t.rulRemaining}</span>
          <strong className="text-base">{rul.rulHours} hrs</strong>
          <span className="block text-[9px]">Health {rul.healthIndexPct}% · Spindle {telemetry.spindleTempC}°C</span>
        </div>
        <div className="rounded border border-[#cbd5e1] p-2">
          <span className="block text-[9px] uppercase text-[#64748b]">{t.monthlySavings}</span>
          <strong className="text-sm">{formatVnd(energy.monthlySavingsVnd, lang)}</strong>
          <span className="block text-[9px]">CO₂e -{energy.annualCo2AvoidedTons} t/yr</span>
        </div>
      </div>

      {/* 6-Axis Kinematics Snapshot */}
      <div className="mt-4 rounded border border-[#cbd5e1] p-3 font-mono-tech text-xs">
        <h2 className="mb-1.5 text-[11px] font-bold uppercase text-[#0a101a]">
          6-Axis CNC Kinematics Telemetry
        </h2>
        <p>
          End-Effector: X={fk.endEffectorMm.x}mm · Y={fk.endEffectorMm.y}mm · Z={fk.endEffectorMm.z}mm |
          Joints: J1={angles.j1}° J2={angles.j2}° J3={angles.j3}° J4={angles.j4}° J5={angles.j5}° Gripper={angles.gripper}%
        </p>
      </div>

      {/* Active Predictive Maintenance Work Orders */}
      <div className="mt-4">
        <h2 className="font-display mb-2 text-sm font-bold">{t.workOrdersTitle}</h2>
        {workOrders.length === 0 ? (
          <p className="rounded border border-[#10b981] p-2 text-xs">
            {t.workOrdersEmptyTitle} — {t.workOrdersEmptyDesc}
          </p>
        ) : (
          <div className="space-y-2">
            {workOrders.map((wo) => (
              <div key={wo.id} className="rounded border border-[#ef4444] p-2.5 text-xs">
                <div className="flex justify-between font-mono-tech text-[10px] font-bold">
                  <span>{wo.id} · {wo.priority} · {wo.assetCode}</span>
                  <span>Prevented: {formatVnd(wo.downtimePreventedVnd, lang)}</span>
                </div>
                <p className="mt-1 font-bold">{lang === 'vi' ? wo.titleVi : wo.titleEn}</p>
                <p className="mt-0.5 text-[11px]">{lang === 'vi' ? wo.recommendedActionVi : wo.recommendedActionEn}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default ShiftPrintDossier;
