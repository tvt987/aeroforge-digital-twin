# 01. Tổng Quan Dự Án / Project Overview — AeroForge 3D Digital Twin

## 1. Tóm Tắt Điều Hành (Executive Summary)

**Tiếng Việt:** **AeroForge 3D Digital Twin (v7.0 UI / v5.0 Core / .NET 10 SCADA API)** là hệ thống bản sao số nhà máy gia công hàng không vũ trụ (Aerospace CNC Smart-Fab Bay) chuẩn Công nghiệp 4.0, tích hợp toàn diện trên một trạm làm việc CAD/SCADA thống nhất. Ứng dụng kết hợp không gian mô phỏng 3D WebGL2 thời gian thực (Robot hàn 6 trục `KR-60`, trung tâm phay CNC 5 trục `CNC-SPINDLE-02`, cổng thị giác quang học `CONV-OPT-QA-01`, đội xe nâng tự hành `AGV-01 / AGV-02` tìm đường A*) với **7 mô-đun phân tích kỹ thuật SCADA** và **nhân sự 3D tương tác Living World**, đồng bộ toán học 1:1 với dịch vụ backend Clean Architecture `.NET 10`.

**English:** **AeroForge 3D Digital Twin** is a production-grade Industry 4.0 aerospace CNC fabrication bay digital twin and CAD/SCADA workstation engineered for high-precision manufacturing (`HCM-FAB-04 / CELL-KR60-WELD`). It unifies a real-time Three.js WebGL2 factory floor (`KR-60` 6-axis articulated robot, 5-axis CNC machining center, GigE optical vision QA gate, and A* multi-AGV forklift fleet) with **7 live SCADA engineering laboratories**, **Wave 18 Living World human operators**, and a parity-verified `.NET 10` Clean Architecture REST API.

---

## 2. Bài Toán Thực Tế Trong Ngành (Real-World Domain Problem)

Các nhà máy gia công cơ khí chính xác và hàng không vũ trụ (gia công đĩa tuabin `Ti-6Al-4V Blisk`, hàn laser khung kết cấu) thường đối mặt với 5 điểm nghẽn chi phí lớn:

1. **Dừng chuyền ngoài kế hoạch (Unplanned Downtime — `48,000,000 VND/giờ`):** Hỏng vòng bi trục chính (`BPFI 388 Hz`) hoặc quá nhiệt dầu làm mát (`+54°C`) chỉ được phát hiện khi đã gãy dao hoặc cháy trục, gây thiệt hại hàng trăm triệu đồng cho mỗi sự cố.
2. **Rủi ro va chạm robot & sai lệch chương trình CNC:** Lập trình quỹ đạo 6 trục ISO 6983 (`G00/G01/G04/M03/M05`) thiếu khóa an toàn hình học dễ gây va chạm bàn máy (`Z < 120 mm`) hoặc vượt giới hạn mô-men xoắn khớp servo.
3. **Đứt gãy giữa dữ liệu cảm biến và trực quan vận hành:** Hệ thống SCADA truyền thống hiển thị bảng số rời rạc, khiến kỹ sư khó khoanh vùng tức thì vị trí nóng bất thường (nhiệt độ trục chính/ổ bi), tắc nghẽn băng tải QA hoặc xung đột làn di chuyển AGV.
4. **Chi phí điện giờ cao điểm EVN tăng vọt:** Biểu giá điện sản xuất 3 khung giờ trung áp tại Việt Nam có mức giá giờ cao điểm (`3,171 VND/kWh`) cao gần gấp 3 lần giờ thấp điểm (`1,100 - 1,146 VND/kWh`), làm bào mòn biên lợi nhuận nếu thiếu điều độ Solar PV + pin lưu trữ LFP BESS.
5. **Trôi dung sai gia công & nút thắt cổ chai dây chuyền:** Sai lệch vi mô (`25.000 mm ± 0.025 mm`) không được bù dao `G10` kịp thời làm tăng phế phẩm; chênh lệch chu kỳ giữa 5 trạm (`ST-01` đến `ST-05`) làm giảm hiệu suất cân bằng chuyền (`LBE %`).

---

## 3. Mục Tiêu Hệ Thống & 7 Mô-Đun SCADA Cốt Lõi (System Goals & Flagship Capabilities)

| Mã | Mô-Đun SCADA (SCADA Module) | Khả Năng Cốt Lõi (Core Engineering Capabilities) | Chuẩn Kỹ Thuật (Standard) |
| :--- | :--- | :--- | :--- |
| **01** | **3D Bay Floor** (`Sàn Xưởng 3D`) | Không gian xưởng 3D WebGL2 tương tác: soi máy 3D, đặt vật cản A* cho AGV, lệnh IK click 3D, mặt cắt CNC cutaway, camera thị giác QA PIP, bơm phôi lỗi và 3 chế độ chiếu sáng (`Halogen`, `Daylight D65`, `FLIR Thermal IR`). | WebGL2 PBR / FLIR Ironbow |
| **02** | **G-Code Path** (`Quỹ Đạo CNC`) | Soạn thảo, sắp xếp và mô phỏng chương trình 6 trục (`G00`, `G01`, `G04`, `M03`, `M05`) với khóa liên động chống va chạm bàn máy `Z >= 120 mm`, kiểm tra giới hạn khớp và xuất tệp `.NC`. | ISO 6983 CNC |
| **03** | **FFT & RUL AI** (`AI Rung FFT`) | Phân tích phổ rung động ổ bi `0 - 2,500 Hz`, phân vùng cảnh báo `ISO Zone A-D`, đường cong tin cậy nhiệt Arrhenius + Weibull RUL, tự sinh lệnh công việc bảo trì (Work Orders + BOM vật tư) và mô phỏng ROI dừng máy. | ISO 10816-3 Class III |
| **04** | **EVN Solar** (`Điện EVN`) | Mô phỏng biểu giá điện trung áp 3 khung giờ EVN Việt Nam kết hợp điện mặt trời áp mái (`Solar PV kWp`) và pin lưu trữ LFP BESS theo mức huy động 3 ca sản xuất. | EVN 3-Tier Tariff |
| **05** | **Six Sigma SPC** (`SPC 6-Sigma`) | Biểu đồ kiểm soát `X-Bar & R` cho 30 lô sản xuất (`n = 5` mẫu/lô), tính `Cp / Cpk / Pp / Ppk`, Sigma Level, DPMO, bắt lỗi Western Electric / Nelson (`WE-1`, `WE-2`, `NELSON-3`) và bù dao CNC `G10` 1 cú nhấp. | AIAG / ASTM E2587 |
| **06** | **Line TOC** (`Cân Chuyền`) | Biểu đồ Yamazumi 5 trạm (`ST-01` CNC Milling đến `ST-05` AGV Palletizing), đối chiếu Customer Takt Time, phát hiện điểm nghẽn Theory of Constraints và cân bằng tự động (`59.2% -> 80.0%` LBE). | Theory of Constraints |
| **07** | **BESS & RUL** (`Pin BESS`) | Tối ưu chu kỳ bảo trì phòng ngừa Barlow-Hunter `t*` (Weibull `R(t)`, `h(t)`, `MTBF`, `MTTR`) và bộ điều độ cắt đỉnh ISO 50001 BESS 24 giờ bảo toàn cân bằng năng lượng (`residual < 0.001 kWh`, SoC `[10%..100%]`). | ISO 50001 / Weibull |

---

## 4. Nhân Sự 3D Living World & Kịch Bản Điều Phối (Living World 3D Actors)

Nhằm biến mô hình nhà máy từ cảnh tĩnh kỹ thuật thành một phân xưởng đang vận hành sống động, **Wave 18 Living World** (`livingFactoryActorsBuilder.ts` & `livingActivityDirector.ts`) đưa vào 2 nhân sự 3D có khớp chuyển động mượt mà cùng hệ hiệu ứng buồng thử nghiệm (Test-Cell Effects) hoàn toàn **0 PointLights**:

- **Lead Aerospace Quality Engineer (Kỹ Sư Trưởng Chất Lượng Hàng Không):** Ngồi tại đài quan sát kính phát sáng nâng cao (`x=2.96, z=-1.16`), trang bị 2 màn hình SCADA & đo kiểm Blisk (vẽ bằng procedural `CanvasTexture`), bàn phím cảm ứng phát sáng, tai nghe liên lạc, kính bảo hộ trong suốt, máy tính bảng kiểm định trên tay trái và bút cảm ứng thao tác bằng tay phải.
- **Robotics Calibration Technician (Kỹ Thuật Viên Hiệu Chuẩn Robot):** Đứng mặc áo phản quang an toàn cạnh bệ đo kiểm đĩa tuabin `Ti-6Al-4V` 12 cánh (`x=-3.76, z=+0.26`), cầm súng quét laser đo kiểm màu cyan chiếu quạt tia đôi (crossed additive scan fan) và đeo vòng LED nghiệm thu trên cổ tay phải.
- **4 Pha Kịch Bản Đồng Bộ (4 Choreography Phases — 5.5 giây/pha khi bật Auto):**
  1. `01 Pre-Check (Kỹ Sư Quan Sát)` — Sắc xanh `#38bdf8`: Kỹ sư rà soát màn hình SCADA; kỹ thuật viên sẵn sàng cạnh bệ đo.
  2. `02 Machining (Gia Công & Spool)` — Sắc hổ phách `#f59e0b`: Trục chính CNC tăng tốc `3.2x`, 3 vòng nhiệt hổ phách phát xung quanh mâm cặp; kỹ sư cúi người nhập hiệu chỉnh; kỹ thuật viên lùi về tư thế an toàn.
  3. `03 Laser QC (Quét Laser QC)` — Sắc lục lam `#22d3ee`: Kỹ thuật viên tiến bước quét chùm tia laser cyan rà dung sai (`± 2.6 µm`) trên đĩa tuabin và vòng quét CNC; kỹ sư nâng tablet và gật đầu xác nhận.
  4. `04 Sign-Off (Nghiệm Thu Lô)` — Sắc ngọc lục bảo `#10b981`: Vòng xác nhận xanh bật sáng quanh đài quan sát, bệ đo và máy CNC; kỹ thuật viên nâng tay báo duyệt đạt chuẩn; kỹ sư chốt lô đạt chuẩn (`signedOffBatches` tăng tự động).

---

## 5. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật (Business & Engineering ROI)

- **Chống dừng chuyền ngoài kế hoạch:** Ngăn ngừa sớm sự cố vòng bi & quá nhiệt trục chính với suất chi phí dừng chuyền tham chiếu `48,000,000 VND/giờ`, ước tính tiết kiệm hàng tỷ đồng OPEX mỗi năm cho nhà máy gia công 3 ca.
- **Cắt đỉnh hóa đơn điện EVN & giảm phát thải Scope-2:** Điều độ nạp pin BESS vào giờ thấp điểm (`22:00 - 04:00`) + điện mặt trời dư ban ngày và xả vào giờ cao điểm (`09:30 - 11:30`, `17:00 - 20:00`), giảm mạnh đỉnh phụ tải `kW` và lượng phát thải `tCO2e/năm`.
- **Triển khai linh hoạt & sẵn sàng tích hợp nhà máy thật:** Kiến trúc tách lớp với `.NET 10` Minimal API, OpenAPI 3.1 (`docs/openapi.yaml`), cầu nối `Eclipse Mosquitto` (OPC-UA/MQTT), `TimescaleDB PG16` (hypertables 250 Hz) và `Redis 7`, sẵn sàng kết nối PLC Siemens, Fanuc, KUKA và ABB.
- **Minh bạch kiểm định chất lượng kỹ thuật:** Toàn bộ công thức vật lý, động học và tối ưu đều viết thuần deterministic và đối chiếu chéo qua bộ **golden vectors parity** giữa TypeScript và `.NET 10`.
