import {
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  BookDocsIcon,
  CameraIcon,
  CodeTerminalIcon,
  CpuNodeIcon,
  DownloadIcon,
  FactoryBalanceIcon,
  KeyEnterpriseIcon,
  LayersGridIcon,
  MoonIcon,
  SolarBoltIcon,
  SpcChartIcon,
  SunIcon,
  ThermalIcon,
  WaveformIcon,
} from './components/Icons';
import { RobotKinematicsPanel } from './components/RobotKinematicsPanel';
import type { BayLightingMode } from './scene/factoryEnvironment';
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
import { resolveStudioShortcutAction } from './utils/studioMotion';

const FactoryTwinStage3D = lazy(() => import('./scene/FactoryTwinStage3D'));
const BelowFoldWorkbench = lazy(() => import('./components/BelowFoldWorkbench'));
const EnterpriseLicenseModal = lazy(() => import('./components/EnterpriseLicenseModal'));
const loadProjectDocsDrawer = () => import('./components/ProjectDocsDrawer');
const ProjectDocsDrawer = lazy(loadProjectDocsDrawer);
const loadExportDossier = () => import('./utils/exportDossier');

type ScadaModuleId =
  | 'factory-stage'
  | 'gcode-sequencer'
  | 'predictive-lab'
  | 'evn-energy'
  | 'spc-quality'
  | 'line-balancing'
  | 'reliability-energy';

function WorkbenchLoadingBand({ lang }: { lang: Lang }) {
  return (
    <div className="flex min-h-[420px] items-center justify-center border-t border-[var(--border)] bg-[var(--bg-subtle)] p-6 font-mono-tech text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
      {lang === 'vi'
        ? 'ĐANG NẠP PHÒNG THÍ NGHIỆM SCADA & AI BẢO TRÌ...'
        : 'LOADING SCADA ANALYTICS & PREDICTIVE AI WORKBENCH...'}
    </div>
  );
}

export function App() {
  const [lang, setLang] = useState<Lang>('en');
  // Wave 11 Default: Warm Graphite-Charcoal & KUKA Safety-Amber CAD Workbench
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [bayLightingMode, setBayLightingMode] = useState<BayLightingMode>('halogen');
  const [cutawayActive, setCutawayActive] = useState<boolean>(false);
  const [leftRailOpen, setLeftRailOpen] = useState<boolean>(true);
  const [activeModule, setActiveModule] = useState<ScadaModuleId>('factory-stage');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');

  // Deferred single-chunk below-the-fold mount (keeps T=0 <= 4 JS chunks!)
  const [workbenchMounted, setWorkbenchMounted] = useState<boolean>(false);
  const belowFoldSentinelRef = useRef<HTMLDivElement | null>(null);

  // 6-Axis Robot Control State (Zero continuous React setState timers while idle!)
  const [robotMode, setRobotMode] = useState<RobotControlMode>('auto');
  const [manualAngles, setManualAngles] = useState<JointAnglesDeg>(HOME_JOINT_ANGLES);
  const [activeIkPreset, setActiveIkPreset] = useState<IkPresetId | null>(null);
  const [manualWelding, setManualWelding] = useState<boolean>(false);

  // Programmable 6-Axis G-Code Sequencer State
  const [gcodeWaypoints, setGcodeWaypoints] = useState<GCodeWaypoint[]>(() =>
    DEFAULT_GCODE_WAYPOINTS.map((w) => ({ ...w, angles: { ...w.angles } })),
  );
  const [gcodePlaying, setGcodePlaying] = useState<boolean>(false);
  const [gcodeElapsedSec, setGcodeElapsedSec] = useState<number>(0);

  // Deterministic KPI reference counters (zero idle 20Hz setInterval churn!)
  const simSec = 5.0;
  const qaPassed = 412;
  const qaRejected = 4;

  // Live Fault Injectors
  const [activeFaults, setActiveFaults] = useState<ActiveFaults>(INITIAL_ACTIVE_FAULTS);

  // EVN 3-Tier Solar & BESS Optimizer State
  const [energyInput, setEnergyInput] = useState<EnergyOptimizerInput>({
    solarKwp: 450,
    bessKwh: 500,
    shiftUtilizationPct: 85,
    activeFaultPenaltyKw: 0,
  });

  const [licenseModalOpen, setLicenseModalOpen] = useState<boolean>(false);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [resetCameraSeq, setResetCameraSeq] = useState<number>(0);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);

  // Summary metrics updated by below-the-fold labs when mounted
  const [spcSummary, setSpcSummary] = useState({ cpk: 1.68, inControl: true, violationCount: 0 });
  const [lineSummary, setLineSummary] = useState({
    lbePct: 59.2,
    taktCompliant: false,
    bottleneckCode: 'ST-01',
  });
  const [reliabilitySummary, setReliabilitySummary] = useState({
    bessSavingsPct: 24.0,
    peakShavingKw: 225,
    optimalPmHours: 3395,
    pmOverdue: false,
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('tvt:pause-bg-webgl', {
        detail: { paused: licenseModalOpen || shortcutsOpen || docsOpen },
      }),
    );
  }, [licenseModalOpen, shortcutsOpen, docsOpen]);

  // Mount single `workbench-deep` chunk strictly after user scrolls below fold (0 KB fetched at y=0!)
  useEffect(() => {
    if (workbenchMounted) return;
    const el = belowFoldSentinelRef.current;
    if (!el || typeof window === 'undefined') return;

    const triggerMount = () => {
      if (window.scrollY < 48) return;
      startTransition(() => {
        setWorkbenchMounted(true);
      });
    };

    const onScroll = () => {
      if (window.scrollY >= 48) {
        triggerMount();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting && window.scrollY >= 48) {
            triggerMount();
            io?.disconnect();
          }
        },
        { rootMargin: '120px 0px', threshold: 0.01 },
      );
      io.observe(el);
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      io?.disconnect();
    };
  }, [workbenchMounted]);

  const deferredFaults = useDeferredValue(activeFaults);
  const deferredGcodeWaypoints = useDeferredValue(gcodeWaypoints);
  const deferredGcodeElapsedSec = useDeferredValue(gcodeElapsedSec);

  const gcodeValidation = useMemo(
    () => validateGCodeProgram(deferredGcodeWaypoints),
    [deferredGcodeWaypoints],
  );

  useEffect(() => {
    if (!gcodeValidation.safeToExecute && gcodePlaying) {
      setGcodePlaying(false);
    }
  }, [gcodeValidation.safeToExecute, gcodePlaying]);

  // Timer ONLY runs while user explicitly plays a G-Code program (zero idle polling!)
  useEffect(() => {
    if (!gcodePlaying || simPaused) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      startTransition(() => {
        setGcodeElapsedSec((prev) => prev + 0.16);
      });
    }, 160);
    return () => window.clearInterval(id);
  }, [gcodePlaying, simPaused]);

  const autoSample = useMemo(() => {
    const cyclePeriodSec = deferredFaults['grid-sag'] ? 14.5 : 9.5;
    return sampleAutoCycle(simSec / cyclePeriodSec);
  }, [simSec, deferredFaults]);

  const gcodeSample = useMemo(
    () => sampleGCodeProgram(deferredGcodeWaypoints, deferredGcodeElapsedSec, gcodeValidation),
    [deferredGcodeWaypoints, deferredGcodeElapsedSec, gcodeValidation],
  );

  const effectiveAngles =
    robotMode === 'auto'
      ? autoSample.angles
      : robotMode === 'gcode'
        ? gcodeSample.angles
        : manualAngles;

  const effectiveWelding =
    robotMode === 'auto'
      ? autoSample.isWelding
      : robotMode === 'gcode'
        ? gcodeSample.isWelding
        : manualWelding;

  const deferredAngles = useDeferredValue(effectiveAngles);
  const fk = useMemo(
    () =>
      computeForwardKinematics(
        deferredAngles,
        robotMode === 'auto' ? autoSample.payloadKg : 16,
      ),
    [deferredAngles, robotMode, autoSample.payloadKg],
  );

  const telemetry = useMemo(
    () => computeOeeTelemetry(deferredFaults, qaPassed, qaRejected),
    [deferredFaults],
  );

  const fft = useMemo(() => computeVibrationFft(deferredFaults, 1.5), [deferredFaults]);

  const rul = useMemo(
    () => computeWeibullRul(deferredFaults, fft.rmsVelocityMmS, telemetry.spindleTempC),
    [deferredFaults, fft.rmsVelocityMmS, telemetry.spindleTempC],
  );

  const workOrders = useMemo(
    () => generateWorkOrders(deferredFaults, telemetry, fft, rul),
    [deferredFaults, telemetry, fft, rul],
  );

  const agvFleet = useMemo(
    () => computeAgvFleetTelemetry(deferredFaults, simSec),
    [deferredFaults],
  );

  const faultEnergyPenaltyKw =
    (deferredFaults['grid-sag'] ? 42 : 0) +
    (deferredFaults['spindle-overheat'] ? 24 : 0) +
    (deferredFaults['bearing-crack'] ? 18 : 0);

  const deferredEnergyInput = useDeferredValue(energyInput);
  const energyResult = useMemo(
    () =>
      computeEnergyOptimization({
        ...deferredEnergyInput,
        activeFaultPenaltyKw: faultEnergyPenaltyKw,
      }),
    [deferredEnergyInput, faultEnergyPenaltyKw],
  );

  const handleSelectLighting = useCallback((nextMode: BayLightingMode) => {
    setBayLightingMode(nextMode);
    if (nextMode === 'daylight') {
      setTheme('light');
      setCutawayActive(false);
    } else if (nextMode === 'thermal') {
      setTheme('dark');
      setCutawayActive(true);
    } else {
      setTheme('dark');
      setCutawayActive(false);
    }
  }, []);

  const handleCameraPreset = useCallback((id: CameraPresetId) => {
    setCameraPreset(id);
    if (id === 'thermal-cam') {
      setBayLightingMode('thermal');
      setTheme('dark');
      setCutawayActive(true);
    }
  }, []);

  const handleNavigateModule = useCallback((id: ScadaModuleId) => {
    startTransition(() => {
      setActiveModule(id);
      if (id !== 'factory-stage') {
        setWorkbenchMounted(true);
      }
    });
    if (id !== 'factory-stage') {
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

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
      if (docsOpen) return;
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
        setBayLightingMode('halogen');
        setTheme('dark');
        setCutawayActive(false);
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
  }, [handleNavigateModule, shortcutsOpen, docsOpen]);

  const handleToggleFault = useCallback((faultId: FaultId) => {
    startTransition(() => {
      setActiveFaults((prev) => ({ ...prev, [faultId]: !prev[faultId] }));
    });
  }, []);

  const handleSetFault = useCallback((faultId: FaultId, active: boolean) => {
    startTransition(() => {
      setActiveFaults((prev) => ({ ...prev, [faultId]: active }));
    });
  }, []);

  const handleClearFaults = useCallback(() => {
    startTransition(() => {
      setActiveFaults({ ...INITIAL_ACTIVE_FAULTS });
    });
  }, []);

  const handleToggleThermal = useCallback(() => {
    setBayLightingMode((prev) => {
      const next = prev === 'thermal' ? 'halogen' : 'thermal';
      setCutawayActive(next === 'thermal');
      if (next === 'thermal') setTheme('dark');
      return next;
    });
  }, []);

  const handleToggleCutaway = useCallback(() => {
    setCutawayActive((prev) => !prev);
  }, []);

  const handleJointChange = useCallback((key: keyof JointAnglesDeg, value: number) => {
    startTransition(() => {
      setActiveIkPreset(null);
      setManualWelding(false);
    });
    setManualAngles((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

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

  const handleGcodePause = useCallback(() => setGcodePlaying(false), []);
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

  const handleExportCsv = async () => {
    const { buildTelemetryCsv, triggerTextDownload } = await loadExportDossier();
    const csv = buildTelemetryCsv(buildExportPayload());
    triggerTextDownload(csv, 'aeroforge-shift-telemetry.csv', 'text/csv;charset=utf-8');
  };

  const handleExportJson = async () => {
    const { buildDigitalTwinSnapshotJson, triggerTextDownload } = await loadExportDossier();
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
    metric: string;
    alert?: boolean;
    icon: 'floor' | 'gcode' | 'fft' | 'energy' | 'spc' | 'balance' | 'bess-rul';
  }> = [
    {
      id: 'factory-stage',
      code: '01',
      label: t.nav3d,
      metric: `${telemetry.oeePct.toFixed(0)}%`,
      alert: telemetry.oeePct < 65,
      icon: 'floor',
    },
    {
      id: 'gcode-sequencer',
      code: '02',
      label: t.navGcode,
      metric: gcodeValidation.safeToExecute ? `${gcodeValidation.totalCycleTimeSec.toFixed(0)}s` : 'LOCK',
      alert: !gcodeValidation.safeToExecute,
      icon: 'gcode',
    },
    {
      id: 'predictive-lab',
      code: '03',
      label: t.navPredictive,
      metric: `Z-${fft.isoZone}`,
      alert: fft.isoZone === 'D' || fft.isoZone === 'C',
      icon: 'fft',
    },
    {
      id: 'evn-energy',
      code: '04',
      label: t.navEnergy,
      metric: `-${energyResult.savingsPct.toFixed(0)}%`,
      icon: 'energy',
    },
    {
      id: 'spc-quality',
      code: '05',
      label: t.navSpc,
      metric: `${spcSummary.cpk.toFixed(2)}`,
      alert: !spcSummary.inControl || spcSummary.cpk < 1.33,
      icon: 'spc',
    },
    {
      id: 'line-balancing',
      code: '06',
      label: t.navLineBalance,
      metric: `${lineSummary.lbePct.toFixed(0)}%`,
      alert: !lineSummary.taktCompliant,
      icon: 'balance',
    },
    {
      id: 'reliability-energy',
      code: '07',
      label: t.navReliabilityEnergy,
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
      readout: robotMode.toUpperCase(),
      status: !gcodeValidation.safeToExecute
        ? 'critical'
        : activeFaults['grid-sag']
          ? 'warning'
          : 'nominal',
      onSelect: () => handleCameraPreset('robot-cell'),
    },
    {
      code: 'CNC-SPINDLE-02',
      readout: `${telemetry.spindleTempC.toFixed(1)}°C`,
      status:
        activeFaults['spindle-overheat'] || activeFaults['bearing-crack']
          ? 'critical'
          : 'nominal',
      onSelect: () => handleCameraPreset('thermal-cam'),
    },
    {
      code: 'CONV-OPT-QA',
      readout: activeFaults['conveyor-jam'] ? 'HALT' : `${telemetry.conveyorSpeedMps.toFixed(1)}m/s`,
      status: activeFaults['conveyor-jam'] ? 'critical' : 'nominal',
      onSelect: () => handleCameraPreset('optical-qa'),
    },
    {
      code: 'AGV-01 / 02',
      readout: `${agvFleet[0]?.socPct ?? 88}%`,
      status: activeFaults['conveyor-jam'] || activeFaults['grid-sag'] ? 'warning' : 'nominal',
      onSelect: () => handleCameraPreset('agv-corridor'),
    },
    {
      code: 'SUB-22KV-MAIN',
      readout: `${telemetry.gridVoltageV}V`,
      status: activeFaults['grid-sag'] ? 'critical' : 'nominal',
      onSelect: () => handleNavigateModule('evn-energy'),
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* SINGLE COMPACT <= 50px INDUSTRIAL MASTHEAD WITH FOLDED LIVE KPI PILLS */}
      <header className="no-print sticky top-0 z-40 flex h-[50px] items-center justify-between gap-2 border-b border-[var(--border)] border-t-2 border-t-[var(--cobalt)] bg-[var(--surface)] px-2.5 sm:px-3.5">
        {/* Left: Rail Toggle + Brand */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            data-testid="toggle-left-rail-btn"
            onClick={() => setLeftRailOpen((prev) => !prev)}
            aria-label={leftRailOpen ? 'Collapse left sidebar' : 'Expand left sidebar'}
            aria-expanded={leftRailOpen}
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] font-mono-tech text-xs font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] lg:inline-flex cursor-pointer"
          >
            {leftRailOpen ? '<' : '>'}
          </button>

          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface-elevated)]">
            <AeroForgeLogoIcon className="h-5 w-5" />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-display text-sm font-bold tracking-tight text-[var(--ink)] whitespace-nowrap">
              AEROFORGE 3D
            </span>
            <span className="hidden rounded-[2px] border border-[var(--cobalt-border)] bg-[var(--cobalt-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[var(--cobalt-bright)] sm:inline-flex">
              v7.0
            </span>
            <span className="hidden items-center gap-1 rounded-[3px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold uppercase text-[var(--emerald-bright)] xl:inline-flex whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--emerald-bright)]" />
              {t.liveScada}
            </span>
          </div>
        </div>

        {/* Center: Folded 4-KPI Inline Telemetry Strip (Frees +110px for Hero 3D Viewport!) */}
        <div className="hidden items-center divide-x divide-[var(--border)] rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] font-mono-tech text-[10px] lg:flex">
          <div className="px-2.5 py-1 whitespace-nowrap">
            <span className="text-[var(--muted)]">{t.hudOee} </span>
            <strong
              className={
                telemetry.oeePct >= 82
                  ? 'text-[var(--emerald-bright)]'
                  : telemetry.oeePct >= 62
                    ? 'text-[var(--amber-bright)]'
                    : 'text-[var(--crimson-bright)]'
              }
            >
              {telemetry.oeePct.toFixed(1)}%
            </strong>
          </div>
          <div className="px-2.5 py-1 whitespace-nowrap">
            <span className="text-[var(--muted)]">{t.hudSpindle} </span>
            <strong
              data-testid="hud-spindle-temp"
              className={
                telemetry.spindleTempC > 85
                  ? 'text-[var(--crimson-bright)]'
                  : 'text-[var(--cobalt-bright)]'
              }
            >
              {telemetry.spindleTempC.toFixed(1)}°C
            </strong>
          </div>
          <div className="px-2.5 py-1 whitespace-nowrap">
            <span className="text-[var(--muted)]">{t.hudVib} </span>
            <strong
              className={
                fft.isoZone === 'D'
                  ? 'text-[var(--crimson-bright)]'
                  : fft.isoZone === 'C'
                    ? 'text-[var(--amber-bright)]'
                    : 'text-[var(--emerald-bright)]'
              }
            >
              {fft.rmsVelocityMmS.toFixed(2)} (Z-{fft.isoZone})
            </strong>
          </div>
          <div className="hidden px-2.5 py-1 xl:block whitespace-nowrap">
            <span className="text-[var(--muted)]">{t.hudQa} </span>
            <strong className="text-[var(--emerald-bright)]">{telemetry.passedParts}</strong>
            <span className="text-[var(--muted)]">/</span>
            <strong className="text-[var(--crimson-bright)]">{telemetry.rejectedParts}</strong>
          </div>
        </div>

        {/* Right: Utility Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="export-csv-btn"
            onClick={handleExportCsv}
            className="hidden items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] md:inline-flex cursor-pointer"
          >
            <DownloadIcon className="h-3 w-3" />
            {t.exportCsv}
          </button>

          <button
            type="button"
            data-testid="lang-toggle-btn"
            onClick={() => setLang((prev) => (prev === 'en' ? 'vi' : 'en'))}
            className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink)] hover:border-[var(--cobalt)] cursor-pointer"
            aria-label="Toggle language EN / VI"
          >
            {lang === 'en' ? 'EN / VI' : 'VI / EN'}
          </button>

          <button
            type="button"
            data-testid="theme-toggle-btn"
            onClick={() =>
              handleSelectLighting(bayLightingMode === 'daylight' ? 'halogen' : 'daylight')
            }
            className="hidden items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] sm:inline-flex cursor-pointer"
            aria-label="Toggle Bay Lighting Theme"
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

          <button
            type="button"
            data-testid="project-docs-launcher"
            onMouseEnter={() => {
              void loadProjectDocsDrawer();
            }}
            onFocus={() => {
              void loadProjectDocsDrawer();
            }}
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }),
              );
              setDocsOpen(true);
            }}
            aria-label={lang === 'vi' ? 'Mở Tài Liệu Dự Án & Kiến Trúc' : 'Open Project Docs & Architecture'}
            className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--cyan)]/60 bg-[var(--cyan-soft)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--cyan-bright)] transition-colors hover:border-[var(--cyan)] hover:bg-[var(--cyan)] hover:text-[#061320] cursor-pointer whitespace-nowrap"
          >
            <BookDocsIcon className="h-3 w-3 shrink-0" />
            <span className="sm:hidden">{lang === 'vi' ? 'Tài Liệu' : 'Docs'}</span>
            <span className="hidden sm:inline">{lang === 'vi' ? 'Tài Liệu Dự Án' : 'Docs & Tech'}</span>
          </button>

          <button
            type="button"
            data-testid="open-license-modal-btn"
            onClick={() => setLicenseModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--cobalt)] bg-[var(--cobalt)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--on-cobalt)] hover:opacity-95 sm:px-2.5 cursor-pointer whitespace-nowrap"
          >
            <KeyEnterpriseIcon className="h-3 w-3" />
            <span>{t.enterpriseBtn}</span>
          </button>
        </div>
      </header>

      {/* HERO WORKSPACE: 3-PANE PERSISTENT 3D SMART-FAB BAY (100% ABOVE-THE-FOLD AT 1440x900) */}
      <section
        id="factory-stage"
        className="no-print flex flex-col border-b border-[var(--border)] bg-[var(--bg)] lg:h-[calc(100vh-50px)] lg:flex-row"
      >
        {/* LEFT COLLAPSIBLE SCADA RAIL (224px expanded / 0px collapsed — ZERO ELLIPSIS EN/VI!) */}
        <aside
          data-testid="left-scada-rail"
          className={`hidden shrink-0 flex-col justify-between bg-[var(--surface)] transition-[width] duration-200 lg:flex ${
            leftRailOpen
              ? 'w-[224px] overflow-y-auto border-r border-[var(--border)]'
              : 'w-0 overflow-hidden border-r-0'
          }`}
        >
          <div className="min-w-[224px]">
            {/* Bay Lighting & Inspection Mode Switcher */}
            <div className="border-b border-[var(--border)] p-2.5">
              <span className="mb-1.5 block font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--muted)]">
                {t.bayLighting}
              </span>
              <div className="space-y-1" role="group" aria-label="Bay lighting modes">
                {(
                  [
                    { id: 'halogen', label: t.lightHalogen, tag: '3800K' },
                    { id: 'daylight', label: t.lightDaylight, tag: 'D65' },
                    { id: 'thermal', label: t.lightThermal, tag: 'IR+CUT' },
                  ] as const
                ).map((opt) => {
                  const active = bayLightingMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`lighting-mode-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectLighting(opt.id)}
                      className={`flex w-full items-center justify-between rounded-[4px] border px-2 py-1.5 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                          : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`text-[8.5px] font-bold ${
                          active ? 'text-[var(--on-cobalt)] opacity-85' : 'text-[var(--muted)]'
                        }`}
                      >
                        {opt.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SCADA Workstation Modules */}
            <div className="border-b border-[var(--border)] p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--muted)]">
                  {t.scadaModules}
                </span>
                <span className="font-mono-tech text-[9px] font-bold text-[var(--cobalt-bright)]">
                  7 LIVE
                </span>
              </div>
              <nav className="space-y-1" aria-label="SCADA Workstation Modules">
                {scadaTabs.map((tab) => {
                  const active = activeModule === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`scada-nav-${tab.id}`}
                      onClick={() => handleNavigateModule(tab.id)}
                      className={`flex w-full items-center justify-between gap-1.5 rounded-[4px] border border-l-[3px] px-2 py-1.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--cobalt-border)] border-l-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--ink)]'
                          : 'border-transparent border-l-transparent text-[var(--ink-secondary)] hover:border-[var(--border)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        {tab.icon === 'floor' && <LayersGridIcon className="h-3 w-3 shrink-0 text-[var(--cobalt)]" />}
                        {tab.icon === 'gcode' && <CodeTerminalIcon className="h-3 w-3 shrink-0 text-[var(--muted)]" />}
                        {tab.icon === 'fft' && <WaveformIcon className="h-3 w-3 shrink-0 text-[var(--muted)]" />}
                        {tab.icon === 'energy' && <SolarBoltIcon className="h-3 w-3 shrink-0 text-[var(--muted)]" />}
                        {tab.icon === 'spc' && <SpcChartIcon className="h-3 w-3 shrink-0 text-[var(--muted)]" />}
                        {tab.icon === 'balance' && <FactoryBalanceIcon className="h-3 w-3 shrink-0 text-[var(--muted)]" />}
                        {tab.icon === 'bess-rul' && <BatteryReliabilityIcon className="h-3 w-3 shrink-0 text-[var(--muted)]" />}
                        <span className="font-display text-[10.5px] font-bold">
                          {tab.code} {tab.label}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 rounded-[2px] border px-1 py-0.5 font-mono-tech text-[8.5px] font-bold ${
                          tab.alert
                            ? 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
                            : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink)]'
                        }`}
                      >
                        {tab.metric}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Live Plant Asset Tree */}
            <div className="p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5">
                <CpuNodeIcon className="h-3.5 w-3.5 text-[var(--cobalt)]" />
                <span className="font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--muted)]">
                  {t.assetTree}
                </span>
              </div>
              <ul className="space-y-1 font-mono-tech">
                {plantAssetNodes.map((node) => (
                  <li key={node.code}>
                    <button
                      type="button"
                      onClick={node.onSelect}
                      className="flex w-full items-center justify-between gap-1 rounded-[3px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 text-[9.5px] transition-colors hover:border-[var(--cobalt)] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            node.status === 'critical'
                              ? 'bg-[var(--crimson)]'
                              : node.status === 'warning'
                                ? 'bg-[var(--amber)]'
                                : 'bg-[var(--emerald)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[var(--ink-secondary)]">{node.code}</span>
                      </span>
                      <span className="shrink-0 font-bold text-[var(--ink)]">{node.readout}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        {/* CENTER PERSISTENT HERO 3D VIEWPORT (~64.2% WIDTH x 806px HEIGHT AT 1440x900!) */}
        <div className="flex min-w-0 flex-1 flex-col bg-[var(--cad-viewport-bg)]">
          {/* Mobile Bay Lighting Strip (< lg) */}
          <div className="flex items-center justify-between gap-1 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1.5 lg:hidden">
            {(
              [
                { id: 'halogen', label: t.lightHalogen },
                { id: 'daylight', label: t.lightDaylight },
                { id: 'thermal', label: t.lightThermal },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectLighting(opt.id)}
                className={`flex-1 rounded-[3px] border px-1.5 py-1 font-mono-tech text-[9.5px] font-bold cursor-pointer ${
                  bayLightingMode === opt.id
                    ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                    : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Persistent 3D WebGL2 Canvas Stage */}
          <div className="relative h-[430px] w-full shrink-0 lg:h-auto lg:min-h-0 lg:flex-1">
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#131519] font-mono-tech text-xs font-bold uppercase tracking-wider text-[#939cad]">
                  INITIALIZING AEROSPACE 3D FAB BAY ...
                </div>
              }
            >
              <FactoryTwinStage3D
                cameraPreset={cameraPreset}
                bayLightingMode={bayLightingMode}
                cutawayActive={cutawayActive}
                lang={lang}
                robotMode={robotMode}
                jointAngles={effectiveAngles}
                isWelding={effectiveWelding}
                activeFaults={activeFaults}
                telemetry={telemetry}
                simPaused={simPaused}
                resetSignal={resetCameraSeq}
                onSetFault={handleSetFault}
                onClearFaults={handleClearFaults}
                onToggleThermal={handleToggleThermal}
                onToggleCutaway={handleToggleCutaway}
                onSelectCameraPreset={handleCameraPreset}
              />
            </Suspense>
          </div>

          {/* Compact 44px Camera Preset & Active Bay Readout Dock */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 lg:h-[44px] lg:flex-nowrap">
            <div
              className="flex flex-wrap items-center gap-1"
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
                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono-tech text-[9.5px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                        : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {cam.id === 'thermal-cam' ? (
                      <ThermalIcon className="h-3 w-3" />
                    ) : (
                      <CameraIcon className="h-3 w-3" />
                    )}
                    <span>{lang === 'vi' ? cam.labelVi : cam.labelEn}</span>
                  </button>
                );
              })}
            </div>

            <div
              data-testid="viewport-mode-readout"
              className="hidden items-center gap-1.5 font-mono-tech text-[9px] font-bold uppercase text-[var(--muted)] xl:flex whitespace-nowrap"
            >
              <span className="text-[var(--ink)]">
                {lang === 'vi' ? activeCameraMeta.labelVi : activeCameraMeta.labelEn}
              </span>
              <span>·</span>
              <span className="text-[var(--cobalt-bright)]">
                {bayLightingMode.toUpperCase()}
                {cutawayActive ? ' + CUTAWAY' : ''}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT COMPACT KINEMATICS & FAULT INJECTION DOCK (292px Desktop) */}
        <div className="w-full shrink-0 border-t border-[var(--border)] bg-[var(--surface)] lg:w-[292px] lg:overflow-y-auto lg:border-l lg:border-t-0">
          <RobotKinematicsPanel
            lang={lang}
            mode={robotMode}
            onModeChange={handleRobotModeChange}
            angles={effectiveAngles}
            onJointChange={handleJointChange}
            onSelectIkPreset={handleSelectIkPreset}
            activeIkPreset={activeIkPreset}
            fk={fk}
            autoStage={autoSample.stageId}
            isWelding={effectiveWelding}
            activeFaults={activeFaults}
            onToggleFault={handleToggleFault}
            onClearFaults={handleClearFaults}
          />
        </div>
      </section>

      {/* SINGLE LAZY BELOW-THE-FOLD SCADA ANALYTICS WORKBENCH (`workbench-deep` CHUNK!) */}
      <div ref={belowFoldSentinelRef} className="min-h-[48px] bg-[var(--bg)]">
        {workbenchMounted ? (
          <Suspense fallback={<WorkbenchLoadingBand lang={lang} />}>
            <BelowFoldWorkbench
              lang={lang}
              robotMode={robotMode}
              effectiveAngles={effectiveAngles}
              fk={fk}
              gcodeWaypoints={gcodeWaypoints}
              onChangeWaypoints={(next) =>
                startTransition(() => {
                  setGcodeWaypoints(next);
                })
              }
              gcodeValidation={gcodeValidation}
              gcodePlaying={gcodePlaying}
              gcodeSample={gcodeSample}
              onGcodePlay={handleGcodePlay}
              onGcodePause={handleGcodePause}
              onGcodeStop={handleGcodeStop}
              onGcodeJump={handleGcodeJump}
              activeFaults={activeFaults}
              onToggleFault={handleToggleFault}
              onClearFaults={handleClearFaults}
              telemetry={telemetry}
              fft={fft}
              rul={rul}
              workOrders={workOrders}
              energyInput={energyInput}
              energyResult={energyResult}
              onEnergyChange={(patch) =>
                startTransition(() => {
                  setEnergyInput((prev) => ({ ...prev, ...patch }));
                })
              }
              onSpcSummaryChange={(next) =>
                startTransition(() => {
                  setSpcSummary(next);
                })
              }
              onLineSummaryChange={(next) =>
                startTransition(() => {
                  setLineSummary(next);
                })
              }
              onReliabilitySummaryChange={(next) =>
                startTransition(() => {
                  setReliabilitySummary(next);
                })
              }
            />
          </Suspense>
        ) : (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-4">
            <div>
              <p className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--cobalt-bright)]">
                SCADA ENGINEERING LABORATORIES (02 - 07)
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {lang === 'vi'
                  ? 'G-Code ISO 6983 · Phổ Rung FFT ISO 10816-3 · Six Sigma SPC · Cân Bằng Chuyền TOC · Weibull RUL & EVN BESS'
                  : 'ISO 6983 G-Code · ISO 10816-3 FFT & Weibull RUL · Six Sigma SPC · Yamazumi TOC · EVN 3-Tier Solar & BESS'}
              </p>
            </div>
            <button
              type="button"
              data-testid="open-deep-workbench-btn"
              onClick={() => setWorkbenchMounted(true)}
              className="rounded-[4px] border border-[var(--cobalt)] bg-[var(--cobalt)] px-3 py-1.5 font-mono-tech text-[10px] font-bold uppercase text-[var(--on-cobalt)] hover:opacity-95 cursor-pointer"
            >
              {lang === 'vi' ? 'Mở Toàn Bộ 6 Phòng Lab SCADA' : 'Launch All 6 SCADA Labs'}
            </button>
          </div>
        )}
      </div>

      {/* COMPACT ISO 7200 ENGINEERING FOOTER */}
      <footer className="no-print border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono-tech text-[10px] text-[var(--muted)]">
            <strong className="text-[var(--ink)]">AEROFORGE 3D DIGITAL TWIN</strong> · {t.footerTag} · {PLANT_METADATA.standard}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t.exportCsv}
            </button>
            <button
              type="button"
              data-testid="export-json-btn"
              onClick={handleExportJson}
              className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t.exportJson}
            </button>
            <button
              type="button"
              data-testid="print-a4-btn"
              onClick={() => {
                setWorkbenchMounted(true);
                window.setTimeout(() => window.print(), 120);
              }}
              className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t.printA4}
            </button>
          </div>
        </div>
      </footer>

      {/* On-Demand Enterprise Commissioning Modal */}
      {licenseModalOpen && (
        <Suspense fallback={null}>
          <EnterpriseLicenseModal
            open={licenseModalOpen}
            lang={lang}
            onClose={() => setLicenseModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Interactive Engineering Dossier & 4-File Markdown Docs Reader */}
      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            open={docsOpen}
            lang={lang}
            onClose={() => setDocsOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
