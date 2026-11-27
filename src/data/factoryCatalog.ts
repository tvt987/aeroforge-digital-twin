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
    labelEn: 'Overview Iso',
    labelVi: 'Toàn Cảnh Iso',
    position: [5.4, 4.4, 6.9],
    target: [0.05, 1.3, 0.55],
  },
  {
    id: 'robot-cell',
    labelEn: '6-Axis Robot Cell',
    labelVi: 'Cụm Robot 6 Trục',
    position: [3.1, 2.65, 3.3],
    target: [0.2, 1.45, -0.1],
  },
  {
    id: 'optical-qa',
    labelEn: 'Optical QA Gate',
    labelVi: 'Cổng Thị Giác QA',
    position: [5.2, 2.35, 4.8],
    target: [3.0, 1.25, 1.85],
  },
  {
    id: 'thermal-cam',
    labelEn: 'Thermal Cam',
    labelVi: 'Camera Nhiệt IR',
    position: [-4.8, 3.5, 5.4],
    target: [-1.1, 1.45, -0.5],
    autoThermal: true,
  },
  {
    id: 'cad-top',
    labelEn: 'Top CAD Blueprint',
    labelVi: 'Bản Vẽ CAD Đỉnh',
    position: [0.2, 12.2, 0.8],
    target: [0.2, 0.4, 0.5],
  },
  {
    id: 'agv-corridor',
    labelEn: 'AGV Corridor',
    labelVi: 'Hành Lang AGV',
    position: [-5.8, 3.0, 6.8],
    target: [-0.8, 0.85, 3.6],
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
    labelEn: 'Pick Conveyor',
    labelVi: 'Gắp Băng Tải',
    targetMm: { x: 640, y: 760, z: 740 },
    toolPitchDeg: 175,
    j5Deg: 15,
    gripper: 22,
    isWelding: false,
  },
  {
    id: 'weld-jig',
    labelEn: 'Weld Jig',
    labelVi: 'Hàn Laser Đồ Gá',
    targetMm: { x: 980, y: 840, z: -260 },
    toolPitchDeg: 158,
    j5Deg: -35,
    gripper: 10,
    isWelding: true,
  },
  {
    id: 'park-home',
    labelEn: 'Park Home',
    labelVi: 'Về Gốc Home',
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
    shortTagEn: '+54°C Thermal Spike',
    shortTagVi: 'Tăng Nhiệt +54°C',
    impactEn: 'Coolant flow drop -> thermal expansion & IR flare',
    impactVi: 'Sụt lưu lượng dầu mát -> giãn nở nhiệt & báo động IR',
  },
  {
    id: 'bearing-crack',
    code: 'FLT-VIB-388',
    labelEn: 'Bearing Inner-Race Micro-Crack (BPFI)',
    labelVi: 'Nứt Vi Mô Vòng Trong Bạc Đạn (BPFI)',
    shortTagEn: 'BPFI 388Hz Spike',
    shortTagVi: 'Đỉnh Rung BPFI 388Hz',
    impactEn: 'ISO 10816 Zone D vibration + severe RUL collapse',
    impactVi: 'Rung động vùng D ISO 10816 + suy giảm mạnh tuổi thọ RUL',
  },
  {
    id: 'conveyor-jam',
    code: 'FLT-QA-109',
    labelEn: 'Conveyor Optical Jam',
    labelVi: 'Kẹt Phôi Cổng Thị Giác Băng Tải',
    shortTagEn: 'Optical Gate Halt',
    shortTagVi: 'Dừng Cổng Quang QA',
    impactEn: 'Line halts, QA reject spike, OEE availability drops',
    impactVi: 'Dừng chuyền, tăng phế phẩm QA, giảm mạnh chỉ số OEE',
  },
  {
    id: 'grid-sag',
    code: 'FLT-PWR-3P',
    labelEn: '3-Phase Grid Harmonic Sag',
    labelVi: 'Sụt Áp Sóng Hài Lưới 3 Pha',
    shortTagEn: '342V / THD 9.4%',
    shortTagVi: '342V / Sóng Hài 9.4%',
    impactEn: 'Servo derating, AGV speed yield, harmonic power waste',
    impactVi: 'Giảm công suất servo, AGV giảm tốc, tổn hao công suất',
  },
];
