import type {
  ActiveFaults,
  CameraPresetId,
  FaultId,
  IkPresetId,
  Point3Dmm,
} from '../types/factory';

export const ENTERPRISE_LICENSE_VND = 29_900_000;

export const VIETQR_ACCOUNT = {
  bankName: 'MBBank',
  bankShort: 'MB',
  bankBin: '970422',
  accountNumber: '0325456574',
  accountHolder: 'TRUONG VAN TINH',
  defaultMemo: 'AEROFORGE DIGITAL TWIN ENT',
} as const;

export const PLANT_METADATA = {
  plantId: 'HCM-FAB-04',
  cellId: 'CELL-KR60-WELD',
  spindleAsset: 'CNC-SPINDLE-02',
  conveyorAsset: 'CONV-OPT-QA-01',
  gridAsset: 'SUB-22KV-MAIN',
  robotModel: 'AEROFORGE KR-60 6-AXIS',
  standard: 'ISO 10816-3 / IEC 62541 OPC-UA',
  downtimeCostPerHrVnd: 48_000_000,
} as const;

export const INITIAL_ACTIVE_FAULTS: ActiveFaults = {
  'spindle-overheat': false,
  'bearing-crack': false,
  'conveyor-jam': false,
  'grid-sag': false,
};

export interface CameraPresetSpec {
  id: CameraPresetId;
  labelEn: string;
  labelVi: string;
  position: [number, number, number];
  target: [number, number, number];
  autoThermal?: boolean;
}

export const CAMERA_PRESETS: CameraPresetSpec[] = [
  {
    id: 'overview',
    labelEn: 'Bay Hero',
    labelVi: 'Toàn Cảnh',
    position: [3.65, 5.05, 10.25],
    target: [-0.05, 1.08, 0.65],
  },
  {
    id: 'robot-cell',
    labelEn: 'KR-60 Weld',
    labelVi: 'Robot KR-60',
    position: [2.55, 2.45, 3.05],
    target: [-0.1, 1.12, -0.1],
  },
  {
    id: 'optical-qa',
    labelEn: 'Optical QA',
    labelVi: 'Cổng QA',
    position: [4.65, 2.35, 4.15],
    target: [2.6, 1.0, 1.1],
  },
  {
    id: 'thermal-cam',
    labelEn: 'Thermal IR',
    labelVi: 'Nhiệt IR',
    position: [2.85, 3.85, 5.95],
    target: [-0.45, 1.12, -0.35],
    autoThermal: true,
  },
  {
    id: 'cad-top',
    labelEn: 'Top CAD',
    labelVi: 'CAD Đỉnh',
    position: [0.1, 13.6, 2.2],
    target: [0.1, 0.3, 1.5],
  },
  {
    id: 'agv-corridor',
    labelEn: 'AGV A* Lane',
    labelVi: 'Làn AGV A*',
    position: [0.1, 8.6, 10.2],
    target: [0.0, 0.2, 3.8],
  },
];

export interface IkPresetSpec {
  id: IkPresetId;
  labelEn: string;
  labelVi: string;
  targetMm: Point3Dmm;
  toolPitchDeg: number;
  j5Deg: number;
  gripper: number;
  isWelding: boolean;
}

export const IK_TARGET_PRESETS: IkPresetSpec[] = [
  {
    id: 'pick-conveyor',
    labelEn: 'Pick Belt',
    labelVi: 'Gắp Phôi',
    targetMm: { x: 640, y: 760, z: 740 },
    toolPitchDeg: 175,
    j5Deg: 15,
    gripper: 22,
    isWelding: false,
  },
  {
    id: 'weld-jig',
    labelEn: 'Weld Jig',
    labelVi: 'Hàn Laser',
    targetMm: { x: 980, y: 840, z: -260 },
    toolPitchDeg: 158,
    j5Deg: -35,
    gripper: 10,
    isWelding: true,
  },
  {
    id: 'park-home',
    labelEn: 'Park Home',
    labelVi: 'Về Gốc',
    targetMm: { x: 880, y: 1240, z: 0 },
    toolPitchDeg: 90,
    j5Deg: 0,
    gripper: 75,
    isWelding: false,
  },
];

export interface FaultCatalogSpec {
  id: FaultId;
  code: string;
  labelEn: string;
  labelVi: string;
  shortTagEn: string;
  shortTagVi: string;
  impactEn: string;
  impactVi: string;
}

export const FAULT_CATALOG: FaultCatalogSpec[] = [
  {
    id: 'spindle-overheat',
    code: 'FLT-THM-02',
    labelEn: 'Spindle #2 Overheat (+54°C)',
    labelVi: 'Quá Nhiệt Trục Chính #2 (+54°C)',
    shortTagEn: 'Spindle +54°C',
    shortTagVi: 'Nhiệt +54°C',
    impactEn: 'Coolant flow drop -> thermal expansion & IR flare',
    impactVi: 'Sụt lưu lượng dầu mát -> giãn nở nhiệt & báo động IR',
  },
  {
    id: 'bearing-crack',
    code: 'FLT-VIB-388',
    labelEn: 'Bearing Inner-Race Micro-Crack (BPFI)',
    labelVi: 'Nứt Vi Mô Vòng Trong Bạc Đạn (BPFI)',
    shortTagEn: 'BPFI 388Hz',
    shortTagVi: 'Rung 388Hz',
    impactEn: 'ISO 10816 Zone D vibration + severe RUL collapse',
    impactVi: 'Rung động vùng D ISO 10816 + suy giảm mạnh tuổi thọ RUL',
  },
  {
    id: 'conveyor-jam',
    code: 'FLT-QA-109',
    labelEn: 'Conveyor Optical Jam',
    labelVi: 'Kẹt Phôi Cổng Thị Giác Băng Tải',
    shortTagEn: 'Optical Jam',
    shortTagVi: 'Kẹt Cổng QA',
    impactEn: 'Line halts, QA reject spike, OEE availability drops',
    impactVi: 'Dừng chuyền, tăng phế phẩm QA, giảm mạnh chỉ số OEE',
  },
  {
    id: 'grid-sag',
    code: 'FLT-PWR-3P',
    labelEn: '3-Phase Grid Harmonic Sag',
    labelVi: 'Sụt Áp Sóng Hài Lưới 3 Pha',
    shortTagEn: 'Grid 342V',
    shortTagVi: 'Sụt Áp 342V',
    impactEn: 'Servo derating, AGV speed yield, harmonic power waste',
    impactVi: 'Giảm công suất servo, AGV giảm tốc, tổn hao công suất',
  },
];
