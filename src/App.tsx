import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CAMERA_PRESETS,
  IK_TARGET_PRESETS,
  INITIAL_ACTIVE_FAULTS,
  PLANT_METADATA,
} from './data/factoryCatalog';
import { I18N } from './data/i18n';
import { computeEnergyOptimization } from './engines/energyOptimizer';
import {
  computeAgvFleetTelemetry,
  computeOeeTelemetry,
  computeVibrationFft,
  computeWeibullRul,
  generateWorkOrders,
} from './engines/factoryTwin';
import {
  DEFAULT_GCODE_WAYPOINTS,
  sampleGCodeProgram,
  validateGCodeProgram,
} from './engines/gcodeSequencerEngine';
import {
  computeForwardKinematics,
  HOME_JOINT_ANGLES,
  sampleAutoCycle,
  solveInverseKinematics,
} from './engines/kinematics';
import {
  AeroForgeLogoIcon,
  BatteryReliabilityIcon,
  CameraIcon,
  CodeTerminalIcon,
  CpuNodeIcon,
  CrosshairIcon,
  DownloadIcon,
  FactoryBalanceIcon,
  KeyEnterpriseIcon,
  LayersGridIcon,
  MoonIcon,
  PrinterIcon,
  SolarBoltIcon,
  SpcChartIcon,
  SunIcon,
  ThermalIcon,
  WaveformIcon,
} from './components/Icons';
import { RobotKinematicsPanel } from './components/RobotKinematicsPanel';
import type {
  ActiveFaults,
  CameraPresetId,
  EnergyOptimizerInput,
  FaultId,
  GCodeWaypoint,
  IkPresetId,
  JointAnglesDeg,
  Lang,
  RobotControlMode,
  ThemeMode,
} from './types/factory';
import {
  buildDigitalTwinSnapshotJson,
  buildTelemetryCsv,
  triggerTextDownload,
} from './utils/exportDossier';
import {
  formatFpsTelemetry,
  resolveStudioShortcutAction,
  type FpsTelemetrySample,
} from './utils/studioMotion';

const FactoryTwinStage3D = lazy(() => import('./scene/FactoryTwinStage3D'));
const GCodeSequencerPanel = lazy(() => import('./components/GCodeSequencerPanel'));
const PredictiveMaintenanceLab = lazy(() => import('./components/PredictiveMaintenanceLab'));
const EnergyCarbonPanel = lazy(() => import('./components/EnergyCarbonPanel'));
const SpcQualityLab = lazy(() => import('./components/SpcQualityLab'));
const LineBalancingPanel = lazy(() => import('./components/LineBalancingPanel'));
const ReliabilityEnergyLab = lazy(() => import('./components/ReliabilityEnergyLab'));
const EnterpriseLicenseModal = lazy(() => import('./components/EnterpriseLicenseModal'));
const ShiftPrintDossier = lazy(() => import('./components/ShiftPrintDossier'));

type ScadaModuleId =
  | 'factory-stage'
  | 'gcode-sequencer'
  | 'predictive-lab'
  | 'evn-energy'
  | 'spc-quality'
  | 'line-balancing'
  | 'reliability-energy';

function ModuleChunkFallback({ label }: { label: string }) {
  return (
    <div className="flex min-h-[220px] items-center justify-center border-b border-[var(--border)] bg-[var(--bg-subtle)] p-6 font-mono-tech text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
      INITIALIZING MODULE // {label} ...
    </div>
  );
}

export function App() {
  const [lang, setLang] = useState<Lang>('en');
  // Default theme: Precision Daylight Engineering CAD (Siemens MindSphere / 3DEXPERIENCE)
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [activeModule, setActiveModule] = useState<ScadaModuleId>('factory-stage');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [thermalMode, setThermalMode] = useState<boolean>(false);

  // 6-Axis Robot Control State
  const [robotMode, setRobotMode] = useState<RobotControlMode>('auto');
  const [liveAutoState, setLiveAutoState] = useState<{
    angles: JointAnglesDeg;
    stageId: 'pick-approach' | 'clamp-workpiece' | 'transfer-jig' | 'laser-weld' | 'retract-home';
    cncCuttingActive: boolean;
  } | null>(null);
  const [manualAngles, setManualAngles] = useState<JointAnglesDeg>(HOME_JOINT_ANGLES);
  const [activeIkPreset, setActiveIkPreset] = useState<IkPresetId | null>(null);
  const [manualWelding, setManualWelding] = useState<boolean>(false);

  // Programmable 6-Axis G-Code Sequencer State
  const [gcodeWaypoints, setGcodeWaypoints] = useState<GCodeWaypoint[]>(() =>
    DEFAULT_GCODE_WAYPOINTS.map((w) => ({ ...w, angles: { ...w.angles } })),
  );
  const [gcodePlaying, setGcodePlaying] = useState<boolean>(false);
  const [gcodeElapsedSec, setGcodeElapsedSec] = useState<number>(0);

  // Simulation time & live QA vision arch inspection counters (starts in active Laser Weld phase)
  const [simSec, setSimSec] = useState<number>(5.0);
  const [qaPassed, setQaPassed] = useState<number>(412);
  const [qaRejected, setQaRejected] = useState<number>(4);

  // Live Fault Injectors
  const [activeFaults, setActiveFaults] = useState<ActiveFaults>(INITIAL_ACTIVE_FAULTS);

  // EVN 3-Tier Solar & BESS Optimizer State
  const [energyInput, setEnergyInput] = useState<EnergyOptimizerInput>({
    solarKwp: 450,
    bessKwh: 500,
    shiftUtilizationPct: 85,
    activeFaultPenaltyKw: 0,
  });

  // Enterprise License Modal (MBBank VietQR 29.9M VND)
  const [licenseModalOpen, setLicenseModalOpen] = useState<boolean>(false);
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [resetCameraSeq, setResetCameraSeq] = useState<number>(0);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [fpsTelemetry, setFpsTelemetry] = useState<FpsTelemetrySample>({
    fps: 60,
    frameMs: 16.7,
    paused: false,
  });

  // Live v3.0/v4.0 Left-Rail telemetry summaries from lazy SPC, TOC & RUL/BESS modules
  const [spcSummary, setSpcSummary] = useState<{
    cpk: number;
    inControl: boolean;
    violationCount: number;
  }>({ cpk: 1.68, inControl: true, violationCount: 0 });
  const [lineSummary, setLineSummary] = useState<{
    lbePct: number;
    taktCompliant: boolean;
    bottleneckCode: string;
  }>({ lbePct: 59.2, taktCompliant: false, bottleneckCode: 'ST-01' });
  const [reliabilitySummary, setReliabilitySummary] = useState<{
    bessSavingsPct: number;
    peakShavingKw: number;
    optimalPmHours: number;
    pmOverdue: boolean;
  }>({ bessSavingsPct: 24.0, peakShavingKw: 225, optimalPmHours: 3395, pmOverdue: false });

  const handleSpcSummaryChange = useCallback(
    (next: { cpk: number; inControl: boolean; violationCount: number }) => {
      setSpcSummary(next);
    },
    [],
  );

  const handleLineSummaryChange = useCallback(
    (next: { lbePct: number; taktCompliant: boolean; bottleneckCode: string }) => {
      setLineSummary(next);
    },
    [],
  );

  const handleReliabilitySummaryChange = useCallback(
    (next: {
      bessSavingsPct: number;
      peakShavingKw: number;
      optimalPmHours: number;
      pmOverdue: boolean;
    }) => {
      setReliabilitySummary(next);
    },
    [],
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const gcodeValidation = useMemo(
    () => validateGCodeProgram(gcodeWaypoints),
    [gcodeWaypoints],
  );

  // Safety interlock: immediately stop playback if a user introduces a collision/joint violation
  useEffect(() => {
    if (!gcodeValidation.safeToExecute && gcodePlaying) {
      setGcodePlaying(false);
    }
  }, [gcodeValidation.safeToExecute, gcodePlaying]);

  // Smooth deterministic simulation clock (20 Hz UI telemetry update for Auto Cycle, G-Code & AGVs; pauses when hidden/paused)
  useEffect(() => {
    if (simPaused) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setSimSec((prev) => prev + 0.05);
      setGcodeElapsedSec((prev) => (gcodePlaying ? prev + 0.05 : prev));
    }, 50);
    return () => window.clearInterval(id);
  }, [gcodePlaying, simPaused]);

  const autoSample = useMemo(() => {
    const cyclePeriodSec = activeFaults['grid-sag'] ? 14.5 : 9.5;
    return sampleAutoCycle(simSec / cyclePeriodSec);
  }, [simSec, activeFaults]);

  const gcodeSample = useMemo(
    () => sampleGCodeProgram(gcodeWaypoints, gcodeElapsedSec, gcodeValidation),
    [gcodeWaypoints, gcodeElapsedSec, gcodeValidation],
  );

  const effectiveAngles =
    robotMode === 'auto'
      ? (liveAutoState?.angles ?? autoSample.angles)
      : robotMode === 'gcode'
        ? gcodeSample.angles
        : manualAngles;
  const effectiveWelding =
    robotMode === 'auto'
      ? Boolean(liveAutoState?.cncCuttingActive)
      : robotMode === 'gcode'
        ? gcodeSample.isWelding
        : manualWelding;

  const fk = useMemo(
    () =>
      computeForwardKinematics(
        effectiveAngles,
        robotMode === 'auto' ? autoSample.payloadKg : 16,
      ),
    [effectiveAngles, robotMode, autoSample.payloadKg],
  );

  const telemetry = useMemo(
    () => computeOeeTelemetry(activeFaults, qaPassed, qaRejected),
    [activeFaults, qaPassed, qaRejected],
  );

  const fft = useMemo(
    () => computeVibrationFft(activeFaults, Math.floor(simSec * 2) * 0.15),
    [activeFaults, simSec],
  );

  const rul = useMemo(
    () => computeWeibullRul(activeFaults, fft.rmsVelocityMmS, telemetry.spindleTempC),
    [activeFaults, fft.rmsVelocityMmS, telemetry.spindleTempC],
  );

  const workOrders = useMemo(
    () => generateWorkOrders(activeFaults, telemetry, fft, rul),
    [activeFaults, telemetry, fft, rul],
  );

  const agvFleet = useMemo(
    () => computeAgvFleetTelemetry(activeFaults, simSec),
    [activeFaults, simSec],
  );

  const faultEnergyPenaltyKw =
    (activeFaults['grid-sag'] ? 42 : 0) +
    (activeFaults['spindle-overheat'] ? 24 : 0) +
    (activeFaults['bearing-crack'] ? 18 : 0);

  const energyResult = useMemo(
    () =>
      computeEnergyOptimization({
        ...energyInput,
        activeFaultPenaltyKw: faultEnergyPenaltyKw,
      }),
    [energyInput, faultEnergyPenaltyKw],
  );

  const handleCameraPreset = useCallback((id: CameraPresetId) => {
    setCameraPreset(id);
    if (id === 'thermal-cam') {
      setThermalMode(true);
    }
  }, []);

  const handleNavigateModule = useCallback((id: ScadaModuleId) => {
    setActiveModule(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  // VIP Pro Studio Keyboard Shortcuts (1-7 SCADA modules, Space play/pause sim, R reset camera, L EN/VI, ? legend)
  useEffect(() => {
    const moduleOrder: ScadaModuleId[] = [
      'factory-stage',
      'gcode-sequencer',
      'predictive-lab',
      'evn-energy',
      'spc-quality',
      'line-balancing',
      'reliability-energy',
    ];
    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolveStudioShortcutAction(event, {
        viewCount: moduleOrder.length,
        shortcutsOpen,
      });
      if (!action) return;

      if (action.type === 'select-view') {
        const nextMod = moduleOrder[action.index];
        if (nextMod) handleNavigateModule(nextMod);
      } else if (action.type === 'toggle-play') {
        event.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === 'reset-view') {
        setCameraPreset('overview');
        setThermalMode(false);
        setResetCameraSeq((prev) => prev + 1);
      } else if (action.type === 'toggle-lang') {
        setLang((prev) => (prev === 'en' ? 'vi' : 'en'));
      } else if (action.type === 'toggle-shortcuts') {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (action.type === 'close-shortcuts') {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNavigateModule, shortcutsOpen]);

  const handleQaInspect = useCallback((passed: boolean) => {
    if (passed) {
      setQaPassed((p) => p + 1);
    } else {
      setQaRejected((r) => r + 1);
    }
  }, []);

  const handleToggleFault = useCallback((faultId: FaultId) => {
    setActiveFaults((prev) => ({
      ...prev,
      [faultId]: !prev[faultId],
    }));
  }, []);

  const handleSetFault = useCallback((faultId: FaultId, active: boolean) => {
    setActiveFaults((prev) => ({
      ...prev,
      [faultId]: active,
    }));
  }, []);

  const handleToggleThermal = useCallback(() => {
    setThermalMode((prev) => !prev);
  }, []);

  const handleLiveRobotSync = useCallback(
    (payload: { angles: JointAnglesDeg; robotPhase: string; cncCuttingActive: boolean }) => {
      const stageId: 'pick-approach' | 'clamp-workpiece' | 'transfer-jig' | 'laser-weld' | 'retract-home' =
        payload.robotPhase === 'pick-approach'
          ? 'pick-approach'
          : payload.robotPhase === 'pick-clamp' || payload.robotPhase === 'cnc-pick-clamp'
            ? 'clamp-workpiece'
            : payload.robotPhase === 'carry-to-cnc' || payload.robotPhase === 'carry-to-outbound'
              ? 'transfer-jig'
              : payload.cncCuttingActive
                ? 'laser-weld'
                : 'retract-home';
      setLiveAutoState({
        angles: payload.angles,
        stageId,
        cncCuttingActive: payload.cncCuttingActive,
      });
    },
    [],
  );

  const handleClearFaults = useCallback(() => {
    setActiveFaults({ ...INITIAL_ACTIVE_FAULTS });
  }, []);

  const handleJointChange = useCallback(
    (key: keyof JointAnglesDeg, value: number) => {
      setActiveIkPreset(null);
      setManualWelding(false);
      setManualAngles((prev) => ({
        ...prev,
        [key]: value,
      }));
    },
    [],
  );

  const handleSelectIkPreset = useCallback((presetId: IkPresetId) => {
    const spec = IK_TARGET_PRESETS.find((p) => p.id === presetId);
    if (!spec) return;
    const solved = solveInverseKinematics(
      spec.targetMm,
      spec.toolPitchDeg,
      spec.j5Deg,
      spec.gripper,
    );
    setGcodePlaying(false);
    setRobotMode('manual');
    setActiveIkPreset(presetId);
    setManualAngles(solved.angles);
    setManualWelding(spec.isWelding);
  }, []);

  const handleRobotModeChange = useCallback(
    (nextMode: RobotControlMode) => {
      if (nextMode !== 'gcode') {
        setGcodePlaying(false);
      } else if (gcodeValidation.safeToExecute) {
        setGcodePlaying(true);
      }
      setRobotMode(nextMode);
    },
    [gcodeValidation.safeToExecute],
  );

  const handleGcodePlay = useCallback(() => {
    if (!gcodeValidation.safeToExecute) return;
    setRobotMode('gcode');
    setGcodePlaying(true);
  }, [gcodeValidation.safeToExecute]);

  const handleGcodePause = useCallback(() => {
    setGcodePlaying(false);
  }, []);

  const handleGcodeStop = useCallback(() => {
    setGcodePlaying(false);
    setGcodeElapsedSec(0);
  }, []);

  const handleGcodeJump = useCallback(
    (index: number) => {
      const seg = gcodeValidation.segments[index];
      if (!seg) return;
      setRobotMode('gcode');
      setGcodePlaying(false);
      setGcodeElapsedSec(seg.cumulativeStartSec + 0.05);
    },
    [gcodeValidation.segments],
  );

  const buildExportPayload = () => ({
    timestampIso: new Date().toISOString(),
    angles: effectiveAngles,
    fk,
    telemetry,
    fft,
    rul,
    faults: activeFaults,
    workOrders,
    energy: energyResult,
  });

  const handleExportCsv = () => {
    const csv = buildTelemetryCsv(buildExportPayload());
    triggerTextDownload(csv, 'aeroforge-shift-telemetry.csv', 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const json = buildDigitalTwinSnapshotJson(buildExportPayload());
    triggerTextDownload(
      json,
      'aeroforge-digital-twin-snapshot.json',
      'application/json;charset=utf-8',
    );
  };

  const t = I18N[lang];
  const activeCameraMeta =
    CAMERA_PRESETS.find((c) => c.id === cameraPreset) ?? CAMERA_PRESETS[0];

  const scadaTabs: Array<{
    id: ScadaModuleId;
    code: string;
    label: string;
    sub: string;
    metric: string;
    alert?: boolean;
    icon: 'floor' | 'gcode' | 'fft' | 'energy' | 'spc' | 'balance' | 'bess-rul';
  }> = [
    {
      id: 'factory-stage',
      code: '01',
      label: t.nav3d,
      sub: 'BAY-A // 1:100',
      metric: `${telemetry.oeePct.toFixed(1)}%`,
      alert: telemetry.oeePct < 65,
      icon: 'floor',
    },
    {
      id: 'gcode-sequencer',
      code: '02',
      label: t.navGcode,
      sub: 'ISO 6983 // Z>=120',
      metric: gcodeValidation.safeToExecute
        ? `${gcodeValidation.totalCycleTimeSec.toFixed(1)}s`
        : 'LOCK',
      alert: !gcodeValidation.safeToExecute,
      icon: 'gcode',
    },
    {
      id: 'predictive-lab',
      code: '03',
      label: t.navPredictive,
      sub: 'ISO 10816-3 + ROI',
      metric: `Z-${fft.isoZone}`,
      alert: fft.isoZone === 'D' || fft.isoZone === 'C',
      icon: 'fft',
    },
    {
      id: 'evn-energy',
      code: '04',
      label: t.navEnergy,
      sub: 'EVN 22KV 3-TIER',
      metric: `-${energyResult.savingsPct.toFixed(0)}%`,
      icon: 'energy',
    },
    {
      id: 'spc-quality',
      code: '05',
      label: t.navSpc,
      sub: 'X-BAR & R // CPK',
      metric: `Cpk ${spcSummary.cpk.toFixed(2)}`,
      alert: !spcSummary.inControl || spcSummary.cpk < 1.33,
      icon: 'spc',
    },
    {
      id: 'line-balancing',
      code: '06',
      label: t.navLineBalance,
      sub: 'TOC // YAMAZUMI',
      metric: `${lineSummary.lbePct.toFixed(0)}%`,
      alert: !lineSummary.taktCompliant,
      icon: 'balance',
    },
    {
      id: 'reliability-energy',
      code: '07',
      label: t.navReliabilityEnergy,
      sub: 'WEIBULL // ISO 50001',
      metric: `-${reliabilitySummary.bessSavingsPct.toFixed(0)}%`,
      alert: reliabilitySummary.pmOverdue,
      icon: 'bess-rul',
    },
  ];

  const plantAssetNodes: Array<{
    code: string;
    readout: string;
    status: 'nominal' | 'warning' | 'critical';
    onSelect: () => void;
  }> = [
    {
      code: 'KR-60 6-AXIS',
      readout:
        robotMode === 'auto'
          ? 'AUTO'
          : robotMode === 'gcode'
            ? gcodePlaying
              ? 'G-CODE'
              : 'HOLD'
            : 'MANUAL',
      status: !gcodeValidation.safeToExecute
        ? 'critical'
        : activeFaults['grid-sag']
          ? 'warning'
          : 'nominal',
      onSelect: () => {
        handleCameraPreset('robot-cell');
        handleNavigateModule('factory-stage');
      },
    },
    {
      code: PLANT_METADATA.spindleAsset,
      readout: `${telemetry.spindleTempC.toFixed(1)}°C`,
      status:
        activeFaults['spindle-overheat'] || activeFaults['bearing-crack']
          ? 'critical'
          : 'nominal',
      onSelect: () => {
        handleCameraPreset('thermal-cam');
        handleNavigateModule('factory-stage');
      },
    },
    {
      code: PLANT_METADATA.conveyorAsset,
      readout: activeFaults['conveyor-jam'] ? 'HALT' : `${telemetry.conveyorSpeedMps.toFixed(1)}m/s`,
      status: activeFaults['conveyor-jam'] ? 'critical' : 'nominal',
      onSelect: () => {
        handleCameraPreset('optical-qa');
        handleNavigateModule('factory-stage');
      },
    },
    {
      code: 'AGV-01 / AGV-02',
      readout: `${agvFleet[0]?.socPct ?? 88}% SOC`,
      status: activeFaults['conveyor-jam'] || activeFaults['grid-sag'] ? 'warning' : 'nominal',
      onSelect: () => {
        handleCameraPreset('agv-corridor');
        handleNavigateModule('factory-stage');
      },
    },
    {
      code: PLANT_METADATA.gridAsset,
      readout: `${telemetry.gridVoltageV}V`,
      status: activeFaults['grid-sag'] ? 'critical' : 'nominal',
      onSelect: () => {
        handleNavigateModule('evn-energy');
      },
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Top German Industrial DIN Command Ribbon */}
      <header className="sticky top-0 z-40 border-t-[3px] border-t-[var(--cobalt)] border-b border-[var(--border)] bg-[var(--surface)] no-print">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
          {/* Brand Identity Plate */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface-elevated)]">
              <AeroForgeLogoIcon className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold tracking-tight text-[var(--ink)] sm:text-base">
                  AEROFORGE 3D
                </span>
                <span className="rounded-[2px] border border-[var(--cobalt-border)] bg-[var(--cobalt-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[var(--cobalt)]">
                  v5.0
                </span>
                <span className="hidden items-center gap-1.5 rounded-[3px] border border-[var(--emerald)]/45 bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[var(--emerald-bright)] sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--emerald-bright)]" />
                  {t.liveScada}
                </span>
              </div>
              <p className="font-mono-tech truncate text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                {PLANT_METADATA.plantId} // DWG-KR60-A1 · {t.brandSub}
              </p>
            </div>
          </div>

          {/* Center Blueprint Status Strip (Wide Desktop) */}
          <div className="hidden items-center divide-x divide-[var(--border)] rounded-[4px] border border-[var(--border)] bg-[var(--surface-elevated)] font-mono-tech text-[10px] 2xl:flex">
            <div className="px-2.5 py-1 text-[var(--ink-secondary)]">
              <span className="text-[var(--muted)]">BAY: </span>
              <strong className="text-[var(--ink)]">BAY-A // 1:100</strong>
            </div>
            <div className="px-2.5 py-1 text-[var(--ink-secondary)]">
              <span className="text-[var(--muted)]">STD: </span>
              <strong className="text-[var(--ink)]">ISO 10816-3</strong>
            </div>
            <div className="px-2.5 py-1">
              <span className="text-[var(--muted)]">{t.activeAlarms}: </span>
              <strong
                className={
                  telemetry.activeFaultCount > 0
                    ? 'text-[var(--crimson-bright)]'
                    : 'text-[var(--emerald-bright)]'
                }
              >
                {telemetry.activeFaultCount}
              </strong>
            </div>
          </div>

          {/* Precision CAD Utility & Commissioning Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Export CSV / JSON / Print A4 */}
            <button
              type="button"
              data-testid="export-csv-btn"
              onClick={handleExportCsv}
              className="hidden items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] md:inline-flex cursor-pointer"
            >
              <DownloadIcon className="h-3 w-3" />
              {t.exportCsv}
            </button>
            <button
              type="button"
              data-testid="export-json-btn"
              onClick={handleExportJson}
              className="hidden items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] lg:inline-flex cursor-pointer"
            >
              <DownloadIcon className="h-3 w-3" />
              {t.exportJson}
            </button>
            <button
              type="button"
              data-testid="print-a4-btn"
              onClick={() => window.print()}
              className="hidden items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] sm:inline-flex cursor-pointer"
            >
              <PrinterIcon className="h-3 w-3" />
              {t.printA4}
            </button>

            <span className="hidden h-5 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />

            {/* EN / VI Bilingual Switch */}
            <button
              type="button"
              data-testid="lang-toggle-btn"
              onClick={() => setLang((prev) => (prev === 'en' ? 'vi' : 'en'))}
              className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink)] hover:border-[var(--cobalt)] cursor-pointer"
              aria-label="Toggle language EN / VI"
            >
              {lang === 'en' ? 'EN / VI' : 'VI / EN'}
            </button>

            {/* Studio Keyboard Shortcuts Toggle (?) */}
            <button
              type="button"
              data-testid="btn-shortcuts-toggle"
              aria-expanded={shortcutsOpen}
              aria-label={lang === 'vi' ? 'Phím tắt CAD (?)' : 'CAD Keyboard Shortcuts (?)'}
              title={lang === 'vi' ? 'Phím tắt (?)' : 'Shortcuts (?)'}
              onClick={() => setShortcutsOpen((prev) => !prev)}
              className={`hidden h-[30px] w-[30px] items-center justify-center rounded-[4px] border font-mono-tech text-[11px] font-bold transition-colors sm:inline-flex cursor-pointer ${
                shortcutsOpen
                  ? 'border-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--cobalt)]'
                  : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--muted)] hover:border-[var(--cobalt)] hover:text-[var(--ink)]'
              }`}
            >
              ?
            </button>

            {/* Daylight CAD / Night Shift Theme Switch */}
            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
              aria-label="Toggle Daylight CAD and Night Shift theme"
              title={theme === 'light' ? t.nightConsole : t.daylightCad}
            >
              {theme === 'light' ? (
                <MoonIcon className="h-3.5 w-3.5 text-[var(--cobalt)]" />
              ) : (
                <SunIcon className="h-3.5 w-3.5 text-[var(--amber)]" />
              )}
              <span className="hidden md:inline">
                {theme === 'light' ? t.daylightCad : t.nightConsole}
              </span>
            </button>

            {/* Enterprise License MBBank VietQR Modal CTA */}
            <button
              type="button"
              data-testid="open-license-modal-btn"
              onClick={() => setLicenseModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--cobalt)] bg-[var(--cobalt)] px-2.5 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--on-cobalt)] transition-opacity hover:opacity-95 sm:px-3 sm:text-[11px] cursor-pointer"
            >
              <KeyEnterpriseIcon className="h-3.5 w-3.5" />
              <span className="truncate">{t.enterpriseBtn}</span>
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Structured SCADA Module Tab Bar (< xl) */}
        <nav
          aria-label="SCADA module tabs"
          className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--surface-elevated)] sm:grid-cols-4 lg:grid-cols-7 lg:divide-y-0 xl:hidden"
        >
          {scadaTabs.map((tab) => {
            const active = activeModule === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleNavigateModule(tab.id)}
                className={`flex items-center justify-center gap-1.5 border-b-2 px-2 py-2 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'border-b-[var(--cobalt)] bg-[var(--surface)] text-[var(--cobalt)]'
                    : 'border-b-transparent text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                <span className="text-[9px] text-[var(--muted)]">{tab.code}</span>
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* WORKSTATION SHELL: Left Structured SCADA Rail + Right Engineering Drafting Canvas */}
      <div className="no-print xl:grid xl:grid-cols-[252px_minmax(0,1fr)]">
        {/* LEFT STRUCTURED SCADA MODULE RAIL & ASSET TREE (Desktop) */}
        <aside className="hidden flex-col justify-between border-r border-[var(--border)] bg-[var(--surface)] xl:sticky xl:top-[55px] xl:flex xl:h-[calc(100vh-55px)] xl:overflow-y-auto">
          <div>
            {/* Structured SCADA Module Tabs */}
            <div className="border-b border-[var(--border)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--muted)]">
                  {t.scadaModules}
                </span>
                <span className="font-mono-tech text-[9px] font-bold text-[var(--cobalt)]">
                  7 ACTIVE
                </span>
              </div>

              <nav className="space-y-1" aria-label="SCADA Workstation Modules">
                {scadaTabs.map((tab) => {
                  const active = activeModule === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleNavigateModule(tab.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-[4px] border border-l-[3px] px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--cobalt-border)] border-l-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--ink)]'
                          : 'border-transparent border-l-transparent bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {tab.icon === 'floor' && (
                          <LayersGridIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        {tab.icon === 'gcode' && (
                          <CodeTerminalIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        {tab.icon === 'fft' && (
                          <WaveformIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        {tab.icon === 'energy' && (
                          <SolarBoltIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        {tab.icon === 'spc' && (
                          <SpcChartIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        {tab.icon === 'balance' && (
                          <FactoryBalanceIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        {tab.icon === 'bess-rul' && (
                          <BatteryReliabilityIcon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-[var(--cobalt)]' : 'text-[var(--muted)]'
                            }`}
                          />
                        )}
                        <div className="min-w-0">
                          <span className="block truncate font-display text-[11px] font-bold leading-tight">
                            {tab.code} · {tab.label}
                          </span>
                          <span className="block font-mono-tech text-[9px] text-[var(--muted)]">
                            {tab.sub}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-[2px] border px-1.5 py-0.5 font-mono-tech text-[9px] font-bold ${
                          tab.alert
                            ? 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]'
                        }`}
                      >
                        {tab.metric}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Live IEC 62541 Plant Asset Tree */}
            <div className="border-b border-[var(--border)] p-3">
              <div className="mb-2 flex items-center gap-1.5">
                <CpuNodeIcon className="h-3.5 w-3.5 text-[var(--cobalt)]" />
                <span className="font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--muted)]">
                  {t.assetTree}
                </span>
              </div>

              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2 font-mono-tech">
                <div className="mb-1.5 flex items-center justify-between border-b border-[var(--border)] pb-1 text-[10px] font-bold text-[var(--ink)]">
                  <span>{PLANT_METADATA.plantId}</span>
                  <span className="text-[9px] text-[var(--cobalt)]">BAY-A</span>
                </div>
                <ul className="space-y-1">
                  {plantAssetNodes.map((node) => (
                    <li key={node.code}>
                      <button
                        type="button"
                        onClick={node.onSelect}
                        className="flex w-full items-center justify-between gap-1.5 rounded-[3px] px-1.5 py-1 text-[10px] transition-colors hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-[1px] ${
                              node.status === 'critical'
                                ? 'bg-[var(--crimson)]'
                                : node.status === 'warning'
                                  ? 'bg-[var(--amber)]'
                                  : 'bg-[var(--emerald)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate font-semibold text-[var(--ink-secondary)]">
                            {node.code}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[9px] font-bold ${
                            node.status === 'critical'
                              ? 'text-[var(--crimson-bright)]'
                              : node.status === 'warning'
                                ? 'text-[var(--amber-bright)]'
                                : 'text-[var(--ink)]'
                          }`}
                        >
                          {node.readout}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* ISO 7200 Blueprint Drawing Metadata Block */}
          <div className="p-3 font-mono-tech text-[9px]">
            <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)]">
              <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 font-bold uppercase tracking-wider text-[var(--muted)]">
                {t.blueprintSpec}
              </div>
              <dl className="divide-y divide-[var(--border)]">
                <div className="flex justify-between px-2 py-1">
                  <dt className="text-[var(--muted)]">SCALE</dt>
                  <dd className="font-bold text-[var(--ink)]">BAY-A // 1:100</dd>
                </div>
                <div className="flex justify-between px-2 py-1">
                  <dt className="text-[var(--muted)]">UNITS</dt>
                  <dd className="font-bold text-[var(--ink)]">METRIC [MM]</dd>
                </div>
                <div className="flex justify-between px-2 py-1">
                  <dt className="text-[var(--muted)]">PROTOCOL</dt>
                  <dd className="font-bold text-[var(--cobalt)]">OPC-UA 250Hz</dd>
                </div>
                <div className="flex justify-between px-2 py-1">
                  <dt className="text-[var(--muted)]">RENDER</dt>
                  <dd className="font-bold text-[var(--ink)]">
                    {thermalMode ? 'FLIR IR' : 'CAD PBR'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </aside>

        {/* RIGHT ENGINEERING DRAFTING CANVAS */}
        <main className="min-w-0">
          {/* SECTION 1: FRAMED DARK PRECISION CAD VIEWPORT + 6-AXIS KINEMATICS DOCK */}
          <section
            id="factory-stage"
            className="cad-grid border-b border-[var(--border)] px-3 py-4 sm:px-5 sm:py-5"
          >
            <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_356px]">
              {/* Framed Dark Precision CAD Viewport Unit inside Light-Slate Engineering Shell */}
              <div className="flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] shadow-xs">
                {/* CAD Viewport Top Chrome Bezel */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="rounded-[2px] bg-[var(--cobalt)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold tracking-wider text-[var(--on-cobalt)]">
                      VP-01
                    </span>
                    <CrosshairIcon className="h-3.5 w-3.5 shrink-0 text-[var(--cobalt)]" />
                    <span className="truncate font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
                      BAY-A // 1:100 · {t.viewportLabel}
                    </span>
                    <span className="hidden rounded-[2px] border border-[var(--border)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase text-[var(--muted)] md:inline-block">
                      {lang === 'vi' ? activeCameraMeta.labelVi : activeCameraMeta.labelEn}
                    </span>
                  </div>

                  {/* Live 60 FPS Telemetry Pill + Thermal Infrared Mode Toggle Switch */}
                  <div className="flex items-center gap-1.5">
                    <span
                      data-testid="stage-fps-pill"
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)]"
                      title={lang === 'vi' ? 'Nhịp khung hình 3D trực tiếp' : 'Live 3D frame telemetry'}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-[1px] ${
                          fpsTelemetry.paused || simPaused
                            ? 'bg-[var(--amber)]'
                            : 'bg-[var(--emerald-bright)]'
                        }`}
                      />
                      <span>
                        {formatFpsTelemetry(
                          simPaused ? { fps: 0, frameMs: 0, paused: true } : fpsTelemetry,
                        )}
                      </span>
                    </span>

                    <button
                      type="button"
                      data-testid="thermal-mode-toggle"
                      aria-pressed={thermalMode}
                      onClick={() => setThermalMode((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                        thermalMode
                          ? 'border-[var(--amber)] bg-[var(--amber)] text-[var(--on-amber)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink)] hover:border-[var(--amber)]'
                      }`}
                    >
                      <ThermalIcon className="h-3.5 w-3.5" />
                      {thermalMode ? t.thermalActive : t.thermalMode}
                    </button>
                  </div>
                </div>

                {/* Structured Live SCADA Telemetry Bar (Crisp 1px Grid Hairlines) */}
                <div className="grid grid-cols-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] font-mono-tech sm:grid-cols-4">
                  <div className="border-b border-r border-[var(--border)] px-3 py-1.5 sm:border-b-0">
                    <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                      {t.hudOee}
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        telemetry.oeePct >= 82
                          ? 'text-[var(--emerald-bright)]'
                          : telemetry.oeePct >= 62
                            ? 'text-[var(--amber-bright)]'
                            : 'text-[var(--crimson-bright)]'
                      }`}
                    >
                      {telemetry.oeePct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="border-b border-[var(--border)] px-3 py-1.5 sm:border-b-0 sm:border-r">
                    <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                      {t.hudSpindle}
                    </span>
                    <span
                      data-testid="hud-spindle-temp"
                      className={`text-xs font-bold ${
                        telemetry.spindleTempC > 85
                          ? 'text-[var(--crimson-bright)]'
                          : 'text-[var(--cobalt)]'
                      }`}
                    >
                      {telemetry.spindleTempC.toFixed(1)}°C
                    </span>
                  </div>

                  <div className="border-r border-[var(--border)] px-3 py-1.5">
                    <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                      {t.hudVib}
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        fft.isoZone === 'D'
                          ? 'text-[var(--crimson-bright)]'
                          : fft.isoZone === 'C'
                            ? 'text-[var(--amber-bright)]'
                            : 'text-[var(--emerald-bright)]'
                      }`}
                    >
                      {fft.rmsVelocityMmS.toFixed(2)} mm/s (Z-{fft.isoZone})
                    </span>
                  </div>

                  <div className="px-3 py-1.5">
                    <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                      {t.hudQa}
                    </span>
                    <span className="text-xs font-bold text-[var(--ink)]">
                      <span className="text-[var(--emerald-bright)]">{telemetry.passedParts}</span>
                      {' / '}
                      <span className="text-[var(--crimson-bright)]">{telemetry.rejectedParts}</span>
                    </span>
                  </div>
                </div>

                {/* Top Horizontal CAD Drafting Ruler Strip */}
                <div
                  aria-hidden="true"
                  className="cad-ruler-x hidden h-5 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-inset)] pl-8 pr-3 font-mono-tech text-[8px] font-semibold text-[var(--muted)] select-none sm:flex"
                >
                  <span>0000</span>
                  <span>2000</span>
                  <span>4000</span>
                  <span>6000</span>
                  <span>8000</span>
                  <span>10000 MM · BAY-A // 1:100</span>
                </div>

                {/* Framed Dark Precision 3D WebGL Viewport with Left Vertical Ruler */}
                <div className="relative flex min-h-[380px] flex-1 bg-[var(--cad-viewport-bg)] sm:min-h-[480px] lg:min-h-[548px]">
                  {/* Left Vertical Blueprint Coordinate Ruler */}
                  <div
                    aria-hidden="true"
                    className="cad-ruler-y hidden w-6 shrink-0 flex-col items-center justify-between border-r border-[var(--border)] bg-[var(--bg-inset)] py-4 font-mono-tech text-[8px] font-bold text-[var(--muted)] select-none sm:flex"
                  >
                    <span>A1</span>
                    <span>A2</span>
                    <span>B1</span>
                    <span>B2</span>
                    <span>C1</span>
                  </div>

                  {/* Three.js Precision CAD Viewport Canvas + Subtle Blueprint Corner Reticles */}
                  <div className="relative min-w-0 flex-1">
                    <Suspense
                      fallback={
                        <div className="flex h-full min-h-[380px] items-center justify-center bg-[var(--cad-viewport-bg)] font-mono-tech text-xs font-bold uppercase tracking-wider text-[#94a3b8]">
                          INITIALIZING 3D WEBGL CAD VIEWPORT ...
                        </div>
                      }
                    >
                      <FactoryTwinStage3D
                        cameraPreset={cameraPreset}
                        thermalMode={thermalMode}
                        theme={theme}
                        lang={lang}
                        robotMode={robotMode}
                        jointAngles={effectiveAngles}
                        isWelding={effectiveWelding}
                        activeFaults={activeFaults}
                        telemetry={telemetry}
                        simPaused={simPaused}
                        resetSignal={resetCameraSeq}
                        onQaInspect={handleQaInspect}
                        onSetFault={handleSetFault}
                        onClearFaults={handleClearFaults}
                        onToggleThermal={handleToggleThermal}
                        onSelectCameraPreset={handleCameraPreset}
                        onLiveRobotSync={handleLiveRobotSync}
                        onFpsTelemetry={setFpsTelemetry}
                      />
                    </Suspense>

                    {/* Subtle CAD Corner L-Bracket Registration Hairlines */}
                    <div className="pointer-events-none absolute inset-2.5 z-10">
                      <span className="absolute left-0 top-0 h-3 w-3 border-l border-t border-[var(--cad-reticle)]" />
                      <span className="absolute right-0 top-0 h-3 w-3 border-r border-t border-[var(--cad-reticle)]" />
                      <span className="absolute bottom-0 left-0 h-3 w-3 border-b border-l border-[var(--cad-reticle)]" />
                      <span className="absolute bottom-0 right-0 h-3 w-3 border-b border-r border-[var(--cad-reticle)]" />

                      {/* Bottom-Left TCP Coordinate Readout (when Thermal Legend is off) */}
                      {!thermalMode && (
                        <span className="absolute bottom-0 left-1 hidden rounded-[2px] bg-[#070f1d]/80 px-1.5 py-0.5 font-mono-tech text-[9px] text-[#cbd5e1] sm:inline-block">
                          TCP [{fk.endEffectorMm.x.toFixed(0)}, {fk.endEffectorMm.y.toFixed(0)},{' '}
                          {fk.endEffectorMm.z.toFixed(0)}] mm
                        </span>
                      )}

                      {/* Bottom-Right Orbit Hint */}
                      <span className="absolute bottom-0 right-1 hidden rounded-[2px] bg-[#070f1d]/80 px-1.5 py-0.5 font-mono-tech text-[9px] text-[#94a3b8] md:inline-block">
                        {t.dragHint}
                      </span>
                    </div>

                    {/* FLIR Ironbow Thermal Calibration Bar (Docked cleanly at bottom-left when active) */}
                    {thermalMode && (
                      <div
                        data-testid="thermal-legend-bar"
                        className="absolute bottom-3 left-3 z-20 rounded-[4px] border border-[#f59e0b]/70 bg-[#070f1d]/92 px-3 py-2 font-mono-tech text-[#f8fafc]"
                      >
                        <div className="mb-1 flex items-center justify-between gap-4 text-[9px] font-bold uppercase text-[#fbbf24]">
                          <span>FLIR IRONBOW CALIBRATION</span>
                          <span>
                            MAX {Math.max(telemetry.spindleTempC, effectiveWelding ? 128 : 66).toFixed(0)}°C
                          </span>
                        </div>
                        <div className="ironbow-gradient h-2 w-44 rounded-[2px] sm:w-48" />
                        <div className="mt-1 flex justify-between text-[9px] text-[#cbd5e1]">
                          <span>25°C</span>
                          <span>62°C</span>
                          <span>95°C</span>
                          <span>130°C</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* CAD Viewport Bottom Control Footer: 6 Camera Preset Tabs + Live AGV Strip */}
                <div className="border-t border-[var(--border)] bg-[var(--surface)]">
                  <div
                    className="flex flex-wrap items-center gap-1 px-3 py-2"
                    role="group"
                    aria-label="Industrial 3D camera presets"
                  >
                    {CAMERA_PRESETS.map((cam) => {
                      const active = cameraPreset === cam.id;
                      return (
                        <button
                          key={cam.id}
                          type="button"
                          data-testid={`cam-preset-${cam.id}`}
                          aria-pressed={active}
                          onClick={() => handleCameraPreset(cam.id)}
                          className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                              : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)]'
                          }`}
                        >
                          <CameraIcon className="h-3 w-3" />
                          {lang === 'vi' ? cam.labelVi : cam.labelEn}
                        </button>
                      );
                    })}
                  </div>

                  {/* Live AGV Autonomous Fleet Status Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 font-mono-tech text-[10px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold uppercase text-[var(--emerald-bright)]">
                        {t.agvFleet}
                      </span>
                      {agvFleet.map((agv) => (
                        <span
                          key={agv.id}
                          className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[var(--ink-secondary)]"
                        >
                          <strong className="text-[var(--ink)]">{agv.id}</strong>{' '}
                          {agv.socPct}% · {agv.speedMps}m/s
                        </span>
                      ))}
                    </div>
                    <span className="hidden text-[9px] font-semibold uppercase text-[var(--muted)] sm:inline">
                      {PLANT_METADATA.cellId} · {thermalMode ? t.thermalActive : t.standardRender}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Dock: 6-Axis CNC Kinematics + Live Fault Controls */}
              <RobotKinematicsPanel
                lang={lang}
                mode={robotMode}
                onModeChange={handleRobotModeChange}
                angles={effectiveAngles}
                onJointChange={handleJointChange}
                onSelectIkPreset={handleSelectIkPreset}
                activeIkPreset={activeIkPreset}
                fk={fk}
                autoStage={liveAutoState?.stageId ?? autoSample.stageId}
                isWelding={effectiveWelding}
                activeFaults={activeFaults}
                onToggleFault={handleToggleFault}
                onClearFaults={handleClearFaults}
              />
            </div>
          </section>

          {/* SECTION 2-7: DEFERRED SCADA MODULES WITH CONTENT-VISIBILITY */}
          <div className="cv-auto">
          {/* SECTION 2: PROGRAMMABLE 6-AXIS CNC WAYPOINT / G-CODE PATH SEQUENCER */}
          <Suspense fallback={<ModuleChunkFallback label="G-CODE SEQUENCER" />}>
            <GCodeSequencerPanel
              lang={lang}
              waypoints={gcodeWaypoints}
              onChangeWaypoints={setGcodeWaypoints}
              validation={gcodeValidation}
              isPlaying={gcodePlaying}
              isActiveMode={robotMode === 'gcode'}
              playbackSample={gcodeSample}
              onPlay={handleGcodePlay}
              onPause={handleGcodePause}
              onStop={handleGcodeStop}
              onJumpToStep={handleGcodeJump}
            />
          </Suspense>

          {/* SECTION 3: PREDICTIVE MAINTENANCE AI, VIBRATION FFT, OEE & DOWNTIME ROI LAB */}
          <Suspense fallback={<ModuleChunkFallback label="PREDICTIVE AI & FFT LAB" />}>
            <PredictiveMaintenanceLab
              lang={lang}
              activeFaults={activeFaults}
              onToggleFault={handleToggleFault}
              onClearFaults={handleClearFaults}
              telemetry={telemetry}
              fft={fft}
              rul={rul}
              workOrders={workOrders}
            />
          </Suspense>

          {/* SECTION 4: VIETNAM EVN 3-TIER TARIFF & SOLAR MICROGRID OPTIMIZER */}
          <Suspense fallback={<ModuleChunkFallback label="EVN SOLAR MICROGRID" />}>
            <EnergyCarbonPanel
              lang={lang}
              input={energyInput}
              result={energyResult}
              onChange={(patch) => setEnergyInput((prev) => ({ ...prev, ...patch }))}
            />
          </Suspense>

          {/* SECTION 5: SIX SIGMA SPC QUALITY CONTROL (X-BAR & R + CP/CPK LAB) */}
          <Suspense fallback={<ModuleChunkFallback label="SIX SIGMA SPC QUALITY LAB" />}>
            <SpcQualityLab lang={lang} onSummaryChange={handleSpcSummaryChange} />
          </Suspense>

          {/* SECTION 6: PRODUCTION LINE CYCLE-TIME BOTTLENECK & TOC SIMULATOR (YAMAZUMI) */}
          <Suspense fallback={<ModuleChunkFallback label="LINE BALANCING TOC SIMULATOR" />}>
            <LineBalancingPanel lang={lang} onSummaryChange={handleLineSummaryChange} />
          </Suspense>

          {/* SECTION 7: WEIBULL ASSET SURVIVAL RUL & ISO 50001 BESS PEAK-SHAVING STUDIO */}
          <Suspense fallback={<ModuleChunkFallback label="WEIBULL RUL & ISO 50001 BESS STUDIO" />}>
            <ReliabilityEnergyLab lang={lang} onSummaryChange={handleReliabilitySummaryChange} />
          </Suspense>
          </div>

          {/* ISO 7200 / DIN 6771 Engineering Drawing Title Block Footer */}
          <footer className="border-t border-[var(--border-strong)] bg-[var(--surface)] px-4 py-5 sm:px-6">
            <div className="mx-auto max-w-[1360px] overflow-hidden rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)]">
              <div className="grid grid-cols-1 divide-y divide-[var(--border)] md:grid-cols-[1fr_auto] md:divide-x md:divide-y-0">
                <div className="flex items-center gap-3 p-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface)]">
                    <AeroForgeLogoIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-[var(--ink)]">
                      AEROFORGE 3D DIGITAL TWIN
                    </p>
                    <p className="font-mono-tech text-[10px] text-[var(--muted)]">
                      {t.footerTag} · {PLANT_METADATA.standard} · BAY-A // 1:100
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 bg-[var(--surface)] p-3.5">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    {t.exportCsv} (UTF-8 BOM)
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    {t.printA4}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLicenseModalOpen(true)}
                    className="rounded-[4px] border border-[var(--cobalt)] bg-[var(--cobalt)] px-3 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--on-cobalt)] hover:opacity-95 cursor-pointer"
                  >
                    {t.enterpriseBtn}
                  </button>
                </div>
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* VIP Pro CAD Keyboard Shortcut Legend Pill */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-label={lang === 'vi' ? 'Phím tắt SCADA CAD' : 'SCADA CAD Keyboard Shortcuts'}
          data-testid="studio-shortcut-legend"
          className="no-print fixed right-4 bottom-4 z-50 w-[min(320px,calc(100vw-2rem))] rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]/95 p-3.5 shadow-2xl backdrop-blur-md"
        >
          <div className="mb-2 flex items-center justify-between border-b border-[var(--border)] pb-1.5">
            <span className="font-mono-tech text-[10px] font-bold tracking-[0.14em] text-[var(--cobalt)] uppercase">
              {lang === 'vi' ? 'PHÍM TẮT WORKSTATION' : 'WORKSTATION SHORTCUTS'}
            </span>
            <button
              type="button"
              onClick={() => setShortcutsOpen(false)}
              className="rounded-[3px] px-1.5 py-0.5 font-mono-tech text-[10px] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              ESC
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono-tech text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--muted)]">{lang === 'vi' ? 'Module SCADA' : 'SCADA Tabs'}</dt>
              <dd className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                1-7
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--muted)]">{lang === 'vi' ? 'Chạy/Dừng' : 'Play/Pause'}</dt>
              <dd className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                Space
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--muted)]">{lang === 'vi' ? 'Đặt lại cam' : 'Reset Cam'}</dt>
              <dd className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                R
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--muted)]">{lang === 'vi' ? 'Ngôn ngữ' : 'Language'}</dt>
              <dd className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                L
              </dd>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-1.5">
              <dt className="text-[var(--muted)]">{lang === 'vi' ? 'Ẩn/Hiện phím tắt' : 'Toggle shortcuts'}</dt>
              <dd className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                ?
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Printable A4 Shift & Predictive AI Dossier */}
      <Suspense fallback={null}>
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
      </Suspense>

      {/* Enterprise Commissioning Modal with Live MBBank VietQR (Lazy-loaded on demand) */}
      {licenseModalOpen && (
        <Suspense fallback={null}>
          <EnterpriseLicenseModal
            open={licenseModalOpen}
            lang={lang}
            onClose={() => setLicenseModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
