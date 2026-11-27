-- AeroForge 3D Digital Twin v2.0 — TimescaleDB Hypertable Schema (250Hz OPC-UA Telemetry)
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS spindle_telemetry (
    recorded_at        TIMESTAMPTZ      NOT NULL,
    plant_id           TEXT             NOT NULL,
    asset_code         TEXT             NOT NULL,
    rms_velocity_mm_s  DOUBLE PRECISION NOT NULL,
    bpfi_amp_mm_s      DOUBLE PRECISION NOT NULL,
    spindle_temp_c     DOUBLE PRECISION NOT NULL,
    iso_10816_zone     CHAR(1)          NOT NULL,
    weibull_rul_hours  INTEGER          NOT NULL,
    oee_pct            DOUBLE PRECISION NOT NULL
);

SELECT create_hypertable('spindle_telemetry', 'recorded_at', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_spindle_asset_time
    ON spindle_telemetry (asset_code, recorded_at DESC);

CREATE TABLE IF NOT EXISTS cnc_program_audit (
    audit_id            UUID             PRIMARY KEY,
    executed_at         TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    cell_id             TEXT             NOT NULL,
    waypoint_count      INTEGER          NOT NULL,
    total_cycle_sec     DOUBLE PRECISION NOT NULL,
    min_clearance_z_mm  DOUBLE PRECISION NOT NULL,
    safe_to_execute     BOOLEAN          NOT NULL,
    gcode_listing       TEXT             NOT NULL
);
