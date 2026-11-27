import { PLANT_METADATA } from '../data/factoryCatalog';
import type {
  ActiveFaults,
  AgvTelemetry,
  FftBin,
  FaultId,
  Iso10816Zone,
  OeeTelemetry,
  PredictiveWorkOrder,
  VibrationFftResult,
  WeibullPoint,
  WeibullRulResult,
} from '../types/factory';

export const FFT_HARMONICS_HZ = {
  shaft1x: 30, // 1,800 RPM
  bpfo: 242, // Ball Pass Frequency Outer Race
  bpfi: 388, // Ball Pass Frequency Inner Race
  gearMesh: 960, // Helical Gear Mesh Frequency
  resonance: 1680, // Structural Bearing Natural Frequency
} as const;

export function countActiveFaults(faults: ActiveFaults): number {
  return (Object.keys(faults) as FaultId[]).filter((k) => faults[k]).length;
}

/**
 * Classifies broadband RMS vibration velocity (mm/s) per ISO 10816-3 (Group 2/3 CNC Machinery).
 * Zone A: <= 1.8 (Good / New)
 * Zone B: 1.8 - 4.5 (Satisfactory / Continuous)
 * Zone C: 4.5 - 11.2 (Unsatisfactory / Restricted)
 * Zone D: > 11.2 (Unacceptable / Immediate Damage Risk)
 */
export function classifyIso10816Zone(rmsVelocityMmS: number): Iso10816Zone {
  if (rmsVelocityMmS <= 1.8) return 'A';
  if (rmsVelocityMmS <= 4.5) return 'B';
  if (rmsVelocityMmS <= 11.2) return 'C';
  return 'D';
}

/**
 * Calibrated FLIR Ironbow thermal color palette mapping (25°C deep indigo -> 130°C white-hot).
 */
export function temperatureToIronbowHex(tempC: number): string {
  const t = Math.min(1, Math.max(0, (tempC - 25) / 105));
  const stops: Array<{ p: number; rgb: [number, number, number] }> = [
    { p: 0.0, rgb: [12, 8, 38] }, // 25C deep indigo
    { p: 0.22, rgb: [72, 12, 108] }, // 48C royal violet
    { p: 0.46, rgb: [181, 38, 104] }, // 73C magenta-crimson
    { p: 0.70, rgb: [234, 106, 31] }, // 98C glowing amber
    { p: 0.88, rgb: [250, 204, 21] }, // 117C incandescent yellow
    { p: 1.0, rgb: [255, 248, 220] }, // 130C white-hot
  ];

  let s0 = stops[0];
  let s1 = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (t >= stops[i].p && t <= stops[i + 1].p) {
      s0 = stops[i];
      s1 = stops[i + 1];
      break;
    }
  }
  const u = s1.p === s0.p ? 0 : (t - s0.p) / (s1.p - s0.p);
  const r = Math.round(s0.rgb[0] + (s1.rgb[0] - s0.rgb[0]) * u);
  const g = Math.round(s0.rgb[1] + (s1.rgb[1] - s0.rgb[1]) * u);
  const b = Math.round(s0.rgb[2] + (s1.rgb[2] - s0.rgb[2]) * u);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Computes real-time OEE (Availability x Performance x Quality) and SCADA plant telemetry.
 */
export function computeOeeTelemetry(
  faults: ActiveFaults,
  liveQaPassed: number,
  liveQaRejected: number,
): OeeTelemetry {
  let availability = 97.4;
  let performance = 95.8;
  let quality = 99.1;
  let cycleTimeSec = 18.4;
  let spindleTempC = 58.2;
  let bearingTempC = 49.5;
  let motorLoadPct = 68;
  let gridVoltageV = 399.4;
  let gridThdPct = 2.1;
  let conveyorSpeedMps = 0.85;

  if (faults['spindle-overheat']) {
    spindleTempC += 54.0; // +54C thermal spike -> 112.2C
    bearingTempC += 19.5;
    performance -= 14.2;
    quality -= 4.8;
    motorLoadPct += 16;
    cycleTimeSec += 3.2;
  }

  if (faults['bearing-crack']) {
    bearingTempC += 28.4;
    spindleTempC += 11.2;
    availability -= 8.5;
    performance -= 11.6;
    quality -= 6.4;
    motorLoadPct += 11;
    cycleTimeSec += 2.4;
  }

  if (faults['conveyor-jam']) {
    availability -= 34.0;
    performance -= 22.5;
    quality -= 9.2;
    conveyorSpeedMps = 0.0;
    cycleTimeSec += 12.0;
  }

  if (faults['grid-sag']) {
    gridVoltageV = 342.0;
    gridThdPct = 9.4;
    availability -= 6.4;
    performance -= 18.0;
    motorLoadPct += 14;
    conveyorSpeedMps = Math.max(0, conveyorSpeedMps * 0.62);
    cycleTimeSec += 4.1;
  }

  const totalInspected = Math.max(1, liveQaPassed + liveQaRejected);
  const measuredYieldPct = (liveQaPassed / totalInspected) * 100;
  // Blend nominal/fault quality with live optical inspection gate counter
  quality = Math.min(99.8, Math.max(58, quality * 0.65 + measuredYieldPct * 0.35));

  availability = Math.min(99.5, Math.max(20, Math.round(availability * 10) / 10));
  performance = Math.min(99.5, Math.max(25, Math.round(performance * 10) / 10));
  quality = Math.min(99.8, Math.max(50, Math.round(quality * 10) / 10));

  const oeePct = Math.round(((availability * performance * quality) / 10000) * 10) / 10;
  const throughputUnitsPerHr =
    conveyorSpeedMps === 0
      ? 0
      : Math.round((3600 / cycleTimeSec) * (availability / 100));

  const activeFaultCount = countActiveFaults(faults);
  const statusLevel =
    faults['bearing-crack'] || faults['spindle-overheat'] || faults['conveyor-jam']
      ? 'critical'
      : faults['grid-sag']
        ? 'warning'
        : 'nominal';

  return {
    availabilityPct: availability,
    performancePct: performance,
    qualityPct: quality,
    oeePct,
    cycleTimeSec: Math.round(cycleTimeSec * 10) / 10,
    throughputUnitsPerHr,
    passedParts: liveQaPassed,
    rejectedParts: liveQaRejected,
    yieldPct: Math.round(measuredYieldPct * 10) / 10,
    spindleTempC: Math.round(spindleTempC * 10) / 10,
    bearingTempC: Math.round(bearingTempC * 10) / 10,
    ambientTempC: 27.4,
    motorLoadPct: Math.min(100, Math.round(motorLoadPct)),
    gridVoltageV: Math.round(gridVoltageV * 10) / 10,
    gridThdPct: Math.round(gridThdPct * 10) / 10,
    conveyorSpeedMps: Math.round(conveyorSpeedMps * 100) / 100,
    activeFaultCount,
    statusLevel,
  };
}

/**
 * Generates deterministic high-resolution Bearing Vibration FFT Spectrum (0 -> 2,500 Hz)
 * with realistic Gaussian spectral peaks at 1X Shaft (30Hz), BPFO (242Hz), BPFI (388Hz),
 * Gear Mesh (960Hz), and high-frequency bearing resonance (1,680Hz).
 */
export function computeVibrationFft(
  faults: ActiveFaults,
  phaseSeed = 0,
): VibrationFftResult {
  const shaft1xAmp =
    0.72 +
    (faults['grid-sag'] ? 1.45 : 0) +
    (faults['spindle-overheat'] ? 0.65 : 0) +
    (faults['conveyor-jam'] ? 0.42 : 0);

  const bpfoAmp =
    0.42 +
    (faults['spindle-overheat'] ? 1.85 : 0) +
    (faults['bearing-crack'] ? 2.45 : 0);

  const bpfiAmp =
    0.34 +
    (faults['bearing-crack'] ? 9.85 : 0) +
    (faults['spindle-overheat'] ? 1.15 : 0);

  const gmfAmp =
    0.58 +
    (faults['conveyor-jam'] ? 2.85 : 0) +
    (faults['grid-sag'] ? 1.9 : 0) +
    (faults['bearing-crack'] ? 1.4 : 0);

  const resAmp =
    0.22 +
    (faults['bearing-crack'] ? 4.95 : 0) +
    (faults['spindle-overheat'] ? 1.35 : 0);

  const bpfi2xAmp = faults['bearing-crack'] ? 4.2 : 0.14;
  const lineFreq100Hz = faults['grid-sag'] ? 2.6 : 0.18;

  const peaks: Array<{ center: number; width: number; amp: number }> = [
    { center: FFT_HARMONICS_HZ.shaft1x, width: 14, amp: shaft1xAmp },
    { center: 100, width: 16, amp: lineFreq100Hz },
    { center: FFT_HARMONICS_HZ.bpfo, width: 22, amp: bpfoAmp },
    { center: FFT_HARMONICS_HZ.bpfi, width: 24, amp: bpfiAmp },
    { center: 776, width: 26, amp: bpfi2xAmp },
    { center: FFT_HARMONICS_HZ.gearMesh, width: 32, amp: gmfAmp },
    { center: FFT_HARMONICS_HZ.resonance, width: 55, amp: resAmp },
  ];

  // Sample grid every 20 Hz + ensure exact harmonic frequencies are represented
  const freqSet = new Set<number>();
  for (let f = 0; f <= 2500; f += 20) {
    freqSet.add(f);
  }
  freqSet.add(FFT_HARMONICS_HZ.shaft1x);
  freqSet.add(FFT_HARMONICS_HZ.bpfo);
  freqSet.add(FFT_HARMONICS_HZ.bpfi);
  freqSet.add(FFT_HARMONICS_HZ.gearMesh);
  freqSet.add(FFT_HARMONICS_HZ.resonance);

  const freqs = Array.from(freqSet).sort((a, b) => a - b);

  const bins: FftBin[] = freqs.map((freqHz) => {
    // Deterministic micro noise floor (0.08 - 0.24 mm/s)
    const noiseFloor =
      0.11 +
      0.045 * Math.abs(Math.sin(freqHz * 0.037 + phaseSeed)) +
      (faults['bearing-crack'] ? 0.18 : 0);

    let amp = noiseFloor;
    for (const p of peaks) {
      const d = (freqHz - p.center) / p.width;
      amp += p.amp * Math.exp(-0.5 * d * d);
    }

    let marker: FftBin['marker'];
    if (freqHz === FFT_HARMONICS_HZ.shaft1x) marker = '1X';
    else if (freqHz === FFT_HARMONICS_HZ.bpfo) marker = 'BPFO';
    else if (freqHz === FFT_HARMONICS_HZ.bpfi) marker = 'BPFI';
    else if (freqHz === FFT_HARMONICS_HZ.gearMesh) marker = 'GMF';
    else if (freqHz === FFT_HARMONICS_HZ.resonance) marker = 'RES';

    return {
      freqHz,
      amplitudeMmS: Math.round(amp * 100) / 100,
      marker,
    };
  });

  // Calibrated broadband RMS from harmonic RSS + noise floor
  const rmsVelocityMmS =
    Math.round(
      Math.hypot(
        shaft1xAmp,
        bpfoAmp,
        bpfiAmp,
        gmfAmp,
        resAmp * 0.72,
        bpfi2xAmp * 0.65,
        lineFreq100Hz * 0.6,
        0.38,
      ) * 100,
    ) / 100;

  let peakFreqHz = 30;
  let peakAmplitudeMmS = 0;
  for (const b of bins) {
    if (b.amplitudeMmS > peakAmplitudeMmS) {
      peakAmplitudeMmS = b.amplitudeMmS;
      peakFreqHz = b.freqHz;
    }
  }

  return {
    bins,
    rmsVelocityMmS,
    isoZone: classifyIso10816Zone(rmsVelocityMmS),
    peakFreqHz,
    peakAmplitudeMmS: Math.round(peakAmplitudeMmS * 100) / 100,
    bpfiAmplitudeMmS: Math.round(bpfiAmp * 100) / 100,
    bpfoAmplitudeMmS: Math.round(bpfoAmp * 100) / 100,
    shaft1xAmplitudeMmS: Math.round(shaft1xAmp * 100) / 100,
    gearMeshAmplitudeMmS: Math.round(gmfAmp * 100) / 100,
  };
}

/**
 * Computes Weibull Remaining Useful Life (RUL) with Arrhenius thermal + Palmgren-Miner
 * vibration fatigue acceleration: R(t) = exp(-(t / eta_eff)^beta).
 */
export function computeWeibullRul(
  faults: ActiveFaults,
  rmsVelocityMmS: number,
  spindleTempC: number,
  operatingHours = 1_450,
): WeibullRulResult {
  const betaShape = 2.35; // Wear-out regime (>1)
  const nominalEtaHours = 9_600;

  // Palmgren-Miner fatigue scaling + Arrhenius thermal stress factor
  const vibRatio = Math.max(1, rmsVelocityMmS / 1.45);
  const thermalDelta = Math.max(0, spindleTempC - 60);
  const thermalFactor = Math.pow(2, thermalDelta / 22);
  const faultSeverityBoost =
    (faults['bearing-crack'] ? 4.8 : 0) +
    (faults['spindle-overheat'] ? 2.4 : 0) +
    (faults['grid-sag'] ? 0.65 : 0) +
    (faults['conveyor-jam'] ? 0.45 : 0);

  const stressMultiplier =
    Math.round(
      (Math.pow(vibRatio, 1.38) * thermalFactor + faultSeverityBoost) * 100,
    ) / 100;

  const etaScaleHours = Math.max(
    180,
    Math.round(nominalEtaHours / Math.max(1, stressMultiplier)),
  );

  // Remaining useful life to 50% median survival threshold (B50 life adjusted for current stress)
  const nominalMedianLife = etaScaleHours * Math.pow(Math.LN2, 1 / betaShape);
  const effectiveConsumed = Math.min(nominalMedianLife * 0.78, operatingHours * 0.25);
  const rulHours = Math.max(
    14,
    Math.round(nominalMedianLife - effectiveConsumed),
  );

  // Conditional 30-day (720h) failure probability
  const tNow = Math.min(etaScaleHours * 0.55, operatingHours * 0.15);
  const rNow = Math.exp(-Math.pow(tNow / etaScaleHours, betaShape));
  const rFuture = Math.exp(-Math.pow((tNow + 720) / etaScaleHours, betaShape));
  const conditionalFail30d = rNow > 0 ? Math.max(0, 1 - rFuture / rNow) : 1;
  const failureProbability30dPct = Math.min(
    99.4,
    Math.round(conditionalFail30d * 1000) / 10,
  );

  const healthIndexPct = Math.max(
    8,
    Math.min(
      99,
      Math.round(
        100 -
          failureProbability30dPct * 0.72 -
          Math.max(0, rmsVelocityMmS - 1.5) * 2.2,
      ),
    ),
  );

  // Gamma(1 + 1/2.35) ~= 0.886
  const mtbfHours = Math.round(etaScaleHours * 0.886);

  const maxHorizon = Math.max(1200, Math.round(etaScaleHours * 1.65));
  const curve: WeibullPoint[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const hours = Math.round((maxHorizon * i) / steps);
    const survivalPct =
      Math.round(Math.exp(-Math.pow(hours / etaScaleHours, betaShape)) * 1000) /
      10;
    curve.push({ hours, survivalPct });
  }

  return {
    rulHours,
    healthIndexPct,
    failureProbability30dPct,
    mtbfHours,
    betaShape,
    etaScaleHours,
    stressMultiplier,
    curve,
  };
}

/**
 * Auto-generates actionable AI Predictive Maintenance Work Orders with spare parts BOM
 * and Downtime Cost Prevented (VND) whenever a fault is active.
 */
export function generateWorkOrders(
  faults: ActiveFaults,
  telemetry: OeeTelemetry,
  fft: VibrationFftResult,
  rul: WeibullRulResult,
): PredictiveWorkOrder[] {
  const orders: PredictiveWorkOrder[] = [];

  if (faults['bearing-crack']) {
    const spareParts = [
      {
        sku: 'SKF-7014-CD-P4A',
        nameEn: 'Angular Contact Ceramic Spindle Bearing (Paired)',
        nameVi: 'Bạc đạn gốm tiếp xúc góc trục chính (Cặp P4A)',
        qty: 2,
        unitCostVnd: 6_800_000,
      },
      {
        sku: 'LUB-KLUBER-NBU15',
        nameEn: 'High-Speed Spindle Grease Cartridge (400g)',
        nameVi: 'Mỡ bôi trơn trục chính tốc độ cao (400g)',
        qty: 1,
        unitCostVnd: 1_950_000,
      },
    ];
    orders.push({
      id: 'WO-AF-2026-388',
      faultId: 'bearing-crack',
      priority: 'P1-CRITICAL',
      assetCode: PLANT_METADATA.spindleAsset,
      titleEn: `Inner-Race Spalling Detected (BPFI ${fft.bpfiAmplitudeMmS} mm/s)`,
      titleVi: `Phát Hiện Nứt Rỗ Vòng Trong Bạc Đạn (BPFI ${fft.bpfiAmplitudeMmS} mm/s)`,
      diagnosisEn: `FFT peak at 388 Hz exceeds ISO 10816 Zone D (${fft.rmsVelocityMmS} mm/s RMS). Estimated RUL collapsed to ${rul.rulHours}h.`,
      diagnosisVi: `Đỉnh phổ FFT 388 Hz vượt vùng D ISO 10816 (${fft.rmsVelocityMmS} mm/s RMS). Tuổi thọ còn lại RUL giảm còn ${rul.rulHours} giờ.`,
      estimatedRepairMin: 95,
      downtimePreventedVnd: PLANT_METADATA.downtimeCostPerHrVnd * 6,
      bomTotalVnd: spareParts.reduce((sum, p) => sum + p.qty * p.unitCostVnd, 0),
      spareParts,
      recommendedActionEn:
        'Schedule immediate shift-end spindle cartridge swap, laser-align coupling, and verify <1.2 mm/s RMS post-run.',
      recommendedActionVi:
        'Lập lệnh thay cụm ổ bi trục chính cuối ca, cân tâm laser và nghiệm thu độ rung <1.2 mm/s RMS.',
    });
  }

  if (faults['spindle-overheat']) {
    const spareParts = [
      {
        sku: 'CHL-VLV-32-PRO',
        nameEn: 'Proportional Chiller Flow Solenoid Valve',
        nameVi: 'Van điện từ điều tiết lưu lượng dầu giải nhiệt',
        qty: 1,
        unitCostVnd: 4_400_000,
      },
      {
        sku: 'FLT-COOL-5UM',
        nameEn: '5-Micron Dielectric Coolant Cartridge Filter',
        nameVi: 'Lõi lọc dầu giải nhiệt CNC 5 Micron',
        qty: 2,
        unitCostVnd: 850_000,
      },
    ];
    orders.push({
      id: 'WO-AF-2026-204',
      faultId: 'spindle-overheat',
      priority: 'P1-CRITICAL',
      assetCode: PLANT_METADATA.spindleAsset,
      titleEn: `Thermal Runaway Alert — Spindle ${telemetry.spindleTempC}°C`,
      titleVi: `Cảnh Báo Quá Nhiệt Khẩn — Trục Chính ${telemetry.spindleTempC}°C`,
      diagnosisEn: `Infrared thermal map indicates +54°C excursion above 58°C baseline. Chiller delta-P valve restriction suspected.`,
      diagnosisVi: `Bản đồ nhiệt IR ghi nhận tăng +54°C so với chuẩn 58°C. Nghi nghẹt van tiết lưu hệ thống chiller giải nhiệt.`,
      estimatedRepairMin: 45,
      downtimePreventedVnd: PLANT_METADATA.downtimeCostPerHrVnd * 4,
      bomTotalVnd: spareParts.reduce((sum, p) => sum + p.qty * p.unitCostVnd, 0),
      spareParts,
      recommendedActionEn:
        'Derate spindle RPM by 25%, flush glycol heat exchanger, replace 5um coolant filter, and recalibrate PT100 probe.',
      recommendedActionVi:
        'Giảm 25% vòng tua trục chính, súc rửa dàn trao đổi nhiệt, thay lõi lọc 5um và hiệu chuẩn cảm biến PT100.',
    });
  }

  if (faults['conveyor-jam']) {
    const spareParts = [
      {
        sku: 'OPT-KEYENCE-LR4',
        nameEn: 'Laser Through-Beam Optical QA Photoelectric Sensor',
        nameVi: 'Cảm biến quang laser cổng kiểm tra QA',
        qty: 1,
        unitCostVnd: 3_200_000,
      },
      {
        sku: 'PNEU-ACT-40MM',
        nameEn: 'Pneumatic Diverter Pusher Cylinder Kit',
        nameVi: 'Bộ xi-lanh khí nén gạt phôi lỗi băng tải',
        qty: 1,
        unitCostVnd: 2_100_000,
      },
    ];
    orders.push({
      id: 'WO-AF-2026-109',
      faultId: 'conveyor-jam',
      priority: 'P1-CRITICAL',
      assetCode: PLANT_METADATA.conveyorAsset,
      titleEn: 'Optical Vision Gate Workpiece Jam & Line Halt',
      titleVi: 'Kẹt Phôi Nhôm Tại Cổng Thị Giác QA — Dừng Chuyền',
      diagnosisEn:
        'Workpiece skew detected at QA arch laser curtain. Line velocity halted at 0.00 m/s to prevent robot pick collision.',
      diagnosisVi:
        'Phát hiện phôi lệch tại màn laser cổng QA. Tự động dừng băng tải 0.00 m/s để chống va chạm cánh tay robot.',
      estimatedRepairMin: 20,
      downtimePreventedVnd: PLANT_METADATA.downtimeCostPerHrVnd * 2.5,
      bomTotalVnd: spareParts.reduce((sum, p) => sum + p.qty * p.unitCostVnd, 0),
      spareParts,
      recommendedActionEn:
        'Lock out conveyor servo, clear skewed billet #AF-884, clean vision lens, and reset safety light curtain.',
      recommendedActionVi:
        'Khóa an toàn servo băng tải, gỡ phôi lệch #AF-884, vệ sinh thấu kính camera QA và reset rèm quang an toàn.',
    });
  }

  if (faults['grid-sag']) {
    const spareParts = [
      {
        sku: 'APF-3P-100A-MOD',
        nameEn: 'Active Harmonic Filter IGBT Compensation Module',
        nameVi: 'Mô-đun lọc sóng hài chủ động IGBT 3 Pha',
        qty: 1,
        unitCostVnd: 11_500_000,
      },
    ];
    orders.push({
      id: 'WO-AF-2026-415',
      faultId: 'grid-sag',
      priority: 'P2-HIGH',
      assetCode: PLANT_METADATA.gridAsset,
      titleEn: `3-Phase Voltage Sag (${telemetry.gridVoltageV}V) & THD ${telemetry.gridThdPct}%`,
      titleVi: `Sụt Áp Lưới 3 Pha (${telemetry.gridVoltageV}V) & Sóng Hài THD ${telemetry.gridThdPct}%`,
      diagnosisEn:
        'Utility feeder sag triggered VFD DC-bus under-voltage derating and 5th/7th harmonic heating across CNC drives.',
      diagnosisVi:
        'Sụt áp trạm biến áp gây giảm tải DC-bus biến tần và phát nhiệt sóng hài bậc 5/7 trên các bộ điều khiển CNC.',
      estimatedRepairMin: 60,
      downtimePreventedVnd: PLANT_METADATA.downtimeCostPerHrVnd * 3,
      bomTotalVnd: spareParts.reduce((sum, p) => sum + p.qty * p.unitCostVnd, 0),
      spareParts,
      recommendedActionEn:
        'Engage BESS peak-shaving inverter ride-through, inspect capacitor bank contactors, and notify EVN substation.',
      recommendedActionVi:
        'Kích hoạt chế độ bù áp từ pin BESS, kiểm tra tụ bù công suất phản kháng và báo trạm điện EVN.',
    });
  }

  return orders;
}

/**
 * Generates live telemetry snapshot for the 2 autonomous AGV smart forklifts patrolling aisles.
 */
export function computeAgvFleetTelemetry(
  faults: ActiveFaults,
  simTimeSec: number,
): AgvTelemetry[] {
  const yielding = faults['grid-sag'] || faults['conveyor-jam'];
  const baseSpeed = yielding ? 0.55 : 1.35;
  const soc1 = Math.max(24, Math.round(86 - ((simTimeSec * 0.04) % 18)));
  const soc2 = Math.max(24, Math.round(74 - ((simTimeSec * 0.03) % 14)));
  const zone1 = Math.sin(simTimeSec * 0.35) > 0 ? 'AISLE-A // CNC BAY' : 'AISLE-B // QA DOCK';
  const zone2 = Math.cos(simTimeSec * 0.28) > 0 ? 'AISLE-C // STAGING' : 'AISLE-D // BESS BAY';

  return [
    {
      id: 'AGV-01',
      name: 'AeroLift AGV-01',
      socPct: soc1,
      speedMps: baseSpeed,
      payloadKg: 420,
      zone: zone1,
      status: yielding ? 'yielding' : 'patrol',
    },
    {
      id: 'AGV-02',
      name: 'AeroLift AGV-02',
      socPct: soc2,
      speedMps: Math.round(baseSpeed * 0.92 * 100) / 100,
      payloadKg: 310,
      zone: zone2,
      status: yielding ? 'yielding' : 'patrol',
    },
  ];
}
