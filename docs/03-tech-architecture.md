# 03. Công Nghệ Bên Trong / Tech Stack & Architecture — AeroForge 3D Digital Twin

## 1. Bảng Công Nghệ Chuẩn Xác Từ Mã Nguồn (Verified Technology Stack)

**Tiếng Việt & English:** Toàn bộ phiên bản dưới đây được đối chiếu trực tiếp từ `package.json`, `backend/src/AeroForge.Api/AeroForge.Api.csproj`, `docker-compose.yml` và `nginx.conf`.

| Tầng (Layer) | Công Nghệ & Phiên Bản (Exact Stack & Versions) | Vai Trò Kiến Trúc (Architectural Role) |
| :--- | :--- | :--- |
| **UI & Framework** | `React 19.2.0`, `React DOM 19.2.0`, `TypeScript 5.8.3` (`strict: true`) | Trạm điều khiển CAD/SCADA song ngữ EN/VI, `useDeferredValue`, `startTransition`, `React.lazy`. |
| **3D Graphics** | `Three.js 0.174.0` (`WebGL2`), 7 Procedural PBR Stacks, 7+ Custom GLSL Shaders | Sân khấu nhà máy 3D thời gian thực, FLIR Ironbow IR, mặt cắt CNC, nhân sự Living World. |
| **Styling & Build** | `Tailwind CSS 4.1.4` (`@tailwindcss/vite`), `Vite 6.3.5`, `@vitejs/plugin-react 4.4.1` | Hệ biến CSS token (`dark` Graphite-Amber & `light` Daylight CAD), chia chunk `manualChunks`. |
| **Testing (Frontend)** | `Vitest 3.1.2` (`13` suites, `229+` tests), `qrcode 1.5.4` (VietQR EMVCo) | Kiểm thử đơn vị vật lý, động học, A*, SPC, TOC, Weibull/BESS, Living World & Docs integrity. |
| **Backend API** | `.NET 10.0` (`net10.0`) ASP.NET Core Minimal API + Clean Architecture (`AeroForge.Api`, `AeroForge.Domain`) | 9 HTTP routes (`/health` + 8 `/api/v1/*`), `ProblemDetails` RFC 7807, OpenAPI 3.1 (`docs/openapi.yaml`), `TreatWarningsAsErrors=true`. |
| **Backend Testing** | `xUnit` + `WebApplicationFactory<Program>` (`69` tests in `AeroForge.Api.Tests`) | Kiểm thử tích hợp HTTP và đối chiếu đồng nhất số học (golden vectors) với Frontend TypeScript. |
| **Industrial Infra** | `Nginx` (CSP + Gzip + `/api` proxy), `TimescaleDB PG16`, `Eclipse Mosquitto 2`, `Redis 7 Alpine` | Kiến trúc 5 container trong `docker-compose.yml` cho dữ liệu 250 Hz, OPC-UA/MQTT và bộ đệm SCADA. |

---

## 2. Kiến Trúc Mô-Đun Hóa (Modular System Architecture)

```text
+-----------------------------------------------------------------------------+
|  PRESENTATION & 3D WORKSTATION (React 19 + Three.js 0.174 + Tailwind v4)    |
|  - App.tsx (50px Masthead, 224px Left Rail, Hero 3D Stage, 292px Right Dock)|
|  - Lazy ProjectDocsDrawer (4 standalone docs/*.md via Vite ?raw, zero XSS)  |
|  - Lazy BelowFoldWorkbench -> `workbench-deep` chunk (Modules 02..07)       |
|  - Lazy FactoryTwinStage3D -> `graphics-aaa` chunk                          |
+--------------------------------------+--------------------------------------+
                                       | Deterministic Parity (Golden Vectors)
+--------------------------------------v--------------------------------------+
|  PURE DETERMINISTIC ENGINES (src/engines/ — Zero Three.js / Zero DOM)       |
|  - kinematics.ts (KR-60 6-Axis FK/IK, link geometry mm, gravity torque Nm)  |
|  - factoryLiveSimulation.ts (8-dir A* multi-AGV, 160 sparks, vision QA)     |
|  - livingActivityDirector.ts (4-phase crew state machine, zero-alloc rAF)   |
|  - gcodeSequencerEngine.ts (ISO 6983 parser + Z >= 120mm collision guard)   |
|  - factoryTwin.ts (OEE, ISO 10816-3 FFT 0-2500Hz, Arrhenius-Weibull RUL)    |
|  - spcQualityEngine.ts | lineBalancingEngine.ts | reliabilityEnergyEngine.ts|
+--------------------------------------+--------------------------------------+
                                       | HTTPS / REST JSON (Nginx /api proxy)
+--------------------------------------v--------------------------------------+
|  .NET 10 CLEAN ARCHITECTURE BACKEND & INDUSTRIAL DATA PLANE                 |
|  - AeroForge.Api (Minimal API :8080, 9 routes) -> AeroForge.Domain          |
|  - Eclipse Mosquitto 2 (OPC-UA/MQTT :1883) | TimescaleDB PG16 | Redis 7     |
+-----------------------------------------------------------------------------+
```

---

## 3. Đồ Họa 3D PBR, Custom GLSL Shaders & Nhân Sự Living World

### Pipeline Vật Liệu PBR & Môi Trường IBL (Zero External Image Assets)
- **3 Procedural PMREM IBL Rigs (`src/graphics/proceduralPmrem.ts`):** `WarmHalogenBayPMREM` (3800K), `ClinicalDaylightPMREM` (D65), `ObsidianLabPMREM` (FLIR IR) — tạo bản đồ phản xạ môi trường trực tiếp trên GPU mà không cần tải HDRI từ CDN ngoài.
- **7 Procedural PBR Material Stacks (`src/graphics/proceduralPbrFoundry.ts` & `aeroforgeSceneBuilders.ts`):** `brushed-titanium`, `anodized-obsidian`, `fluted-bronze` (16 ribs), `kuka-powder-coat`, `forged-carbon` (twill), `architectural-concrete`, và `industrial-epoxy-floor`. Độ phân giải tự co giãn (`256px` / anisotropy `1` trên SwiftShader vs `512px` / anisotropy `8` trên GPU thật).
- **World-Space Box-UV Normalizer (`normalizeBoxUvs`):** Chuẩn hóa UV cho `ExtrudeGeometry` và `LatheGeometry` giúp mật độ texel trên mặt đứng và mặt ngang đồng đều, không giãn sọc.

### 7+ Custom GLSL Shaders Hoạt Động Song Song (`src/graphics/glslShaderLibrary.ts`)
1. `PlasmaSparkArcGLSL` (`plasmaWeldMat` & `cncPlasmaConeMat`) — Hồ quang hàn plasma trên mỏ hàn KR-60 và chùm tia lửa cắt CNC.
2. `BayThermalFieldGLSL` (`thermalShroudMat`) — Trường nhiệt FLIR Ironbow theo nhiệt độ trục chính `spindleTempC`.
3. `BayLaserGridFloorGLSL` (`opticalCurtainMat` & `agvLidarFanMat`) — Rèm tia laser cổng QA đổi màu xanh/đỏ và quạt quét LiDAR dẫn đường của AGV.
4. `InteriorParallaxGLSL` (`mezzanineParallaxMat`) — Phòng điều khiển tầng lửng tạo chiều sâu kiến trúc mà tốn rất ít tam giác.
5. `SectionCutawayGLSL` (`cncCutawayMat`) — Mặt cắt X-Ray vỏ máy CNC 5 trục lộ cụm trục chính và phôi tuabin.
6. `VolumetricFieldGLSL` (`safetyBarrierMat`) — Rào quang an toàn quanh ô sản xuất robot.

### Tối Ưu Draw Call & Nhân Sự Living World
- **Instanced Batching:** 28 con lăn nhôm phay xước trên băng tải (`1 draw call`), 10 chân trụ băng tải (`1 draw call`), 12 cánh đĩa tuabin `Ti-6Al-4V` trên bệ đo kiểm (`1 draw call`).
- **Wave 18 Living World (`livingFactoryActorsBuilder.ts`):** Toàn bộ hình khối kỹ sư, kỹ thuật viên, bàn kính, 2 màn hình `CanvasTexture`, máy quét laser và 3 lớp vòng hiệu ứng buồng thử nghiệm được quản lý 100% qua `DisposableRegistry` và cập nhật bằng hàm giảm chấn mũ (`1 - exp(-speed * dt)`) với **0 cấp phát bộ nhớ trên mỗi khung hình**.

---

## 4. Chiến Lược 60 FPS & Chống Giật Lag SwiftShader (Performance Engineering)

| Kỹ Thuật Tối Ưu (Optimization Technique) | Triển Khai Thực Tế Trong Mã Nguồn (Codebase Implementation) |
| :--- | :--- |
| **ZERO PointLights** | Loại bỏ hoàn toàn `THREE.PointLight` (tốn shader pass trên phần mềm). Chỉ dùng 1 `HemisphereLight` + 3 `DirectionalLight` (Key đổ bóng + Warm Fill + Plasma Rim) kết hợp additive glow & PMREM IBL. |
| **Dual-Tier GPU / SwiftShader Profiling** | `StudioStageRuntime.detectRenderTier()` nhận diện `swiftshader/llvmpipe/swrast` (`balanced-swiftshader`: `maxDpr = 1.0`, bóng `512px`, `PCFShadowMap`, nhịp `140ms`, WebGL2 `gl.fenceSync` chống nghẽn hàng đợi) vs `high-gpu` (`maxDpr <= 1.25` iGPU / `1.5` dGPU, bóng `1024px`, `PCFSoftShadowMap`). |
| **Cached Shadow Maps & Adaptive DPR** | `renderer.shadowMap.autoUpdate = false` (chỉ cập nhật khi scene/resize đổi); trên GPU thật nếu 6 khung liên tiếp > 22ms sẽ tự hạ `adaptiveDprScale` mượt mà (`1.0 -> 0.85 -> 0.72`) mà không rơi xuống ngưỡng 7 FPS. |
| **Zero-GPU Modal & Visibility Pause** | Lắng nghe sự kiện `tvt:pause-bg-webgl`, `document.visibilitychange`, `IntersectionObserver` và nhường `220ms` khi cuộn (`wheel/scroll` passive) giúp WebGL tiêu thụ **0% GPU** khi người dùng mở Tài Liệu (`ProjectDocsDrawer`), hộp thoại Bản Quyền hoặc cuộn xuống các phòng Lab SCADA. |
| **Zero-Allocation rAF & Direct-DOM HUD** | Khởi tạo sẵn `StageScratchPool` (`vec3A..D`, `mat4A..B`, `raycaster`) ngoài vòng lặp `rAF`; `stepLivingActivityInPlace()` cập nhật tại chỗ; FPS badge, dòng telemetry dưới trái và `HoverCalloutManager` ghi trực tiếp DOM ref (0 React `setState` trong `rAF`). |
| **Deterministic Code-Splitting (`vite.config.ts`)** | Chuẩn hóa đường dẫn Windows (`id.split('\\').join('/')`) và chia 5 chunk riêng (`three`, `react`, `graphics-aaa`, `shader-inspector`, `workbench-deep`); trì hoãn nạp `BelowFoldWorkbench` bằng `IntersectionObserver` và nạp lười `ProjectDocsDrawer` khi bấm mở. |

---

## 5. Backend `.NET 10` SCADA API & Bảo Mật OWASP Strict CSP

### 9 Tuyến API Chính Trên `AeroForge.Api` (`backend/src/AeroForge.Api/Program.cs`)
```http
GET  /health                          # Trạng thái sống SCADA, .NET 10 runtime & protocol version
POST /api/v1/robot/validate-program   # Kiểm định quỹ đạo 6 trục / G-Code ISO 6983 & khóa Z >= 120mm
POST /api/v1/diagnostics/vibration-rul# Phân vùng ISO 10816-3, tính Weibull RUL & AI Work Orders
POST /api/v1/energy/evn-optimize      # Tối ưu biểu giá 3 khung giờ EVN + Solar PV + BESS
POST /api/v1/energy/bess-optimize     # Bộ điều độ cắt đỉnh ISO 50001 BESS 24 giờ (kèm Weibull tùy chọn)
POST /api/v1/reliability/weibull-pm   # Tính R(t), h(t), MTBF, RUL trung vị & chu kỳ PM tối ưu t*
POST /api/v1/quality/spc-analyze      # Biểu đồ X-Bar & R, Cp/Cpk, DPMO, Western Electric & bù G10
POST /api/v1/factory/line-balance     # Phân tích nút thắt TOC, Takt compliance & Yamazumi LBE %
POST /api/v1/factory/oee-telemetry    # Tổng hợp OEE (Availability x Performance x Quality)
```

### Bảo Mật OWASP Strict CSP & Zero-XSS Rendering
- **Chính sách CSP nghiêm ngặt (`index.html` & `nginx.conf`):**
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'self';`
- **Hardened HTTP Headers (`nginx.conf`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(), microphone=(), camera=()`.
- **Zero-XSS Docs Renderer (`ProjectDocsDrawer.tsx`):** Đọc trực tiếp 4 tệp `docs/*.md` qua Vite `?raw` và phân tích cú pháp sang cây **React JSX thuần**, tuyệt đối không dùng `dangerouslySetInnerHTML`, `innerHTML` hay `eval`.
