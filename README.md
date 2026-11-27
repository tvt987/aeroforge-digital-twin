# AeroForge 3D Digital Twin v3.0 — Smart Factory SPC Quality Control, Cycle-Time Bottleneck Analyzer & `.NET 10` SCADA Monorepo

**Live Interactive 3D Digital Twin:** [https://tvt987.github.io/aeroforge-digital-twin/](https://tvt987.github.io/aeroforge-digital-twin/)  
**Architecture:** React 19 + TypeScript + Three.js WebGL + `.NET 10` Clean Architecture Minimal API + TimescaleDB + Eclipse Mosquitto (OPC-UA/MQTT) + Redis

AeroForge 3D Digital Twin v3.0 is a production-grade Industry 4.0 smart-factory CAD/SCADA workstation engineered in the **Precision Daylight German Industrial CAD** design system (`#EEF2F6` drafting paper, `#0B4F9E` blueprint cobalt, structured Left SCADA Module Rail with 6 live modules, and framed dark WebGL CAD viewport). It unifies real-time 6-axis CNC robotics, programmable ISO 6983 G-Code safety validation (`Z >= 120mm` table collision interlock), FLIR Ironbow thermal infrared rendering, ISO 10816-3 bearing vibration FFT + Weibull RUL predictive maintenance AI, live Downtime ROI OPEX modeling, Vietnam EVN 3-tier industrial solar/BESS optimization, **Six Sigma Statistical Process Control (`X-Bar & R` + `Cp/Cpk` + Western Electric/Nelson rules)**, and a **5-Station Theory-of-Constraints (TOC) Yamazumi Cycle-Time Bottleneck Simulator**.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Browser["Precision Daylight CAD / SCADA Workstation (React 19 + Three.js)"]
        UI["Left SCADA Rail (6 Live Modules) & Telemetry HUD"]
        Stage["Lazy FactoryTwinStage3D (WebGL + FLIR IR)"]
        GCodeUI["Lazy GCodeSequencerPanel (G00/G01/G04/M03/M05)"]
        MaintUI["Lazy PredictiveMaintenanceLab (FFT + Weibull + ROI)"]
        EnergyUI["Lazy EnergyCarbonPanel (EVN 3-Tier Solar/BESS)"]
        SpcUI["Lazy SpcQualityLab (X-Bar & R + Cp/Cpk + G10 Offset)"]
        TocUI["Lazy LineBalancingPanel (5-Station Yamazumi TOC)"]
        Engines["Pure Deterministic Engines (FK/IK, G-Code, FFT, EVN, SPC, TOC)"]
    end

    subgraph Edge["Nginx Reverse Proxy & Static CDN"]
        Nginx["nginx:1.27-alpine (Strict CSP + Gzip + /api proxy)"]
    end

    subgraph Backend[".NET 10 Clean Architecture SCADA Backend"]
        Api["AeroForge.Api (Minimal API :8080)"]
        Domain["AeroForge.Domain (Kinematics, G-Code, ISO 10816, EVN, SPC, TOC)"]
        Api --> Domain
    end

    subgraph Infra["Industrial Data & Edge Telemetry Plane"]
        MQTT["Eclipse Mosquitto (OPC-UA / MQTT :1883)"]
        TSDB[("TimescaleDB PG16 (250Hz Hypertables)")]
        Redis[("Redis 7 (Live SCADA Cache & Alert Dedup)")]
    end

    Browser --> Nginx
    Nginx --> Api
    Api --> TSDB
    Api --> Redis
    MQTT --> Api
```

---

## Core v3.0 Capabilities

### 1. Six Sigma Statistical Process Control (`X-Bar & R` Chart + `Cp / Cpk` Capability Lab)
- Models CNC optical inspection micron tolerances (**Target `25.000 mm ± 0.025 mm`**) across **30 live production batches** (`n = 5` samples/batch) with AIAG / ASTM E2587 subgroup constants (`A2 = 0.577`, `D4 = 2.114`, `d2 = 2.326`).
- Computes exact **Process Capability (`Cp`, `Cpk`, `Pp`, `Ppk`)**, **Sigma Level (`1σ–6σ`)**, **Expected DPMO**, **Yield %**, and **Western Electric / Nelson Out-of-Control Rules**:
  - `WE-1`: 1+ batch points exceeding `±3σ` (`UCL / LCL`)
  - `WE-2`: 8+ consecutive points on the same side of centerline (`X-Bar-Bar`)
  - `NELSON-3`: 6+ consecutive points monotonically drifting (progressive carbide flank tool wear)
- Interactive disturbance injectors (**Tool Wear Drift `+18 µm`** and **Spindle Thermal Expansion `+16 µm`**) drop `Cpk` from `1.69` -> `0.85`, light up Out-of-Control red dots on the interactive **SVG X-Bar & R Control Charts**, and enable 1-click **CNC Offset Auto-Compensation (`G10 L10 P01`)** restoring `Cpk = 1.69` (`>= 1.50`).

### 2. Production Line Cycle-Time Bottleneck & Theory-of-Constraints (TOC) Simulator
- Interactive 5-station factory line (**ST-01 CNC Milling -> ST-02 Deburring -> ST-03 Laser Marking -> ST-04 Optical QA -> ST-05 AGV Palletizing**) with adjustable cycle times (`12–65s`) and parallel robot cells (`1–3x`).
- Computes exact **Customer Takt Time**, **Bottleneck Station**, **Line Balancing Efficiency (LBE %)**, **Balance Delay %**, **Hourly Units**, and **Shift Revenue Capacity (VND & USD)**.
- Renders an interactive **SVG Yamazumi Cycle-Time Bar Chart** with shaded idle balance-loss zones, dashed Takt ceiling line, and 1-click **"Auto-Balance Bottleneck Station"** (lifting baseline LBE from `59.2%` -> `80.0%` and throughput from `69.2` -> `112.5 u/hr`).

### 3. Programmable 6-Axis CNC Waypoint / G-Code Path Sequencer
- Author, reorder, edit, export (`.nc` ISO 6983 listing), and execute multi-step 6-axis trajectories (`G00`, `G01`, `G04`, `M03`, `M05`) driving the live Three.js KR-60 robotic arm with a four-layer safety interlock (`Z >= 120mm` table collision guard, raw joint limits, pedestal singularity guard, and `G00` laser-off lock).

### 4. Predictive Maintenance AI, ISO 10816-3 FFT & Live Downtime ROI Simulator
- Real-time 0–2,500 Hz spectral harmonic decomposition (`1X`, `BPFO`, `BPFI`, `GMF`, `Resonance`) mapped to **ISO 10816-3 Zones A/B/C/D**, coupled **Palmgren-Miner + Arrhenius Weibull RUL**, automated `P1-CRITICAL` / `P2-HIGH` AI Work Orders with spare-parts BOM, and live OPEX Downtime ROI modeling.

### 5. Vietnam EVN 3-Tier Industrial Solar PV & LFP BESS Optimizer
- Simulates official Vietnam EVN medium-voltage 3-tier industrial tariffs (`Off-Peak 1,100` · `Normal 1,738` · `Peak 3,171 VND/kWh`), BESS peak-shaving dispatch, MONRE grid CO2e avoidance (`0.6766 kg/kWh`), EPC Capex, and payback period.

### 6. Real `.NET 10` Clean Architecture SCADA API (`backend/`)
| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | `GET` | SCADA service liveness, `.NET 10` runtime & v3.0.0 protocol version |
| `/api/v1/robot/validate-program` | `POST` | Validates 6-axis waypoint array or raw ISO 6983 G-Code script against joint limits & `Z >= 120mm` collision guard; returns TCP path, cycle time & listing |
| `/api/v1/diagnostics/vibration-rul` | `POST` | Classifies ISO 10816-3 zone, computes Weibull RUL & ROI estimate, auto-generates AI Work Orders for Zone C/D & thermal spikes |
| `/api/v1/energy/evn-optimize` | `POST` | Optimizes 24-hour rooftop solar + LFP BESS peak-shaving dispatch across Vietnam EVN 3-tier tariffs |
| `/api/v1/quality/spc-analyze` | `POST` | Computes Six Sigma `X-Bar & R` control limits (`UCL/LCL`), `Cp/Cpk/Pp/Ppk`, Sigma Level, Expected DPMO, Western Electric / Nelson rule violations & CNC `G10` offset |
| `/api/v1/factory/line-balance` | `POST` | Identifies TOC bottleneck station, Takt compliance, Yamazumi LBE %, hourly/shift revenue capacity & recommended station expansion |

Full OpenAPI 3.1 contract: [docs/openapi.yaml](./docs/openapi.yaml)

---

## Architecture Decision Records

- [ADR-001: Deterministic 6-Axis Analytical Kinematics & `Z >= 120mm` Safety Envelope Interlock](./docs/ADR-001-6Axis-Kinematics-Safety-Envelope.md)
- [ADR-002: ISO 10816-3 Broadband Vibration FFT, Weibull RUL Survival Math & Automated OPEX Work Orders](./docs/ADR-002-ISO10816-FFT-Predictive-AI.md)

---

## Local Development & Docker Production Stack

### Option A: Full-Stack Docker Compose (`web` + `api` + `timescaledb` + `mosquitto` + `redis`)
```bash
docker compose up --build -d
# Web SCADA UI (Nginx + Reverse Proxy): http://localhost:4383
# .NET 10 SCADA API Health:             http://localhost:8080/health
# Mosquitto OPC-UA / MQTT Broker:       mqtt://localhost:1883 (WS :9001)
# TimescaleDB (PostgreSQL 16):          localhost:5432 (db: aeroforge_scada)
# Redis 7 Cache:                        localhost:6379
```

### Option B: Native Frontend + `.NET 10` Backend
```bash
# 1. Frontend (Node 22+)
npm ci
npm test                 # 135 Vitest unit tests across 8 suites
npm run build            # TypeScript strict check + code-split Vite bundle
npm run preview          # Serve production bundle on http://127.0.0.1:4383

# 2. Backend (.NET 10 SDK)
dotnet test backend/AeroForge.sln          # 44 xUnit + WebApplicationFactory tests (0 warnings)
dotnet run --project backend/src/AeroForge.Api
```

---

## Verification & Bundle Benchmark Table

| Verification Gate | Result | Details |
|---|---|---|
| **Gate 1 — Frontend Vitest Suite** | **135 / 135 PASSED** | 8 test suites (`kinematics`, `factoryTwin`, `energyOptimizer`, `gcodeSequencerEngine`, `vietQrAndExport`, `comprehensiveSuite`, `spcQualityEngine`, `lineBalancingEngine`) |
| **Gate 2 — Production Vite Build** | **0 Errors** | Code-split: `index` `69.91 kB` (`19.74 kB` gz, `< 80 kB`), `engines` `28.89 kB`, lazy `SpcQualityLab` `31.63 kB`, lazy `LineBalancingPanel` `25.15 kB`, lazy `FactoryTwinStage3D` `22.46 kB`, `GCodeSequencerPanel` `17.82 kB`, `PredictiveMaintenanceLab` `29.50 kB`, `EnergyCarbonPanel` `11.71 kB`, `EnterpriseLicenseModal` `7.44 kB`, `react` `223.19 kB`, lazy `three` `476.39 kB` |
| **Gate 3 — `.NET 10` xUnit + Integration** | **44 / 44 PASSED** | `dotnet test backend/AeroForge.sln` (`-p:TreatWarningsAsErrors=true`) — `0` warnings, `0` errors (`WebApplicationFactory<Program>` HTTP + Domain parity across all 6 endpoints) |
| **Gate 4 — Playwright Headless E2E** | **100% PASSED** | Desktop `1440x900` & Mobile `390x844`: `0` console errors, `0` page errors, `0` failed requests, `0px` horizontal overflow; verified Strict CSP, 3D WebGL canvas, Tool-Wear Drift dropping `Cpk 1.69 -> 0.85` + `WE-1`/`WE-2`/`NELSON-3` alerts + Red OOC dots + 1-click CNC Offset Auto-Compensation restoring `Cpk 1.69`, and Yamazumi TOC Auto-Balance (`59.2% -> 80.0%` LBE, `112.5 u/hr`, `TAKT COMPLIANT`) |

---

## Repository Layout

```text
aeroforge-digital-twin/
├── src/
│   ├── components/          # Lazy SCADA panels (GCodeSequencerPanel, PredictiveMaintenanceLab, EnergyCarbonPanel, SpcQualityLab, LineBalancingPanel, EnterpriseLicenseModal)
│   ├── engines/             # Pure deterministic physics, G-Code sequencer, FFT/Weibull, EVN optimizer, Six Sigma SPC, TOC Line Balancing + 135 Vitest tests
│   ├── scene/               # Three.js WebGL industrial bay + FLIR Ironbow thermal shaders
│   └── data/                # Plant catalog, camera/IK presets, bilingual EN/VI dictionary
├── backend/
│   ├── AeroForge.sln
│   ├── Dockerfile           # Multi-stage .NET 10 ASP.NET runtime
│   ├── src/AeroForge.Domain/# Kinematics, G-Code Validator, ISO 10816/Weibull, EVN Optimizer, Six Sigma SPC Engine, TOC Line Balancing Engine
│   ├── src/AeroForge.Api/   # .NET 10 Minimal API + ProblemDetails + CORS (6 endpoints)
│   └── tests/AeroForge.Api.Tests/ # 44 xUnit + WebApplicationFactory integration tests
├── infra/
│   ├── mosquitto/           # OPC-UA / MQTT edge broker config
│   └── timescaledb/         # Hypertable DDL for 250Hz telemetry & CNC audit logs
├── docs/
│   ├── openapi.yaml         # OpenAPI 3.1.0 specification (v3.0.0)
│   ├── ADR-001-6Axis-Kinematics-Safety-Envelope.md
│   └── ADR-002-ISO10816-FFT-Predictive-AI.md
├── Dockerfile               # Multi-stage Node 22 -> Nginx 1.27 frontend image
├── nginx.conf               # Strict CSP, gzip, SPA fallback & /api reverse proxy
└── docker-compose.yml       # Full 5-service Industry 4.0 stack
```

---

Engineered by **Truong Van Tinh** — Solution Architect & Full-Stack `.NET` / Industry 4.0 Engineer ([github.com/tvt987](https://github.com/tvt987)).
