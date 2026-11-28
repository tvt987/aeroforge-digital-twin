# AeroForge 3D Digital Twin v4.0 — Smart Factory Weibull RUL, ISO 50001 BESS Peak-Shaving, Six Sigma SPC & `.NET 10` SCADA Monorepo

**Live Interactive 3D Digital Twin:** [https://tvt987.github.io/aeroforge-digital-twin/](https://tvt987.github.io/aeroforge-digital-twin/)  
**Architecture:** React 19 + TypeScript + Three.js WebGL + `.NET 10` Clean Architecture Minimal API + TimescaleDB + Eclipse Mosquitto (OPC-UA/MQTT) + Redis

AeroForge 3D Digital Twin **v4.0 Masterwork** is a production-grade Industry 4.0 smart-factory CAD/SCADA workstation engineered in the **Precision Daylight / Night Shift German Industrial CAD** design system (`#EEF2F6` drafting paper, `#0B4F9E` blueprint cobalt, structured Left SCADA Module Rail with **7 live modules**, and framed dark WebGL CAD viewport). It unifies real-time 6-axis CNC robotics, programmable ISO 6983 G-Code safety validation (`Z >= 120mm` table collision interlock), FLIR Ironbow thermal infrared rendering, ISO 10816-3 bearing vibration FFT + Weibull RUL predictive maintenance AI, live Downtime ROI OPEX modeling, Six Sigma Statistical Process Control (`X-Bar & R` + `Cp/Cpk` + Western Electric/Nelson rules), 5-Station Theory-of-Constraints (TOC) Yamazumi Cycle-Time Bottleneck Balancing, and the new **v4.0 Predictive Maintenance Weibull RUL (`MTBF / MTTR / t*`) & ISO 50001 EVN 3-Tier BESS Peak-Shaving Dispatch Studio** with full `.NET 10` backend parity.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Browser["Precision Daylight CAD / SCADA Workstation (React 19 + Three.js)"]
        UI["Left SCADA Rail (7 Live Modules) & Telemetry HUD"]
        Stage["Lazy FactoryTwinStage3D (WebGL + FLIR IR)"]
        GCodeUI["Lazy GCodeSequencerPanel (G00/G01/G04/M03/M05)"]
        MaintUI["Lazy PredictiveMaintenanceLab (FFT + Weibull + ROI)"]
        EnergyUI["Lazy EnergyCarbonPanel (EVN 3-Tier Solar/BESS)"]
        SpcUI["Lazy SpcQualityLab (X-Bar & R + Cp/Cpk + G10 Offset)"]
        TocUI["Lazy LineBalancingPanel (5-Station Yamazumi TOC)"]
        RelBessUI["Lazy ReliabilityEnergyLab (Weibull t* PM + ISO 50001 BESS)"]
        Engines["Pure Deterministic Engines (FK/IK, G-Code, FFT, EVN, SPC, TOC, Weibull/BESS)"]
    end

    subgraph Edge["Nginx Reverse Proxy & Static CDN"]
        Nginx["nginx:1.27-alpine (Strict CSP + Gzip + /api proxy)"]
    end

    subgraph Backend[".NET 10 Clean Architecture SCADA Backend"]
        Api["AeroForge.Api (Minimal API :8080, 8 Routes)"]
        Domain["AeroForge.Domain (Kinematics, G-Code, ISO 10816, EVN, SPC, TOC, Weibull, ISO 50001 BESS)"]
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

## Core v4.0 Masterwork Capabilities

### 1. Predictive Maintenance Weibull RUL (`MTBF / MTTR / t*`) & Optimal PM Interval Analyzer (`MOD-07A`)
- Selectable critical factory assets (**CNC-01 Spindle Bearing**, **Robot-6A Harmonic Drive**, **Hydraulic Servo Press**, **Optical QA Laser Module**) with interactive controls for Operating Hours `t`, Weibull Shape (`β: 1.0–4.0`), Characteristic Life (`η` hours), Unplanned Downtime Cost (`$/hr`), and Planned PM Cost (`$`).
- Exact analytical + numerical reliability math shared identically between TypeScript (`src/engines/reliabilityEnergyEngine.ts`) and `.NET 10` (`AeroForge.Domain.Reliability.WeibullMaintenanceEngine`):
  - **Weibull Survival Probability**: `R(t) = exp(-(t/η)^β)` with exact boundaries `R(0) = 1.0` and `R(η) = e^-1`
  - **Instantaneous Hazard Rate**: `h(t) = (β/η)(t/η)^(β-1)` (constant for `β = 1`, strictly growing in wear-out regime `β > 1`)
  - **Exact Weibull MTBF**: `η · Γ(1 + 1/β)` via high-precision Lanczos Gamma approximation
  - **Conditional Median RUL (`B50`)**: `η · [(t/η)^β + ln(2)]^(1/β) - t`
  - **Barlow-Hunter Optimal PM Replacement Interval `t*`**: Minimizes expected maintenance cost per operating hour `C(T) = [C_pm·R(T) + C_fail·(1 - R(T))] / ∫₀ᵀ R(u) du` via Composite Simpson integration + Golden-Section refinement, outputting **Annual Avoided Downtime Savings (`USD & VNĐ`)**
- Interactive inline **SVG Dual Curve** overlaying Weibull Survival `R(t)` (`0–100%`) with the Expected Maintenance Cost/hr U-Curve pinpointing the exact optimal `t*` PM window.

### 2. ISO 50001 24-Hour EVN 3-Tier Industrial Tariff & BESS Peak-Shaving Optimizer (`MOD-07B`)
- Interactive controls for **Factory Peak Load (`200–2,000 kW`)**, **Rooftop Solar PV (`0–1,000 kWp`)**, **LFP BESS Storage (`0–2,000 kWh`)**, and **Round-Trip Efficiency (`85%–95%`)**.
- Deterministic 2-cycle steady-state solar-aware dispatch engine charging BESS during **EVN Off-Peak (`22:00–04:00`, `1,146 VNĐ/kWh`)** + free daytime solar surplus and discharging with water-filling pacing during **EVN Super-Peak (`09:30–11:30` & `17:00–20:00`, `3,171 VNĐ/kWh`)** while strictly guaranteeing:
  - Per-hour & 24-hour energy balance conservation (`residual < 0.001 kWh`)
  - Strict LFP State-of-Charge safety envelope `[10% .. 100%]`
  - Positive monthly EVN bill savings (`VNĐ & %`), Peak Demand Shaving (`kW`), Annual Scope-2 `CO₂e` Avoided (`tonnes`), and standalone BESS + combined Microgrid CapEx Payback (`Years`)
- Interactive **24-Hour Stacked SVG Profile** combining Net EVN Grid, Solar Self-Consumption, BESS Peak-Shaving Discharge, BESS Charging, Baseline Load envelope, and secondary-axis **SoC %** curve.

### 3. Six Sigma Statistical Process Control (`X-Bar & R` Chart + `Cp / Cpk` Capability Lab)
- Models CNC optical inspection micron tolerances (**Target `25.000 mm ± 0.025 mm`**) across **30 live production batches** (`n = 5` samples/batch) with AIAG / ASTM E2587 subgroup constants, `Cp/Cpk/Pp/Ppk`, Sigma Level, Expected DPMO, Western Electric / Nelson rule detection (`WE-1`, `WE-2`, `NELSON-3`), and 1-click CNC `G10` auto-compensation.

### 4. Production Line Cycle-Time Bottleneck & Theory-of-Constraints (TOC) Simulator
- Interactive 5-station Yamazumi factory line balancing (`ST-01 CNC Milling` through `ST-05 AGV Palletizing`) with Customer Takt Time ceiling, idle balance-loss shading, and 1-click bottleneck auto-balancing (`59.2% -> 80.0%` LBE).

### 5. Programmable 6-Axis CNC Waypoint / G-Code Sequencer & 3D WebGL Digital Twin
- Live Three.js KR-60 robotic arm, FLIR Ironbow thermal infrared rendering, ISO 6983 G-Code path sequencer with 4-layer safety interlock (`Z >= 120mm` table collision guard), and ISO 10816-3 FFT vibration diagnostics with automated AI work orders.

### 6. Real `.NET 10` Clean Architecture SCADA API (`backend/`)
| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | `GET` | SCADA service liveness, `.NET 10` runtime & `v4.0.0` protocol version |
| `/api/v1/robot/validate-program` | `POST` | Validates 6-axis waypoint array or raw ISO 6983 G-Code script against joint limits & `Z >= 120mm` collision guard |
| `/api/v1/diagnostics/vibration-rul` | `POST` | Classifies ISO 10816-3 zone, computes Weibull RUL & ROI estimate, auto-generates AI Work Orders |
| `/api/v1/energy/evn-optimize` | `POST` | Legacy v2/v3 EVN 3-tier rooftop solar + BESS dispatch optimizer |
| `/api/v1/energy/bess-optimize` | `POST` | **v4.0** ISO 50001 24-hour EVN 3-tier tariff (`1,146 / 1,738 / 3,171 VNĐ`) & BESS peak-shaving dispatch optimizer (with optional embedded Weibull PM dossier) |
| `/api/v1/reliability/weibull-pm` | `POST` | **v4.0** Weibull asset survival `R(t)`, hazard rate `h(t)`, MTBF/MTTR, conditional median RUL, optimal `t*` PM window & annual avoided downtime savings |
| `/api/v1/quality/spc-analyze` | `POST` | Six Sigma `X-Bar & R` control limits, `Cp/Cpk`, Sigma Level, DPMO, Western Electric / Nelson violations & CNC `G10` offset |
| `/api/v1/factory/line-balance` | `POST` | TOC bottleneck station, Takt compliance, Yamazumi LBE %, shift revenue capacity & station expansion advisor |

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
npm test                 # 164 Vitest unit tests across 9 suites
npm run build            # TypeScript strict check + code-split Vite bundle
npm run preview          # Serve production bundle on http://127.0.0.1:4383

# 2. Backend (.NET 10 SDK)
dotnet test backend/AeroForge.sln -p:TreatWarningsAsErrors=true   # 69 xUnit + WebApplicationFactory tests (0 warnings)
dotnet run --project backend/src/AeroForge.Api
```

---

## Verification & Bundle Benchmark Table (v4.0)

| Verification Gate | Result | Details |
|---|---|---|
| **Gate 1 — Frontend Vitest Suite** | **164 / 164 PASSED** | 9 test suites including 29 new v4.0 tests in `reliabilityEnergyEngine.test.ts` (Weibull `R(0)=1`, `R(η)=e^-1`, hazard growth `β>1`, optimal `t*` cost minimization, 24h energy balance conservation, BESS SoC bounds `[10%..100%]`, peak-shaving savings) |
| **Gate 2 — Production Vite Build** | **0 Errors** | Code-split: main entry `index` **`71.25 kB`** (`20.06 kB` gz, well under `< 85 kB`), lazy `ReliabilityEnergyLab` **`52.54 kB`** (`13.51 kB` gz), `SpcQualityLab` `31.63 kB`, `PredictiveMaintenanceLab` `29.50 kB`, `engines` `28.89 kB`, `LineBalancingPanel` `25.15 kB`, `FactoryTwinStage3D` `22.46 kB`, `react` `223.19 kB`, lazy `three` `476.39 kB` |
| **Gate 3 — `.NET 10` xUnit + Integration** | **69 / 69 PASSED** | `dotnet test backend/AeroForge.sln -p:TreatWarningsAsErrors=true` — `0` warnings, `0` errors (+25 new v4.0 domain & `WebApplicationFactory<Program>` tests across `/api/v1/energy/bess-optimize` and `/api/v1/reliability/weibull-pm`) |
| **Gate 4 — Playwright Headless E2E** | **100% PASSED** | Desktop `1440x900` & Mobile `390x844` (Daylight + Night Shift + EN/VI): `0` console errors, `0` page errors, `0` failed requests, `0px` horizontal overflow; Strict CSP & `Referrer-Policy` intact; verified live Weibull asset switching, `OVERDUE PM` state transition, dual SVG curves, ISO 50001 BESS slider updates, stacked 24h SoC SVG (`R(t)=93.4%`, `t*=3,256 h`, `$8,211/yr`, `221.0M VND/mo`, `-181.0 kW` peak cut, `738.4 tCO2e/yr`, `0.000 kWh` balance residual) |

---

## Repository Layout

```text
aeroforge-digital-twin/
├── src/
│   ├── components/          # Lazy SCADA panels (GCodeSequencerPanel, PredictiveMaintenanceLab, EnergyCarbonPanel, SpcQualityLab, LineBalancingPanel, ReliabilityEnergyLab, EnterpriseLicenseModal)
│   ├── engines/             # Pure deterministic physics, G-Code sequencer, FFT/Weibull, EVN optimizer, Six Sigma SPC, TOC Line Balancing, Weibull PM & ISO 50001 BESS + 164 Vitest tests
│   ├── scene/               # Three.js WebGL industrial bay + FLIR Ironbow thermal shaders
│   └── data/                # Plant catalog, camera/IK presets, bilingual EN/VI dictionary
├── backend/
│   ├── AeroForge.sln
│   ├── Dockerfile           # Multi-stage .NET 10 ASP.NET runtime
│   ├── src/AeroForge.Domain/# Kinematics, G-Code Validator, ISO 10816/Weibull, EVN Optimizer, Six Sigma SPC, TOC Line Balancing, Weibull PM Engine, ISO 50001 BESS Optimizer
│   ├── src/AeroForge.Api/   # .NET 10 Minimal API + DI + ProblemDetails + CORS (8 endpoints)
│   └── tests/AeroForge.Api.Tests/ # 69 xUnit + WebApplicationFactory integration tests (TreatWarningsAsErrors=true)
├── infra/
│   ├── mosquitto/           # OPC-UA / MQTT edge broker config
│   └── timescaledb/         # Hypertable DDL for 250Hz telemetry & CNC audit logs
├── docs/
│   ├── openapi.yaml         # OpenAPI 3.1.0 specification (v4.0.0, 8 routes)
│   ├── ADR-001-6Axis-Kinematics-Safety-Envelope.md
│   └── ADR-002-ISO10816-FFT-Predictive-AI.md
├── Dockerfile               # Multi-stage Node 22 -> Nginx 1.27 frontend image
├── nginx.conf               # Strict CSP, gzip, SPA fallback & /api reverse proxy
└── docker-compose.yml       # Full 5-service Industry 4.0 stack
```

---

Engineered by **Truong Van Tinh** — Solution Architect & Full-Stack `.NET` / Industry 4.0 Engineer ([github.com/tvt987](https://github.com/tvt987)).
