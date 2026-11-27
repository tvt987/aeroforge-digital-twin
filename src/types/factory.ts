export type Lang = 'en' | 'vi';
export type ThemeMode = 'dark' | 'light';

export type CameraPresetId =
  | 'overview'
  | 'robot-cell'
  | 'optical-qa'
  | 'thermal-cam'
  | 'cad-top'
  | 'agv-corridor';

export type RobotControlMode = 'auto' | 'manual' | 'gcode';

export type GCodeCommand = 'G00' | 'G01' | 'G04' | 'M03' | 'M05';

export interface GCodeWaypoint {
  id: string;
  label: string;
  command: GCodeCommand;
  angles: JointAnglesDeg;
  feedRateMmS: number;
  dwellSec: number;
  comment?: string;
}

export type SafetyViolationCode =
  | 'FLOOR_COLLISION'
  | 'JOINT_LIMIT'
  | 'INNER_SINGULARITY'
  | 'REACH_EXCEEDED'
  | 'INVALID_FEED';

export interface WaypointSafetyViolation {
  waypointIndex: number;
  waypointId: string;
  code: SafetyViolationCode;
  severity: 'error' | 'warning';
  messageEn: string;
  messageVi: string;
  measuredValue: number;
  limitValue: number;
}

export interface ValidatedWaypointSegment {
  index: number;
  waypoint: GCodeWaypoint;
  tcpMm: Point3Dmm;
  clearanceZMm: number;
  horizontalReachMm: number;
  totalReachMm: number;
  segmentDistanceMm: number;
  segmentDurationSec: number;
  cumulativeStartSec: number;
  cumulativeEndSec: number;
  laserActive: boolean;
  isSafe: boolean;
}

export interface GCodeProgramValidationResult {
  valid: boolean;
  safeToExecute: boolean;
  totalCycleTimeSec: number;
  totalPathLengthMm: number;
  laserOnDurationSec: number;
  minClearanceZMm: number;
  segments: ValidatedWaypointSegment[];
  violations: WaypointSafetyViolation[];
  gcodeListing: string;
}

export interface GCodePlaybackSample {
  angles: JointAnglesDeg;
  isWelding: boolean;
  activeWaypointIndex: number;
  activeCommand: GCodeCommand;
  activeLabel: string;
  elapsedSec: number;
  totalCycleTimeSec: number;
  progress01: number;
  tcpMm: Point3Dmm;
}

export interface MaintenanceRoiInput {
  downtimeCostPerHrVnd: number;
  plannedEventsPerYear: number;
  avgUnplannedBreakdownHrs: number;
  plannedSwapHrs: number;
  spareBearingKitVnd: number;
  reactiveBreakdownRepairVnd: number;
  usdExchangeRateVnd: number;
}

export interface MaintenanceRoiResult {
  liveRiskMultiplier: number;
  liveUrgencyLevel: 'routine' | 'elevated' | 'critical';
  projectedFailureWindowDays: number;
  avoidedDowntimeHoursPerYear: number;
  plannedAnnualCostVnd: number;
  reactiveAnnualCostVnd: number;
  annualOpexSavingsVnd: number;
  annualOpexSavingsUsd: number;
  avoidedDowntimeValueVnd: number;
  partsCostDeltaVnd: number;
  roiPct: number;
  paybackMonths: number;
}

export type IkPresetId = 'pick-conveyor' | 'weld-jig' | 'park-home';

export interface JointAnglesDeg {
  j1: number; // Base yaw (-170 to 170 deg)
  j2: number; // Shoulder pitch (-65 to 85 deg)
  j3: number; // Elbow pitch (-120 to 75 deg)
  j4: number; // Wrist pitch (-110 to 110 deg)
  j5: number; // Wrist roll (-180 to 180 deg)
  gripper: number; // 0 = closed clamp, 100 = full open
}

export interface Point3Dmm {
  x: number;
  y: number;
  z: number;
}

export interface ForwardKinematicsResult {
  shoulderMm: Point3Dmm;
  elbowMm: Point3Dmm;
  wristMm: Point3Dmm;
  endEffectorMm: Point3Dmm;
  horizontalReachMm: number;
  totalReachMm: number;
  withinEnvelope: boolean;
  jointTorquesNm: {
    j1: number;
    j2: number;
    j3: number;
    j4: number;
    j5: number;
  };
  peakLoadPct: number;
}

export interface InverseKinematicsResult {
  angles: JointAnglesDeg;
  reachable: boolean;
  clamped: boolean;
  positionErrorMm: number;
  computedTipMm: Point3Dmm;
}

export type AutoCycleStageId =
  | 'pick-approach'
  | 'clamp-workpiece'
  | 'transfer-jig'
  | 'laser-weld'
  | 'retract-home';

export interface AutoCycleSample {
  angles: JointAnglesDeg;
  stageId: AutoCycleStageId;
  isWelding: boolean;
  payloadKg: number;
  cycleProgress01: number;
}

export type FaultId =
  | 'spindle-overheat'
  | 'bearing-crack'
  | 'conveyor-jam'
  | 'grid-sag';

export type ActiveFaults = Record<FaultId, boolean>;

export type Iso10816Zone = 'A' | 'B' | 'C' | 'D';

export interface FftBin {
  freqHz: number;
  amplitudeMmS: number;
  marker?: '1X' | 'BPFO' | 'BPFI' | 'GMF' | 'RES';
}

export interface VibrationFftResult {
  bins: FftBin[];
  rmsVelocityMmS: number;
  isoZone: Iso10816Zone;
  peakFreqHz: number;
  peakAmplitudeMmS: number;
  bpfiAmplitudeMmS: number;
  bpfoAmplitudeMmS: number;
  shaft1xAmplitudeMmS: number;
  gearMeshAmplitudeMmS: number;
}

export interface WeibullPoint {
  hours: number;
  survivalPct: number;
}

export interface WeibullRulResult {
  rulHours: number;
  healthIndexPct: number;
  failureProbability30dPct: number;
  mtbfHours: number;
  betaShape: number;
  etaScaleHours: number;
  stressMultiplier: number;
  curve: WeibullPoint[];
}

export interface OeeTelemetry {
  availabilityPct: number;
  performancePct: number;
  qualityPct: number;
  oeePct: number;
  cycleTimeSec: number;
  throughputUnitsPerHr: number;
  passedParts: number;
  rejectedParts: number;
  yieldPct: number;
  spindleTempC: number;
  bearingTempC: number;
  ambientTempC: number;
  motorLoadPct: number;
  gridVoltageV: number;
  gridThdPct: number;
  conveyorSpeedMps: number;
  activeFaultCount: number;
  statusLevel: 'nominal' | 'warning' | 'critical';
}

export interface SparePartBomItem {
  sku: string;
  nameEn: string;
  nameVi: string;
  qty: number;
  unitCostVnd: number;
}

export interface PredictiveWorkOrder {
  id: string;
  faultId: FaultId;
  priority: 'P1-CRITICAL' | 'P2-HIGH';
  assetCode: string;
  titleEn: string;
  titleVi: string;
  diagnosisEn: string;
  diagnosisVi: string;
  estimatedRepairMin: number;
  downtimePreventedVnd: number;
  bomTotalVnd: number;
  spareParts: SparePartBomItem[];
  recommendedActionEn: string;
  recommendedActionVi: string;
}

export type EvnTariffTier = 'off-peak' | 'normal' | 'peak';

export interface HourlyEnergyPoint {
  hour: number;
  tariffTier: EvnTariffTier;
  tariffVndPerKwh: number;
  factoryLoadKw: number;
  solarGenKw: number;
  bessDispatchKw: number; // positive = discharging to factory, negative = charging
  netGridKw: number;
  baselineCostVnd: number;
  optimizedCostVnd: number;
}

export interface EnergyOptimizerInput {
  solarKwp: number; // 100 - 1000 kWp
  bessKwh: number; // 0 - 1200 kWh
  shiftUtilizationPct: number; // 60 - 100%
  activeFaultPenaltyKw: number; // extra waste kW during active faults
}

export interface EnergyOptimizerResult {
  hourly: HourlyEnergyPoint[];
  dailyLoadKwh: number;
  dailySolarKwh: number;
  monthlyBaselineVnd: number;
  monthlyOptimizedVnd: number;
  monthlySavingsVnd: number;
  annualSavingsVnd: number;
  savingsPct: number;
  peakShavingPct: number;
  solarSelfConsumptionPct: number;
  annualCo2AvoidedTons: number;
  capexVnd: number;
  paybackYears: number;
}

export interface AgvTelemetry {
  id: string;
  name: string;
  socPct: number;
  speedMps: number;
  payloadKg: number;
  zone: string;
  status: 'patrol' | 'yielding' | 'charging';
}
