# AeroForge 3D Digital Twin v2.0 — Industry 4.0 Full-Stack `.NET 10` SCADA Monorepo

**Live Interactive 3D Digital Twin:** [https://tvt987.github.io/aeroforge-digital-twin/](https://tvt987.github.io/aeroforge-digital-twin/)  
**Architecture:** React 19 + TypeScript + Three.js WebGL + `.NET 10` Clean Architecture Minimal API + TimescaleDB + Eclipse Mosquitto (OPC-UA/MQTT) + Redis

AeroForge 3D Digital Twin v2.0 is a production-grade Industry 4.0 smart-factory CAD/SCADA workstation engineered in the **Precision Daylight German Industrial CAD** design system (`#EEF2F6` drafting paper, `#0B4F9E` blueprint cobalt, structured Left SCADA Module Rail, and framed dark WebGL CAD viewport). It unifies real-time 6-axis CNC robotics, programmable ISO 6983 G-Code safety validation (`Z >= 120mm` table collision interlock), FLIR Ironbow thermal infrared rendering, ISO 10816-3 bearing vibration FFT + Weibull RUL predictive maintenance AI, live Downtime ROI OPEX modeling, and Vietnam EVN 3-tier industrial solar/BESS optimization.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Browser["Precision Daylight CAD / SCADA Workstation (React 19 + Three.js)"]
        UI["Left SCADA Rail & Telemetry HUD"]
        Stage["Lazy FactoryTwinStage3D (WebGL + FLIR IR)"]
        GCodeUI["Lazy GCodeSequencerPanel (G00/G01/G04/M03/M05)"]
        MaintUI["Lazy PredictiveMaintenanceLab (FFT + Weibull + ROI)"]
        EnergyUI["Lazy EnergyCarbonPanel (EVN 3-Tier Solar/BESS)"]
        Engines["Pure Deterministic Engines (FK/IK, G-Code, FFT, EVN)"]
    end

    subgraph Edge["Nginx Reverse Proxy & Static CDN"]
        Nginx["nginx:1.27-alpine (Strict CSP + Gzip + /api proxy)"]
    end

    subgraph Backend[".NET 10 Clean Architecture SCADA Backend"]
        Api["AeroForge.Api (Minimal API :8080)"]
        Domain["AeroForge.Domain (Kinematics, G-Code Guard, ISO 10816, EVN)"]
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

## Core v2.0 Capabilities

### 1. Programmable 6-Axis CNC Waypoint / G-Code Path Sequencer
- Author, reorder, edit, export (`.nc` ISO 6983 listing), and execute multi-step 6-axis trajectories (`G00` Rapid, `G01` Linear Weld, `G04` Dwell Inspect, `M03` Laser On, `M05` Laser Off) driving the live Three.js KR-60 robotic arm smoothly in real time.
- **Four-Layer Safety Interlock** mirrored identically in TypeScript (`src/engines/gcodeSequencerEngine.ts`) and `.NET 10` (`GCodeProgramValidator.cs`):
  - Raw joint hardware limits (`J1..J5`, Gripper)
  - Worktable collision guard (`Z >= 120mm` minimum vertical clearance)
  - Inner pedestal singularity guard (`R >= 180mm`) & outer spherical reach (`<= 1,641mm`)
  - Hardware rapid-move laser-off interlock (`G00` forces laser OFF)

### 2. Predictive Maintenance AI, ISO 10816-3 FFT & Live Downtime ROI Simulator
- Real-time 0–2,500 Hz spectral harmonic decomposition (`1X 30Hz`, `BPFO 242Hz`, `BPFI 388Hz`, `GMF 960Hz`, `Resonance 1,680Hz`) mapped to **ISO 10816-3 Zones A/B/C/D**.
- Coupled **Palmgren-Miner + Arrhenius Weibull RUL** reliability survival curve $R(t) = \exp(-(t/\eta_{\text{eff}})^\beta)$ generating automated `P1-CRITICAL` / `P2-HIGH` AI Work Orders with spare-parts BOM (`SKF-7014-CD-P4A`, coolant solenoid valves, optical sensors).
- **Downtime ROI Simulator**: Directly linked to live ISO 10816 zone & Weibull 30-day failure risk, quantifying avoided unplanned downtime hours, planned SKF bearing kit vs reactive spindle rebuild cost, and annual factory OPEX savings in both **VND and USD**.

### 3. Vietnam EVN 3-Tier Industrial Solar PV & LFP BESS Optimizer
- Simulates official Vietnam EVN medium-voltage 3-tier industrial tariffs (`Off-Peak 1,100` · `Normal 1,738` · `Peak 3,171 VND/kWh`), BESS peak-shaving dispatch, MONRE grid CO2e avoidance (`0.6766 kg/kWh`), EPC Capex, and payback period.

### 4. Real `.NET 10` Clean Architecture SCADA API (`backend/`)
| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | `GET` | SCADA service liveness, `.NET 10` runtime & protocol version |
| `/api/v1/robot/validate-program` | `POST` | Validates 6-axis waypoint array or raw ISO 6983 G-Code script against joint limits & `Z >= 120mm` collision guard; returns TCP path, cycle time & listing |
| `/api/v1/diagnostics/vibration-rul` | `POST` | Classifies ISO 10816-3 zone, computes Weibull RUL & ROI estimate, auto-generates AI Work Orders for Zone C/D & thermal spikes |
| `/api/v1/energy/evn-optimize` | `POST` | Optimizes 24-hour rooftop solar + LFP BESS peak-shaving dispatch across Vietnam EVN 3-tier tariffs |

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
npm test                 # 105 Vitest unit tests
npm run build            # TypeScript strict check + code-split Vite bundle
npm run preview          # Serve production bundle on http://127.0.0.1:4383

# 2. Backend (.NET 10 SDK)
dotnet test backend/AeroForge.sln          # 28 xUnit + WebApplicationFactory tests
dotnet run --project backend/src/AeroForge.Api
```

---

## Verification & Bundle Benchmark Table

| Verification Gate | Result | Details |
|---|---|---|
| **Gate 1 — Frontend Vitest Suite** | **105 / 105 PASSED** | 6 test suites (`kinematics`, `factoryTwin`, `energyOptimizer`, `gcodeSequencerEngine`, `vietQrAndExport`, `comprehensiveSuite`) |
| **Gate 2 — Production Vite Build** | **0 Errors (2.38s)** | Code-split: `index` `67.59 kB` (`19.09 kB` gz), `engines` `28.89 kB`, lazy `FactoryTwinStage3D` `22.46 kB`, `GCodeSequencerPanel` `17.82 kB`, `PredictiveMaintenanceLab` `29.50 kB`, `EnergyCarbonPanel` `11.71 kB`, `EnterpriseLicenseModal` `7.44 kB`, `react` `223.19 kB`, `three` `476.39 kB` |
| **Gate 3 — `.NET 10` xUnit + Integration** | **28 / 28 PASSED** | `dotnet test backend/AeroForge.sln` — `0` warnings, `0` errors (`WebApplicationFactory<Program>` HTTP + Domain parity tests) |
| **Gate 4 — Playwright Headless E2E** | **100% PASSED** | Desktop `1440x900` & Mobile `390x844`: `0` console errors, `0` page errors, `0` failed requests, `0px` horizontal overflow; verified Daylight CAD layout, 3D WebGL canvas, G-Code live playback & `Z < 120mm` collision lock, and Bearing Crack Zone D ROI escalation |

---

## Repository Layout

```text
aeroforge-digital-twin/
├── src/
│   ├── components/          # Lazy SCADA panels (GCodeSequencerPanel, PredictiveMaintenanceLab, EnergyCarbonPanel, EnterpriseLicenseModal)
│   ├── engines/             # Pure deterministic physics, G-Code sequencer, FFT/Weibull, EVN optimizer + 105 Vitest tests
│   ├── scene/               # Three.js WebGL industrial bay + FLIR Ironbow thermal shaders
│   └── data/                # Plant catalog, camera/IK presets, bilingual EN/VI dictionary
├── backend/
│   ├── AeroForge.sln
│   ├── Dockerfile           # Multi-stage .NET 10 ASP.NET runtime
│   ├── src/AeroForge.Domain/# Kinematics, G-Code Validator, ISO 10816/Weibull, EVN Optimizer
│   ├── src/AeroForge.Api/   # .NET 10 Minimal API + ProblemDetails + CORS
│   └── tests/AeroForge.Api.Tests/ # 28 xUnit + WebApplicationFactory integration tests
├── infra/
│   ├── mosquitto/           # OPC-UA / MQTT edge broker config
│   └── timescaledb/         # Hypertable DDL for 250Hz telemetry & CNC audit logs
├── docs/
│   ├── openapi.yaml         # OpenAPI 3.1.0 specification
│   ├── ADR-001-6Axis-Kinematics-Safety-Envelope.md
│   └── ADR-002-ISO10816-FFT-Predictive-AI.md
├── Dockerfile               # Multi-stage Node 22 -> Nginx 1.27 frontend image
├── nginx.conf               # Strict CSP, gzip, SPA fallback & /api reverse proxy
└── docker-compose.yml       # Full 5-service Industry 4.0 stack
```

---

Engineered by **Truong Van Tinh** — Solution Architect & Full-Stack `.NET` / Industry 4.0 Engineer ([github.com/tvt987](https://github.com/tvt987)).
