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
          title: lang === 'vi' ? 'Trung Tâm CNC 5 Trục' : '5-Axis CNC Machining Center',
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
          title: lang === 'vi' ? 'Robot Công Nghiệp KR-60' : 'KR-60 6-Axis Articulated Robot',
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
          title: lang === 'vi' ? 'Cổng Thị Giác AI & Piston' : 'Optical Vision Gate & Pusher',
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
              ? `Xe Nâng Tự Hành ${agv.code}`
              : `Autonomous Forklift ${agv.code}`,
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
      className={`absolute left-2.5 top-12 z-20 w-[248px] overflow-hidden rounded-[5px] border shadow-[0_10px_28px_rgba(0,0,0,0.58)] ${
        meta.statusTone === 'critical'
          ? 'border-[#ef4444]/85 bg-[#1b1013]/96'
          : 'border-[#f59e0b]/55 bg-[#14171d]/96'
      }`}
    >
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-2.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono-tech text-[9px]">
            <span className="rounded-[2px] bg-[#f59e0b]/20 px-1 py-0.5 font-bold text-[#fbbf24]">
              {meta.code}
            </span>
            <span
              className={`font-bold uppercase ${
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
          <p className="mt-0.5 font-display text-[11px] font-bold text-[#f4f6f9]">
            {meta.title}
          </p>
        </div>
        <button
          type="button"
          data-testid="close-machine-overlay-btn"
          onClick={onClose}
          aria-label="Close machine telemetry overlay"
          className="rounded-[3px] border border-white/15 p-0.5 text-[#c2c9d6] hover:border-white/40 hover:text-white cursor-pointer"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-px bg-white/10 font-mono-tech">
        {meta.metrics.map((m) => (
          <div key={m.label} className="bg-[#181b22] px-2.5 py-1.5">
            <span className="block text-[8px] font-semibold uppercase tracking-wider text-[#9aa3b2]">
              {m.label}
            </span>
            <span
              className={`text-[11px] font-bold ${
                m.hot ? 'text-[#f87171]' : 'text-[#f4f6f9]'
              }`}
            >
              {m.value}
            </span>
          </div>
        ))}
      </div>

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
                {lang === 'vi' ? 'Giả Lập Quá Nhiệt' : 'Inject Overheat'}
              </button>
            ) : (
              <button
                type="button"
                data-testid="overlay-ai-recovery-btn"
                onClick={onExecuteAiRecovery}
                className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#10b981] bg-[#047857] px-2 py-1.5 font-bold uppercase text-white transition-opacity hover:opacity-95 cursor-pointer"
              >
                <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
                {lang === 'vi' ? 'Phục Hồi AI' : 'Execute AI Recovery'}
              </button>
            )}
          </>
        )}

        {machineId === 'vision-gate' && (
          <button
            type="button"
            data-testid="overlay-inject-defect-btn"
            onClick={onInjectDefectivePart}
            className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#f59e0b]/80 bg-[#f59e0b]/20 px-2 py-1.5 font-bold uppercase text-[#fde68a] transition-colors hover:bg-[#f59e0b] hover:text-[#111317] cursor-pointer"
          >
            <AlertIcon className="h-3.5 w-3.5 shrink-0" />
            {lang === 'vi' ? 'Bơm Phôi Lỗi' : 'Inject Defective Part'}
          </button>
        )}

        {(machineId === 'agv-01' || machineId === 'agv-02') && (
          <button
            type="button"
            data-testid="overlay-drop-maze-btn"
            onClick={onDropMazePreset}
            className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#38bdf8]/70 bg-[#0284c7]/25 px-2 py-1.5 font-bold uppercase text-[#7dd3fc] transition-colors hover:bg-[#0284c7] hover:text-white cursor-pointer"
          >
            {lang === 'vi' ? 'Thả Mê Cung A*' : 'Drop A* Maze Preset'}
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="overlay-thermal-toggle-btn"
            onClick={onToggleThermal}
            className={`flex items-center justify-center gap-1 rounded-[3px] border px-2 py-1 text-[9px] font-bold uppercase transition-colors cursor-pointer ${
              thermalMode
                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                : 'border-white/20 bg-white/5 text-[#d1d5db] hover:border-[#f59e0b] hover:text-white'
            }`}
          >
            <ThermalIcon className="h-3 w-3 shrink-0" />
            FLIR IR
          </button>
          <button
            type="button"
            onClick={onResetOverview}
            className="rounded-[3px] border border-white/20 bg-white/5 px-2 py-1 text-[9px] font-bold uppercase text-[#d1d5db] hover:border-[#f59e0b] hover:text-white cursor-pointer"
          >
            {lang === 'vi' ? 'Toàn Cảnh' : 'Overview'}
          </button>
        </div>
      </div>
    </div>
  );
}
