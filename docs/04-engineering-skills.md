# 04. Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix — AeroForge 3D Digital Twin

## 1. Ma Trận Năng Lực Kiến Trúc Sư Giải Pháp (Solution Architect Competency Matrix)

**Tiếng Việt & English:** Tài liệu này tổng hợp các kỹ năng kỹ thuật thực chiến ở cấp độ **Solution Architect / Senior Full-Stack & Graphics Engineer** được chứng minh trực tiếp bằng mã nguồn trong dự án `aeroforge-digital-twin`.

| Nhóm Kỹ Năng (Competency Domain) | Minh Chứng Cụ Thể Trong Mã Nguồn (Concrete Codebase Proof) | Giá Trị Kỹ Thuật (Engineering Outcome) |
| :--- | :--- | :--- |
| **Industrial System Architecture** | Tách biệt hoàn toàn Presentation (`src/components`, `src/scene`), Pure Deterministic Domain (`src/engines`), và `.NET 10` Clean Architecture (`AeroForge.Api` + `AeroForge.Domain`) + 5-service Docker Compose (`Nginx`, `.NET 10`, `TimescaleDB`, `Mosquitto`, `Redis`). | Dễ bảo trì, sẵn sàng triển khai từ demo tĩnh lên hạ tầng nhà máy thực tế mà không viết lại lõi toán học. |
| **Real-Time 3D & Custom GLSL** | `StudioStageRuntime`, 7 Procedural PBR stacks (`proceduralPbrFoundry.ts`), 3 PMREM rigs (`proceduralPmrem.ts`), 7+ custom GLSL shaders (`glslShaderLibrary.ts`), `normalizeBoxUvs`, `InstancedMesh` batching, Living World human rigs (`livingFactoryActorsBuilder.ts`). | Đạt chất lượng hình ảnh CAD/Industrial sắc nét không phụ thuộc tệp texture/HDRI ngoài. |
| **Robotics & Applied Math** | Giải tích thuận/ngược 6 trục KR-60 (`kinematics.ts`), A* 8 hướng cho đa AGV (`factoryLiveSimulation.ts`), FFT 0-2,500 Hz (`factoryTwin.ts`), Weibull Barlow-Hunter Simpson + Golden-Section & Lanczos Gamma (`reliabilityEnergyEngine.ts`), Six Sigma AIAG (`spcQualityEngine.ts`), Yamazumi TOC (`lineBalancingEngine.ts`). | Đảm bảo độ chính xác định lượng theo chuẩn ISO 6983, ISO 10816-3, ISO 50001, ASTM E2587. |
| **Browser Performance Engineering** | Zero `PointLights`, WebGL2 `fenceSync`, cached shadow maps, adaptive DPR step-down, `StageScratchPool` zero-GC `rAF`, direct-DOM HUD refs, `tvt:pause-bg-webgl` modal pause, deferred `IntersectionObserver` chunking. | Giữ khung hình mượt 60 FPS trên GPU thật và ổn định tuyệt đối, không treo tab trên headless SwiftShader. |
| **UI/UX Systems & Accessibility** | Hệ thiết kế song chủ đề (`Graphite-Amber Dark` & `Daylight D65 Light`), song ngữ `EN/VI`, keyboard shortcuts (`studioMotion.ts`), `prefers-reduced-motion`, bố cục `0px` overflow trên `1440x900` và `390x844`, pure-JSX Markdown Docs Reader. | Trải nghiệm trực quan cao cấp, tương phản chuẩn kỹ thuật và thân thiện cả kỹ sư lẫn lãnh đạo nhà máy. |
| **Quality, Parity & Security Rigor** | `229+` Vitest unit tests (bao gồm `goldenVectorsParity.test.ts`), `69` `.NET 10` xUnit/WebApplicationFactory tests (`TreatWarningsAsErrors=true`), Strict OWASP CSP, Zero-XSS JSX rendering, Playwright visual & DOM verification. | Không sai lệch số học giữa Frontend & Backend, 0 lỗi runtime, 0 lỗ hổng chèn mã độc HTML/JS. |

---

## 2. Kỹ Năng Đồ Họa 3D & Toán Học Công Nghiệp Chuyên Sâu (Graphics & Industrial Math)

### A. Kỹ Thuật Đồ Họa Thời Gian Thực (Real-Time WebGL2 & GLSL)
- **Tạo Vật Liệu PBR Bằng Thuật Toán (Procedural Texture Synthesis):** Viết bộ sinh bản đồ Albedo, Normal, Roughness và Metalness trực tiếp trên offscreen canvas cho 7 nhóm vật liệu công nghiệp (titan phay xước, sơn tĩnh điện KUKA, carbon dệt twill, bê tông kiến trúc, sàn epoxy) kèm giải thuật `normalizeBoxUvs` triệt tiêu lỗi kéo giãn UV trên khối `ExtrudeGeometry` và `LatheGeometry`.
- **Thiết Kế Shader GLSL Chuyên Dụng:** Lập trình bộ shader vật lý và chẩn đoán cho nhà máy (`PlasmaSparkArcGLSL`, `BayThermalFieldGLSL` theo thang màu FLIR Ironbow, `SectionCutawayGLSL` cắt mặt phẳng X-Ray theo uniform trực tuyến, `BayLaserGridFloorGLSL` cho rèm quang học và quạt LiDAR, `InteriorParallaxGLSL` tạo chiều sâu phòng điều khiển).
- **Diễn Hoạt Nhân Vật & Quản Lý Tài Nguyên GPU:** Xây dựng hình thể người 3D có cấu trúc khớp phân tầng (`torso -> head / shoulder -> elbow -> hand -> tool`) cho 2 nhân sự Living World, giảm chấn mũ độc lập tốc độ khung hình (`1 - exp(-k * dt)`) và đảm bảo 100% tài nguyên GPU được giải phóng sạch qua `DisposableRegistry`.

### B. Toán Học Ứng Dụng, Động Học & Tối Ưu Hóa (Applied Math & Operations Research)
- **Động Học Robot 6 Trục (FK/IK) & An Toàn Va Chạm:** Mô hình hóa hệ tọa độ tay phải Y-up khớp 1:1 với Three.js (`d1=480mm, a1=160mm, L2=760mm, L3=640mm, L4=240mm`), tính mô-men xoắn trọng trường từng khớp (`Nm`) và áp khóa liên động độ cao bàn máy `Z >= 120 mm` cho trình thông dịch G-Code ISO 6983.
- **Thuật Toán Tìm Đường Đa Tác Tử (Multi-AGV 8-Directional A*):** Cài đặt tìm đường A* trên lưới rời rạc theo thời gian thực khi người dùng vẽ vật cản hoặc thả mê cung, phối hợp cơ chế nhường đường (`yielding`) giữa `AGV-01` và `AGV-02` với số vụ va chạm bằng 0 (`agvCollisions === 0`).
- **Độ Tin Cậy Weibull & Tối Ưu Số (Numerical Optimization):** Áp dụng xấp xỉ Lanczos Gamma cho `MTBF = η · Γ(1 + 1/β)`, kết hợp tích phân Composite Simpson và tìm kiếm Golden-Section để xác định đúng điểm cực tiểu chi phí giờ `t*` theo mô hình Barlow-Hunter.
- **Điều Độ Năng Lượng Bảo Toàn (ISO 50001 BESS Dispatch):** Thiết kế bộ mô phỏng 2 chu kỳ trạng thái ổn định (steady-state water-filling) tối ưu nạp/xả pin LFP theo biểu giá 3 khung giờ EVN, bảo chứng sai số cân bằng năng lượng `< 0.001 kWh` và biên an toàn SoC `[10%..100%]`.

---

## 3. Kỹ Thuật Tối Ưu Hiệu Năng & Kiến Trúc Frontend (Performance & Frontend Engineering)

- **Kiểm Soát Vòng Lặp Khung Hình & Bộ Nhớ (Frame-Budget Discipline):** Triệt tiêu hoàn toàn `setState` tần suất cao trong `requestAnimationFrame` và loại bỏ `setInterval` ngầm khi rảnh; sử dụng `StageScratchPool` tái sử dụng `Vector3`, `Matrix4`, `Color` nhằm loại bỏ rác bộ nhớ (GC pause).
- **Phân Tầng Phần Cứng Tự Động (Hardware-Aware Rendering):** Tự phân tách đường chạy cho GPU rời, GPU tích hợp và bộ dựng phần mềm SwiftShader (dùng WebGL2 `fenceSync`, giới hạn DPR và tắt post-processing bloom thừa) để ứng dụng luôn phản hồi nhanh trên mọi máy khách và môi trường CI headless.
- **Tối Ưu Tải Ban Đầu (Bundle & Chunk Discipline):** Cấu hình `vite.config.ts` với `manualChunks` chuẩn hóa dấu gạch chéo cho Windows, chia nhỏ 5 chunk chuyên biệt và nạp lười toàn bộ phòng lab dưới màn hình (`IntersectionObserver`) cùng hộp thoại tài liệu (`React.lazy` + Vite `?raw`).

---

## 4. Kỹ Năng Backend `.NET 10`, Kiểm Thử & Bảo Mật (Backend, QA & Security)

- **`.NET 10` Minimal API & Clean Architecture:** Xây dựng 9 endpoint SCADA nhất quán chuẩn HTTP, kiểm tra đầu vào chặt chẽ trả về `RFC 7807 ProblemDetails`, cấu hình DI chuẩn (`IIso50001BessOptimizerService`, `IWeibullReliabilityService`), biên dịch nghiêm ngặt `TreatWarningsAsErrors=true` và đặc tả đầy đủ bằng `OpenAPI 3.1` (`docs/openapi.yaml`).
- **Kiểm Thử Đối Chiếu Chéo (Cross-Language Golden Vector Parity):** Ngoài 13 bộ kiểm thử đơn vị Frontend (`229+` Vitest tests) và `69` bài kiểm thử `.NET 10` xUnit + `WebApplicationFactory`, dự án duy trì bộ **golden vectors** đảm bảo kết quả tính toán động học, G-Code, FFT, SPC, TOC, Weibull và EVN BESS khớp chính xác giữa trình duyệt và máy chủ.
- **Bảo Mật Chủ Động & Tự Động Hóa Kiểm Định:** Áp dụng OWASP Strict CSP không phụ thuộc CDN ngoài, không dùng `dangerouslySetInnerHTML` trên toàn bộ giao diện (kể cả trình đọc tài liệu Markdown nhúng), và kết hợp kịch bản Playwright kiểm chứng trực tiếp không lỗi console, không tràn khung hình (`0px` overflow) trên cả Desktop và Mobile.
