# ADR-002: ISO 10816-3 Broadband Vibration FFT, Weibull RUL Survival Math & Automated OPEX Work Orders

- **Status:** Accepted
- **Date:** 2026-11-28
- **Author:** Truong Van Tinh (Principal Solution Architect)
- **Scope:** `src/engines/factoryTwin.ts`, `src/engines/gcodeSequencerEngine.ts`, `backend/src/AeroForge.Domain/Diagnostics/VibrationDiagnosticsEngine.cs`, `infra/timescaledb/init.sql`

---

## 1. Context & Problem Statement

Unplanned CNC spindle bearing seizures in high-utilization aerospace and automotive factories in Southern Vietnam (HCMC / Binh Duong / Dong Nai) cost **48M VND/hour (~$1,890/hr)** in lost line throughput plus **165M+ VND** in spindle shaft regrinding and scrapped billets. Traditional threshold-only SCADA alarms trigger too late (only after total thermal runaway) or flood maintenance crews with unactionable alerts lacking spare-parts BOMs and financial prioritization.

We require a unified predictive diagnostics architecture across the browser digital twin and `.NET 10` backend that:
1. Maps broadband RMS vibration velocity (`mm/s`) strictly to **ISO 10816-3 Group 2/3** zones (`A`, `B`, `C`, `D`).
2. Decomposes rotating machinery faults into deterministic bearing/gearbox spectral harmonics (`1X 30Hz`, `BPFO 242Hz`, `BPFI 388Hz`, `GMF 960Hz`, `Resonance 1680Hz`).
3. Translates physical degradation into **Remaining Useful Life (RUL hours)**, **30-day conditional failure probability**, **automated spare-parts BOM Work Orders**, and **CFO-ready VND/USD Downtime ROI**.

---

## 2. Decision

### 2.1 ISO 10816-3 Zone Classification
Broadband RMS vibration velocity (`mm/s`) is classified into four standardized severity zones:
- **Zone A (`<= 1.8 mm/s`)**: Newly commissioned / nominal asset -> zero work orders.
- **Zone B (`1.8 – 4.5 mm/s`)**: Satisfactory for unrestricted long-term operation.
- **Zone C (`4.5 – 11.2 mm/s`)**: Unsatisfactory / restricted -> triggers `P2-HIGH` preventive alignment & lubrication work order (`WO-AF-2026-312`).
- **Zone D (`> 11.2 mm/s`)**: Unacceptable / imminent mechanical damage -> triggers `P1-CRITICAL` cartridge swap work order (`WO-AF-2026-388`) with paired **SKF-7014-CD-P4A** ceramic bearing BOM.

### 2.2 Coupled Palmgren-Miner + Arrhenius Weibull RUL Model
Rather than naive linear remaining-life heuristics, asset reliability follows a 2-parameter **Weibull wear-out distribution** (`beta = 2.35 > 1`, `eta_nominal = 9,600h`):

$$
R(t) = \exp\left(-\left(\frac{t}{\eta_{\text{eff}}}\right)^{\beta}\right), \qquad \eta_{\text{eff}} = \max\left(180,\ \frac{\eta_0}{M_{\text{stress}}}\right)
$$

Where the composite stress multiplier couples mechanical vibration fatigue (Palmgren-Miner power law) and lubricant viscosity degradation (Arrhenius doubling rule per $+22^\circ\text{C}$ above $60^\circ\text{C}$ baseline):

$$
M_{\text{stress}} = \left(\max\left(1,\frac{v_{\text{RMS}}}{1.45}\right)\right)^{1.38} \cdot 2^{\max(0, T_{\text{spindle}} - 60)/22} + \Delta_{\text{fault}}
$$

Conditional 30-day (`720h`) failure probability is evaluated analytically via $P_{\text{fail},30d} = 1 - R(t_{\text{now}} + 720) / R(t_{\text{now}})$.

### 2.3 Live Telemetry-to-OPEX Financial Coupling & Time-Series Storage
- **ROI Coupling**: The Predictive Maintenance Downtime ROI Simulator derives a live `riskMultiplier` directly from the active ISO 10816 zone, 30-day Weibull failure risk, and spindle thermal excursion. Injecting `Bearing Crack (BPFI 388Hz)` immediately elevates reactive breakdown exposure and recalculates avoided downtime hours and annual VND/USD OPEX savings in real time.
- **Storage Topology (`docker-compose.yml`)**:
  - **Eclipse Mosquitto (MQTT / OPC-UA PubSub)**: Ingests 250 Hz accelerometer & PLC sensor streams without blocking the REST API.
  - **TimescaleDB (`PostgreSQL 16 + timescaledb`)**: Stores `spindle_telemetry` as a time-partitioned hypertable indexed on `(asset_code, recorded_at DESC)` for sub-20ms historical FFT trend queries, alongside `cnc_program_audit` records.
  - **Redis 7**: Caches latest-value SCADA snapshots and deduplicates P1-CRITICAL work-order webhook alerts (Zalo / Microsoft Teams / ERP CMMS) within configurable cooldown windows.

---

## 3. Consequences & Trade-Offs

### Positive
- **Explainable Industrial AI**: Reliability engineers can audit every RUL drop back to concrete physics (RMS velocity, BPFI harmonic amplitude, spindle temperature) rather than opaque black-box ML scores.
- **Executive Financial Traceability**: Directly ties vibration sensors to avoided downtime hours, BOM costs (`15.55M VND` bearing kit vs `165M VND` spindle rebuild), and sensor capex payback months.
- **Zero External Inference Cost**: Deterministic analytical computation runs at zero GPU/LLM API cost both in edge browsers and `.NET 10` containers.

### Negative / Mitigations
- **Asset-Specific Weibull Calibration**: Fixed baseline constants (`beta = 2.35`, `eta_0 = 9,600h`) represent high-speed CNC angular-contact ceramic bearings; deploying to heavy press-shop or turbine assets requires loading per-asset Weibull parameters from TimescaleDB configuration tables.
- **Real FFT Windowing at Edge**: In production PLC deployments, raw 5,120 Hz triaxial accelerometer samples undergo Hann-windowed FFT on the industrial edge gateway prior to publishing compressed spectral peaks over MQTT to avoid saturating plant LAN bandwidth.
