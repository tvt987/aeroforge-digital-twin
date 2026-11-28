import type {
  AgvAgentState,
  InspectableMachineId,
  RobotLivePhase,
} from '../engines/factoryLiveSimulation';
import type { ActiveFaults, Lang, OeeTelemetry } from '../types/factory';
import { CloseIcon, ShieldCheckIcon, ThermalIcon, AlertIcon } from '../components/Icons';

interface MachineTelemetryOverlayProps {
  machineId: InspectableMachineId;
  lang: Lang;
  telemetry: OeeTelemetry;
  activeFaults: ActiveFaults;
  thermalMode: boolean;
  cncSpindleRpm: number;
  cncCuttingActive: boolean;
  robotPhase: RobotLivePhase;
  agvs: [AgvAgentState, AgvAgentState];
  obstacleCount: number;
  scrapBinCount: number;
  onClose: () => void;
  onInjectBearingOverheat: () => void;
  onExecuteAiRecovery: () => void;
  onInjectDefectivePart: () => void;
  onToggleThermal: () => void;
  onDropMazePreset: () => void;
  onResetOverview: () => void;
}

export function MachineTelemetryOverlay({
  machineId,
  lang,
  telemetry,
  activeFaults,
  thermalMode,
  cncSpindleRpm,
  cncCuttingActive,
  robotPhase,
  agvs,
  obstacleCount,
  scrapBinCount,
  onClose,
  onInjectBearingOverheat,
  onExecuteAiRecovery,
  onInjectDefectivePart,
  onToggleThermal,
  onDropMazePreset,
  onResetOverview,
}: MachineTelemetryOverlayProps) {
  const isOverheated = activeFaults['spindle-overheat'] || activeFaults['bearing-crack'];
  const isJammed = activeFaults['conveyor-jam'];
  const agv01 = agvs[0];
  const agv02 = agvs[1];

  const meta = (() => {
    switch (machineId) {
      case 'cnc-mill':
        return {
          code: 'CNC-MILL-02',
          title: lang === 'vi' ? 'Trung Tâm Gia Công CNC 5 Trục' : '5-Axis CNC Machining Center',
          status: isOverheated
            ? 'CRITICAL OVERHEAT'
            : cncCuttingActive
              ? 'CUTTING TITANIUM'
              : 'STANDBY READY',
          statusTone: isOverheated ? 'critical' : cncCuttingActive ? 'amber' : 'ok',
          metrics: [
            { label: 'SPINDLE RPM', value: `${Math.round(cncSpindleRpm).toLocaleString()}`, hot: cncSpindleRpm > 15000 },
            { label: 'SPINDLE TEMP', value: `${telemetry.spindleTempC.toFixed(1)}°C`, hot: telemetry.spindleTempC > 85 },
            { label: 'BEARING TEMP', value: `${telemetry.bearingTempC.toFixed(1)}°C`, hot: telemetry.bearingTempC > 70 },
            { label: 'SERVO LOAD', value: `${telemetry.motorLoadPct}%`, hot: telemetry.motorLoadPct > 85 },
          ],
        };
      case 'kr60-robot':
        return {
          code: 'KR-60 6-AXIS',
          title: lang === 'vi' ? 'Cánh Tay Robot Công Nghiệp KR-60' : 'KR-60 6-Axis Articulated Robot',
          status: isOverheated
            ? 'THERMAL DERATE'
            : robotPhase.toUpperCase().replace(/-/g, ' '),
          statusTone: isOverheated ? 'critical' : 'ok',
          metrics: [
            { label: 'IK SERVO HZ', value: '250 Hz', hot: false },
            { label: 'CYCLE TIME', value: `${telemetry.cycleTimeSec.toFixed(1)} s`, hot: false },
            { label: 'MOTOR LOAD', value: `${telemetry.motorLoadPct}%`, hot: telemetry.motorLoadPct > 85 },
            { label: 'JOINT TEMP', value: `${(telemetry.bearingTempC + 6.4).toFixed(1)}°C`, hot: isOverheated },
          ],
        };
      case 'vision-gate':
        return {
          code: 'VISION-QA-04',
          title: lang === 'vi' ? 'Cổng Thị Giác AI & Piston Loại Phôi' : 'AI Optical Vision Gate & Pusher',
          status: isJammed ? 'GATE JAM HALT' : '120 FPS ACTIVE',
          statusTone: isJammed ? 'critical' : 'ok',
          metrics: [
            { label: 'OPTICAL YIELD', value: `${telemetry.yieldPct.toFixed(1)}%`, hot: telemetry.yieldPct < 95 },
            { label: 'BELT SPEED', value: `${telemetry.conveyorSpeedMps.toFixed(2)} m/s`, hot: isJammed },
            { label: 'SCRAP BIN', value: `${scrapBinCount} parts`, hot: scrapBinCount > 0 },
            { label: 'REJECT RAM', value: '6.2 bar', hot: false },
          ],
        };
      case 'agv-01':
      case 'agv-02': {
        const agv = machineId === 'agv-01' ? agv01 : agv02;
        return {
          code: agv.code,
          title:
            lang === 'vi'
              ? `Xe Nâng Tự Hành ${agv.code} (A* LiDAR)`
              : `Autonomous Forklift ${agv.code} (A* LiDAR)`,
          status: agv.status.toUpperCase(),
          statusTone: agv.status === 'blocked' ? 'critical' : agv.status === 'yielding' ? 'amber' : 'ok',
          metrics: [
            { label: 'SPEED', value: `${agv.speedMps.toFixed(2)} m/s`, hot: agv.status === 'blocked' },
            { label: 'BATTERY SOC', value: `${agv.socPct}%`, hot: agv.socPct < 35 },
            { label: 'A* NODES', value: `${agv.nodesExplored}`, hot: false },
            { label: 'OBSTACLES', value: `${obstacleCount}`, hot: obstacleCount > 0 },
          ],
        };
      }
    }
  })();

  return (
    <div
      data-testid="machine-telemetry-overlay"
      className={`absolute left-3 top-12 z-20 w-[238px] overflow-hidden rounded-[5px] border backdrop-blur-md sm:top-13 sm:w-[258px] ${
        meta.statusTone === 'critical'
          ? 'border-[#ef4444]/85 bg-[#12070c]/92 shadow-[0_0_24px_rgba(239,68,68,0.28)]'
          : 'border-[#38bdf8]/55 bg-[#060f1e]/92 shadow-[0_8px_24px_rgba(0,0,0,0.5)]'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-2.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono-tech text-[9px]">
            <span className="rounded-[2px] bg-[#0ea5e9]/25 px-1 py-0.5 font-bold text-[#38bdf8]">
              {meta.code}
            </span>
            <span
              className={`truncate font-bold uppercase ${
                meta.statusTone === 'critical'
                  ? 'text-[#f87171]'
                  : meta.statusTone === 'amber'
                    ? 'text-[#fbbf24]'
                    : 'text-[#34d399]'
              }`}
            >
              {meta.status}
            </span>
          </div>
          <p className="mt-0.5 truncate font-display text-[11px] font-bold text-[#f8fafc]">
            {meta.title}
          </p>
        </div>
        <button
          type="button"
          data-testid="close-machine-overlay-btn"
          onClick={onClose}
          aria-label="Close machine telemetry overlay"
          className="rounded-[3px] border border-white/15 p-0.5 text-[#94a3b8] hover:border-white/40 hover:text-white cursor-pointer"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 2x2 Live Metrics Grid */}
      <div className="grid grid-cols-2 gap-px bg-white/10 font-mono-tech">
        {meta.metrics.map((m) => (
          <div key={m.label} className="bg-[#081224]/95 px-2.5 py-1.5">
            <span className="block text-[8px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              {m.label}
            </span>
            <span
              className={`text-[11px] font-bold ${
                m.hot ? 'text-[#f87171]' : 'text-[#e2e8f0]'
              }`}
            >
              {m.value}
            </span>
          </div>
        ))}
      </div>

      {/* Direct 1-Click Industrial Actions */}
      <div className="space-y-1.5 border-t border-white/10 p-2 font-mono-tech text-[9.5px]">
        {(machineId === 'cnc-mill' || machineId === 'kr60-robot') && (
          <>
            {!isOverheated ? (
              <button
                type="button"
                data-testid="overlay-inject-overheat-btn"
                onClick={onInjectBearingOverheat}
                className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#ef4444]/80 bg-[#ef4444]/20 px-2 py-1.5 font-bold uppercase text-[#fca5a5] transition-colors hover:bg-[#dc2626] hover:text-white cursor-pointer"
              >
                <AlertIcon className="h-3.5 w-3.5 shrink-0" />
                {lang === 'vi' ? 'Giả Lập Quá Nhiệt Bạc Đạn' : 'Inject Bearing Overheat'}
              </button>
            ) : (
              <button
                type="button"
                data-testid="overlay-ai-recovery-btn"
                onClick={onExecuteAiRecovery}
                className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#10b981] bg-[#047857] px-2 py-1.5 font-bold uppercase text-white transition-opacity hover:opacity-95 cursor-pointer"
              >
                <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
                {lang === 'vi' ? 'Kích Hoạt Phục Hồi AI' : 'Execute AI Recovery'}
              </button>
            )}
          </>
        )}

        {machineId === 'vision-gate' && (
          <button
            type="button"
            data-testid="overlay-inject-defect-btn"
            onClick={onInjectDefectivePart}
            className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#f59e0b]/80 bg-[#f59e0b]/20 px-2 py-1.5 font-bold uppercase text-[#fde68a] transition-colors hover:bg-[#f59e0b] hover:text-[#0f172a] cursor-pointer"
          >
            <AlertIcon className="h-3.5 w-3.5 shrink-0" />
            {lang === 'vi' ? 'Bơm Phôi Lỗi Vi Nứt' : 'Inject Defective Part'}
          </button>
        )}

        {(machineId === 'agv-01' || machineId === 'agv-02') && (
          <button
            type="button"
            data-testid="overlay-drop-maze-btn"
            onClick={onDropMazePreset}
            className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#22d3ee]/70 bg-[#0891b2]/25 px-2 py-1.5 font-bold uppercase text-[#67e8f9] transition-colors hover:bg-[#0891b2] hover:text-white cursor-pointer"
          >
            {lang === 'vi' ? 'Thả Mê Cung A* Mẫu' : 'Drop A* Maze Preset'}
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="overlay-thermal-toggle-btn"
            onClick={onToggleThermal}
            className={`flex items-center justify-center gap-1 rounded-[3px] border px-2 py-1 text-[9px] font-bold uppercase transition-colors cursor-pointer ${
              thermalMode
                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#0f172a]'
                : 'border-white/20 bg-white/5 text-[#cbd5e1] hover:border-[#f59e0b] hover:text-white'
            }`}
          >
            <ThermalIcon className="h-3 w-3 shrink-0" />
            FLIR IR
          </button>
          <button
            type="button"
            onClick={onResetOverview}
            className="rounded-[3px] border border-white/20 bg-white/5 px-2 py-1 text-[9px] font-bold uppercase text-[#cbd5e1] hover:border-[#38bdf8] hover:text-white cursor-pointer"
          >
            {lang === 'vi' ? 'Toàn Cảnh' : 'Overview'}
          </button>
        </div>
      </div>
    </div>
  );
}
