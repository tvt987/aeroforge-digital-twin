import GCodeSequencerPanel from './GCodeSequencerPanel';
import PredictiveMaintenanceLab from './PredictiveMaintenanceLab';
import EnergyCarbonPanel from './EnergyCarbonPanel';
import SpcQualityLab from './SpcQualityLab';
import LineBalancingPanel from './LineBalancingPanel';
import ReliabilityEnergyLab from './ReliabilityEnergyLab';
import ShiftPrintDossier from './ShiftPrintDossier';
import type {
  ActiveFaults,
  EnergyOptimizerInput,
  EnergyOptimizerResult,
  FaultId,
  ForwardKinematicsResult,
  GCodePlaybackSample,
  GCodeProgramValidationResult,
  GCodeWaypoint,
  JointAnglesDeg,
  Lang,
  OeeTelemetry,
  PredictiveWorkOrder,
  RobotControlMode,
  VibrationFftResult,
  WeibullRulResult,
} from '../types/factory';

export interface BelowFoldWorkbenchProps {
  lang: Lang;
  robotMode: RobotControlMode;
  effectiveAngles: JointAnglesDeg;
  fk: ForwardKinematicsResult;
  gcodeWaypoints: GCodeWaypoint[];
  onChangeWaypoints: (next: GCodeWaypoint[]) => void;
  gcodeValidation: GCodeProgramValidationResult;
  gcodePlaying: boolean;
  gcodeSample: GCodePlaybackSample;
  onGcodePlay: () => void;
  onGcodePause: () => void;
  onGcodeStop: () => void;
  onGcodeJump: (index: number) => void;
  activeFaults: ActiveFaults;
  onToggleFault: (faultId: FaultId) => void;
  onClearFaults: () => void;
  telemetry: OeeTelemetry;
  fft: VibrationFftResult;
  rul: WeibullRulResult;
  workOrders: PredictiveWorkOrder[];
  energyInput: EnergyOptimizerInput;
  energyResult: EnergyOptimizerResult;
  onEnergyChange: (patch: Partial<EnergyOptimizerInput>) => void;
  onSpcSummaryChange: (next: { cpk: number; inControl: boolean; violationCount: number }) => void;
  onLineSummaryChange: (next: { lbePct: number; taktCompliant: boolean; bottleneckCode: string }) => void;
  onReliabilitySummaryChange: (next: {
    bessSavingsPct: number;
    peakShavingKw: number;
    optimalPmHours: number;
    pmOverdue: boolean;
  }) => void;
}

/**
 * Single consolidated Wave 11 below-the-fold SCADA laboratory bundle routed into
 * one `workbench-deep` chunk (Field-Hardening Rule 5: <= 5 T=0 JS chunks).
 */
export default function BelowFoldWorkbench({
  lang,
  robotMode,
  effectiveAngles,
  fk,
  gcodeWaypoints,
  onChangeWaypoints,
  gcodeValidation,
  gcodePlaying,
  gcodeSample,
  onGcodePlay,
  onGcodePause,
  onGcodeStop,
  onGcodeJump,
  activeFaults,
  onToggleFault,
  onClearFaults,
  telemetry,
  fft,
  rul,
  workOrders,
  energyInput,
  energyResult,
  onEnergyChange,
  onSpcSummaryChange,
  onLineSummaryChange,
  onReliabilitySummaryChange,
}: BelowFoldWorkbenchProps) {
  return (
    <>
      <div className="cv-auto">
        <GCodeSequencerPanel
          lang={lang}
          waypoints={gcodeWaypoints}
          onChangeWaypoints={onChangeWaypoints}
          validation={gcodeValidation}
          isPlaying={gcodePlaying}
          isActiveMode={robotMode === 'gcode'}
          playbackSample={gcodeSample}
          onPlay={onGcodePlay}
          onPause={onGcodePause}
          onStop={onGcodeStop}
          onJumpToStep={onGcodeJump}
        />

        <PredictiveMaintenanceLab
          lang={lang}
          activeFaults={activeFaults}
          onToggleFault={onToggleFault}
          onClearFaults={onClearFaults}
          telemetry={telemetry}
          fft={fft}
          rul={rul}
          workOrders={workOrders}
        />

        <EnergyCarbonPanel
          lang={lang}
          input={energyInput}
          result={energyResult}
          onChange={onEnergyChange}
        />

        <SpcQualityLab lang={lang} onSummaryChange={onSpcSummaryChange} />

        <LineBalancingPanel lang={lang} onSummaryChange={onLineSummaryChange} />

        <ReliabilityEnergyLab lang={lang} onSummaryChange={onReliabilitySummaryChange} />
      </div>

      <ShiftPrintDossier
        lang={lang}
        angles={effectiveAngles}
        fk={fk}
        telemetry={telemetry}
        fft={fft}
        rul={rul}
        workOrders={workOrders}
        energy={energyResult}
      />
    </>
  );
}
