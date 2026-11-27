import { useCallback, useEffect, useMemo, useState } from 'react';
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
  computeForwardKinematics,
  HOME_JOINT_ANGLES,
  sampleAutoCycle,
  solveInverseKinematics,
} from './engines/kinematics';
import { FactoryTwinStage3D } from './scene/FactoryTwinStage3D';
import { EnergyCarbonPanel } from './components/EnergyCarbonPanel';
import { EnterpriseLicenseModal } from './components/EnterpriseLicenseModal';
import {
  AeroForgeLogoIcon,
  CameraIcon,
  DownloadIcon,
  KeyEnterpriseIcon,
  MoonIcon,
  PrinterIcon,
  SunIcon,
  ThermalIcon,
} from './components/Icons';
import { PredictiveMaintenanceLab } from './components/PredictiveMaintenanceLab';
import { RobotKinematicsPanel } from './components/RobotKinematicsPanel';
import { ShiftPrintDossier } from './components/ShiftPrintDossier';
import type {
  ActiveFaults,
  CameraPresetId,
  EnergyOptimizerInput,
  FaultId,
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

export function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [thermalMode, setThermalMode] = useState<boolean>(false);

  // 6-Axis Robot Control State
  const [robotMode, setRobotMode] = useState<RobotControlMode>('auto');
  const [manualAngles, setManualAngles] = useState<JointAnglesDeg>(HOME_JOINT_ANGLES);
  const [activeIkPreset, setActiveIkPreset] = useState<IkPresetId | null>(null);
  const [manualWelding, setManualWelding] = useState<boolean>(false);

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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Smooth deterministic simulation clock (20 Hz UI telemetry update for Auto Cycle & AGVs)
  useEffect(() => {
    const id = window.setInterval(() => {
      setSimSec((prev) => prev + 0.05);
    }, 50);
    return () => window.clearInterval(id);
  }, []);

  const autoSample = useMemo(() => {
    const cyclePeriodSec = activeFaults['grid-sag'] ? 14.5 : 9.5;
    return sampleAutoCycle(simSec / cyclePeriodSec);
  }, [simSec, activeFaults]);

  const effectiveAngles = robotMode === 'auto' ? autoSample.angles : manualAngles;
  const effectiveWelding = robotMode === 'auto' ? autoSample.isWelding : manualWelding;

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
    setRobotMode('manual');
    setActiveIkPreset(presetId);
    setManualAngles(solved.angles);
    setManualWelding(spec.isWelding);
  }, []);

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

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Top Industrial Command Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md no-print">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          {/* Brand Identity */}
          <div className="flex items-center gap-2.5">
            <AeroForgeLogoIcon className="h-8 w-8 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold tracking-tight text-[var(--ink)] sm:text-base">
                  AEROFORGE 3D
                </span>
                <span className="hidden items-center gap-1 rounded border border-[var(--emerald)]/50 bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[var(--emerald-bright)] sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--emerald-bright)]" />
                  {t.liveScada}
                </span>
              </div>
              <p className="font-mono-tech text-[9px] uppercase tracking-wider text-[var(--muted)]">
                {PLANT_METADATA.plantId} · {t.brandSub}
              </p>
            </div>
          </div>

          {/* Anchor Navigation (Desktop) */}
          <nav className="hidden items-center gap-5 font-mono-tech text-xs text-[var(--ink-secondary)] xl:flex">
            <a href="#factory-stage" className="hover:text-[var(--cyan-bright)] transition-colors">
              {t.nav3d}
            </a>
            <a href="#predictive-lab" className="hover:text-[var(--cyan-bright)] transition-colors">
              {t.navPredictive}
            </a>
            <a href="#evn-energy" className="hover:text-[var(--cyan-bright)] transition-colors">
              {t.navEnergy}
            </a>
          </nav>

          {/* Utility & Action Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Export CSV / JSON / Print A4 */}
            <button
              type="button"
              data-testid="export-csv-btn"
              onClick={handleExportCsv}
              className="hidden items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono-tech text-[10px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)] md:inline-flex cursor-pointer"
            >
              <DownloadIcon className="h-3 w-3" />
              {t.exportCsv}
            </button>
            <button
              type="button"
              data-testid="export-json-btn"
              onClick={handleExportJson}
              className="hidden items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono-tech text-[10px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)] lg:inline-flex cursor-pointer"
            >
              <DownloadIcon className="h-3 w-3" />
              {t.exportJson}
            </button>
            <button
              type="button"
              data-testid="print-a4-btn"
              onClick={() => window.print()}
              className="hidden items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono-tech text-[10px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)] sm:inline-flex cursor-pointer"
            >
              <PrinterIcon className="h-3 w-3" />
              {t.printA4}
            </button>

            {/* EN / VI Bilingual Switch */}
            <button
              type="button"
              data-testid="lang-toggle-btn"
              onClick={() => setLang((prev) => (prev === 'en' ? 'vi' : 'en'))}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink)] hover:border-[var(--cyan)] cursor-pointer"
              aria-label="Toggle language EN / VI"
            >
              {lang === 'en' ? 'EN / VI' : 'VI / EN'}
            </button>

            {/* Dark Obsidian / CAD Daylight Toggle */}
            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--ink-secondary)] hover:border-[var(--cyan)] hover:text-[var(--ink)] cursor-pointer"
              aria-label="Toggle dark and light theme"
            >
              {theme === 'dark' ? <SunIcon className="h-3.5 w-3.5" /> : <MoonIcon className="h-3.5 w-3.5" />}
            </button>

            {/* Enterprise License MBBank VietQR Modal CTA */}
            <button
              type="button"
              data-testid="open-license-modal-btn"
              onClick={() => setLicenseModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--amber)] px-2.5 py-1.5 font-mono-tech text-[10px] font-bold text-[#190e00] shadow-sm transition-opacity hover:opacity-95 sm:px-3 sm:text-[11px] cursor-pointer"
            >
              <KeyEnterpriseIcon className="h-3.5 w-3.5" />
              <span className="truncate">{t.enterpriseBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN COMMAND WORKSPACE */}
      <main className="no-print">
        {/* SECTION 1: HERO 3D SMART FACTORY FLOOR + 6-AXIS KINEMATICS DOCK */}
        <section
          id="factory-stage"
          className="cad-grid border-b border-[var(--border)] py-4 sm:py-5"
        >
          <div className="mx-auto grid max-w-[1440px] gap-4 px-4 sm:px-6 lg:grid-cols-[1fr_360px]">
            {/* Interactive 3D WebGL Smart Factory Viewport */}
            <div className="relative flex min-h-[470px] flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--stage-bg-bottom)] shadow-lg lg:min-h-[690px]">
              {/* Top Floating HUD Strip: Live Telemetry + Thermal Mode Toggle */}
              <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2">
                {/* Live SCADA Plant Telemetry Pills */}
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                  <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]/90 px-2.5 py-1.5 backdrop-blur-md font-mono-tech">
                    <span className="block text-[9px] uppercase text-[var(--muted)]">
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

                  <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]/90 px-2.5 py-1.5 backdrop-blur-md font-mono-tech">
                    <span className="block text-[9px] uppercase text-[var(--muted)]">
                      {t.hudSpindle}
                    </span>
                    <span
                      data-testid="hud-spindle-temp"
                      className={`text-xs font-bold ${
                        telemetry.spindleTempC > 85
                          ? 'text-[var(--crimson-bright)]'
                          : 'text-[var(--cyan-bright)]'
                      }`}
                    >
                      {telemetry.spindleTempC.toFixed(1)}°C
                    </span>
                  </div>

                  <div className="hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]/90 px-2.5 py-1.5 backdrop-blur-md font-mono-tech sm:block">
                    <span className="block text-[9px] uppercase text-[var(--muted)]">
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

                  <div className="hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]/90 px-2.5 py-1.5 backdrop-blur-md font-mono-tech md:block">
                    <span className="block text-[9px] uppercase text-[var(--muted)]">
                      {t.hudQa}
                    </span>
                    <span className="text-xs font-bold text-[var(--ink)]">
                      <span className="text-[var(--emerald-bright)]">{telemetry.passedParts}</span>
                      {' / '}
                      <span className="text-[var(--crimson-bright)]">{telemetry.rejectedParts}</span>
                    </span>
                  </div>
                </div>

                {/* Thermal Infrared Mode Toggle Pill */}
                <button
                  type="button"
                  data-testid="thermal-mode-toggle"
                  aria-pressed={thermalMode}
                  onClick={() => setThermalMode((prev) => !prev)}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono-tech text-[11px] font-bold backdrop-blur-md transition-all cursor-pointer ${
                    thermalMode
                      ? 'border-[var(--amber)] bg-[var(--amber)] text-[#1a0c00] shadow-md'
                      : 'border-[var(--border-strong)] bg-[var(--surface)]/90 text-[var(--ink)] hover:border-[var(--amber)]'
                  }`}
                >
                  <ThermalIcon className="h-3.5 w-3.5" />
                  {thermalMode ? t.thermalActive : t.thermalMode}
                </button>
              </div>

              {/* Three.js WebGL 3D Canvas */}
              <div className="h-full min-h-[470px] w-full flex-1 lg:min-h-[690px]">
                <FactoryTwinStage3D
                  cameraPreset={cameraPreset}
                  thermalMode={thermalMode}
                  theme={theme}
                  jointAngles={effectiveAngles}
                  isWelding={effectiveWelding}
                  activeFaults={activeFaults}
                  telemetry={telemetry}
                  onQaInspect={handleQaInspect}
                />
              </div>

              {/* Bottom Floating Bar: 6 Industrial Camera Presets + Ironbow Thermal Legend / AGV Status */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col gap-2">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  {/* Thermal Legend OR Live AGV Fleet Status */}
                  {thermalMode ? (
                    <div
                      data-testid="thermal-legend-bar"
                      className="pointer-events-auto rounded-lg border border-[var(--amber)]/60 bg-[var(--surface)]/90 px-3 py-2 backdrop-blur-md font-mono-tech"
                    >
                      <div className="mb-1 flex items-center justify-between gap-4 text-[9px] font-bold uppercase text-[var(--amber-bright)]">
                        <span>FLIR IRONBOW CALIBRATION</span>
                        <span>MAX {Math.max(telemetry.spindleTempC, effectiveWelding ? 128 : 66).toFixed(0)}°C</span>
                      </div>
                      <div className="ironbow-gradient h-2 w-48 rounded-full" />
                      <div className="mt-1 flex justify-between text-[9px] text-[var(--ink-secondary)]">
                        <span>25°C</span>
                        <span>62°C</span>
                        <span>95°C</span>
                        <span>130°C</span>
                      </div>
                    </div>
                  ) : (
                    <div className="pointer-events-auto hidden items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]/90 px-3 py-1.5 backdrop-blur-md font-mono-tech text-[10px] sm:flex">
                      <span className="font-bold uppercase text-[var(--emerald-bright)]">
                        {t.agvFleet}
                      </span>
                      {agvFleet.map((agv) => (
                        <span
                          key={agv.id}
                          className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--ink-secondary)]"
                        >
                          <strong className="text-[var(--ink)]">{agv.id}</strong>{' '}
                          {agv.socPct}% · {agv.speedMps}m/s
                        </span>
                      ))}
                    </div>
                  )}

                  <span className="hidden rounded border border-[var(--border)] bg-[var(--surface)]/80 px-2 py-1 font-mono-tech text-[9px] text-[var(--muted)] backdrop-blur-md xl:inline-block">
                    {t.dragHint}
                  </span>
                </div>

                {/* 6 Industrial Camera Preset Pills */}
                <div
                  className="pointer-events-auto flex flex-wrap items-center gap-1.5"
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
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono-tech text-[10px] font-semibold backdrop-blur-md transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--cyan-bright)] bg-[var(--cyan)] text-[#041016]'
                            : 'border-[var(--border-strong)] bg-[var(--surface)]/88 text-[var(--ink-secondary)] hover:border-[var(--cyan)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <CameraIcon className="h-3 w-3" />
                        {lang === 'vi' ? cam.labelVi : cam.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Dock: 6-Axis CNC Kinematics + Live Fault Controls */}
            <RobotKinematicsPanel
              lang={lang}
              mode={robotMode}
              onModeChange={setRobotMode}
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

        {/* SECTION 2: PREDICTIVE MAINTENANCE AI, VIBRATION FFT & OEE LAB */}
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

        {/* SECTION 3: VIETNAM EVN 3-TIER TARIFF & SOLAR MICROGRID OPTIMIZER */}
        <EnergyCarbonPanel
          lang={lang}
          input={energyInput}
          result={energyResult}
          onChange={(patch) => setEnergyInput((prev) => ({ ...prev, ...patch }))}
        />
      </main>

      {/* Industrial Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--bg-subtle)] py-6 no-print">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2.5">
            <AeroForgeLogoIcon className="h-6 w-6" />
            <div>
              <p className="font-display text-sm font-bold text-[var(--ink)]">
                AEROFORGE 3D DIGITAL TWIN
              </p>
              <p className="font-mono-tech text-[10px] text-[var(--muted)]">
                {t.footerTag} · {PLANT_METADATA.standard}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono-tech text-[10px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t.exportCsv} (UTF-8 BOM)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono-tech text-[10px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t.printA4}
            </button>
            <button
              type="button"
              onClick={() => setLicenseModalOpen(true)}
              className="rounded bg-[var(--amber)] px-3 py-1 font-mono-tech text-[10px] font-bold text-[#190e00] cursor-pointer"
            >
              {t.enterpriseBtn}
            </button>
          </div>
        </div>
      </footer>

      {/* Printable A4 Shift & Predictive AI Dossier */}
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

      {/* Enterprise Commissioning Modal with Live MBBank VietQR */}
      <EnterpriseLicenseModal
        open={licenseModalOpen}
        lang={lang}
        onClose={() => setLicenseModalOpen(false)}
      />
    </div>
  );
}
