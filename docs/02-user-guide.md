# 02. Hướng Dẫn Sử Dụng / User Guide — AeroForge 3D Digital Twin

## 1. Bố Cục Trạm Làm Việc (Workstation Anatomy)

**Tiếng Việt:** Giao diện AeroForge được bố trí tối ưu cho màn hình kỹ thuật `1440x900` (100% khung xưởng 3D nằm trọn trên màn hình đầu tiên, không cắt xén) và tự thích ứng không tràn ngang trên di động `390x844`:

- **Thanh Tiêu Đề Công Nghiệp (50px Masthead):** Gồm nút đóng/mở thanh SCADA trái (`<` / `>`), logo `AEROFORGE 3D v7.0`, dải 4 chỉ số telemetry trực tuyến (`OEE`, `SPINDLE`, `RMS Z-Zone`, `QA PASS/REJ`), cùng nhóm nút tiện ích: `CSV`, chuyển ngôn ngữ `EN / VI`, đổi chủ đề `Graphite / Daylight`, nút mở tài liệu **`Docs & Tech`** và nút bản quyền `License`.
- **Thanh SCADA Trái (Left Collapsible Rail — 224px):** Chọn 3 chế độ chiếu sáng xưởng (`Halogen Bay 3800K`, `Daylight D65`, `FLIR Thermal IR+CUT`), điều hướng nhanh **7 mô-đun SCADA**, và cây thiết bị trực tuyến (`KR-60 6-AXIS`, `CNC-SPINDLE-02`, `CONV-OPT-QA`, `AGV-01 / 02`, `SUB-22KV-MAIN`).
- **Khung Khám Phá 3D Trung Tâm (Center Hero 3D Viewport):** Sân khấu WebGL2 tương tác trực tiếp với thanh chế độ sàn xưởng phía trên, thanh kịch bản nhân sự Living World ở góc dưới phải, và thanh 6 góc máy camera ở cạnh dưới.
- **Bảng Động Học & Giả Lập Sự Cố Phải (Right Dock — 292px):** Điều khiển 6 khớp robot KR-60 (`Auto`, `Manual`, `G-Code`), 3 điểm đích IK nhanh, tọa độ đầu công cụ TCP (`mm`), mô-men xoắn khớp (`Nm`) và 4 công tắc giả lập sự cố.
- **Phòng Thí Nghiệm SCADA Bên Dưới (Below-Fold Workbench):** Nạp lười (lazy-loaded) khi cuộn xuống hoặc bấm **`Launch All 6 SCADA Labs`**, chứa trọn bộ mô-đun `02` đến `07` và hồ sơ in A4.

**English:** The workstation uses a 3-pane industrial CAD layout above the fold: a 50px masthead with folded KPI telemetry pills, a collapsible 224px left SCADA rail (lighting, 7 module tabs, live asset tree), a persistent center Three.js WebGL2 bay viewport with 6 camera presets, and a 292px right kinematics & fault-injection dock. Scrolling down (or clicking a SCADA tab) smoothly mounts the below-the-fold analytics workbench (`02` through `07`).

---

## 2. Điều Khiển Sân Khấu 3D Tương Tác (Interactive 3D Stage Controls)

### Thao Tác Camera Cơ Bản (Camera Navigation)
1. **Xoay quỹ đạo (Orbit):** Nhấn giữ chuột trái trên khung 3D và kéo để xoay 360 độ quanh xưởng gia công.
2. **Phóng to / Thu nhỏ (Zoom):** Giữ `Ctrl + Cuộn chuột` hoặc bấm nút `+` / `-` ở góc trên bên phải khung 3D.
3. **Đặt lại góc nhìn (Reset):** Nhấn phím `R` trên bàn phím hoặc chọn preset **`Bay Hero`** (`Toàn Cảnh`).

### 6 Góc Máy Cài Sẵn (Camera Presets)
| Preset | Nhãn VI / EN | Điểm Tập Trung (Focus Area) |
| :--- | :--- | :--- |
| `overview` | `Toàn Cảnh` / `Bay Hero` | Góc nhìn tổng thể toàn bộ xưởng CNC, KR-60, băng tải, AGV và 2 nhân sự 3D. |
| `robot-cell` | `Robot KR-60` / `KR-60 Weld` | Cận cảnh cánh tay 6 trục KR-60, đầu hàn plasma và đồ gá hàn laser. |
| `optical-qa` | `Cổng QA` / `Optical QA` | Cận cảnh cổng thị giác GigE, rèm laser xanh và piston khí nén đẩy phế phẩm. |
| `thermal-cam` | `Nhiệt IR` / `Thermal IR` | Tự động kích hoạt chế độ **FLIR Ironbow** + mặt cắt X-Ray máy CNC kèm thang đo `25°C - 130°C`. |
| `cad-top` | `CAD Đỉnh` / `Top CAD` | Góc chiếu bằng trực giao từ trên xuống để rà bố cục nhà xưởng. |
| `agv-corridor` | `Làn AGV A*` / `AGV A* Lane` | Tập trung hành lang di chuyển của đội xe nâng tự hành AGV-01 & AGV-02. |

### 3 Chế Độ Tương Tác Sàn Xưởng & Công Cụ Trực Quan (Floor Modes & Stage Tools)
Thanh công cụ góc trên bên trái khung 3D cho phép chuyển đổi tức thì:

1. **`Inspect` (`Soi Máy 3D`):** Di chuột lên từng cụm máy để xem nhãn callout 3D nổi trực tiếp; nhấp chuột trái vào **KR-60**, **CNC Mill**, **Vision Gate**, **AGV-01**, hoặc **AGV-02** để phóng camera cận cảnh và mở thẻ telemetry điều khiển nhanh (kích quá nhiệt ổ bi, khôi phục AI, bơm phôi lỗi).
2. **`AGV A*` (`Vật Cản A*`):** Camera tự nâng cao nhìn xuống làn AGV. Nhấp chuột trực tiếp lên các ô sàn để đặt hoặc gỡ thùng vật cản (hazard crates), hoặc bấm **`Drop Maze`** (`Mê Cung A*`) / **`Clear`** (`Xóa`). Hai xe nâng AGV sẽ lập tức tính lại đường đi A* 8 hướng tránh va chạm và hiển thị số nút duyệt (`NODES`) cùng thời gian tính (`ms`).
3. **`Cmd IK` (`Lệnh IK`):** Nhấp vào một vị trí trong vùng với của sàn/đồ gá để ra lệnh động học ngược 3D trực tiếp cho đầu công cụ TCP của KR-60; hiển thị nhãn xanh `IK [x, y, z] mm` nếu trong tầm với hoặc nhãn cam `CLAMPED` nếu vượt giới hạn. Bấm **`Resume Auto`** để trả robot về chu trình tự động.
4. **`CNC Cutaway` (`Mặt Cắt CNC`):** Bật/tắt shader mặt cắt (`SectionCutawayGLSL`) nhìn xuyên vỏ bảo vệ máy CNC 5 trục vào trục chính và mâm cặp đĩa tuabin.
5. **`Vision QA` (`Cam QA`) & `+ Defect` (`+ Phôi Lỗi`):** Mở cửa sổ góc màn hình `VisionInspectorPip` theo dõi khung hình máy ảnh kiểm tra phôi. Bấm **`+ Defect`** để thả một phôi có vết nứt vi mô/bavia lên băng tải; khi đi qua cổng QA, rèm laser chuyển đỏ và piston khí nén tự động đẩy phôi vào thùng phế phẩm.
6. **`Shader`:** Nạp lười công cụ `LiveShaderMaterialInspector` để kiểm tra độ nhám PBR, pháp tuyến (normals) và thông số thời gian khung hình trực tiếp.

---

## 3. Điều Phối 4 Pha Hoạt Động Living World (Living World Activity Choreography)

Ở góc dưới bên phải khung 3D, thanh **`CREW` / `KỊCH BẢN`** (`data-testid="living-activity-bar"`) điều khiển trực tiếp 2 nhân sự 3D và hiệu ứng buồng thử nghiệm CNC:

1. **Nhấp `01 Pre-Check` (`Kỹ Sư Quan Sát`):** Chuyển về trạng thái rà soát thông số SCADA; dải LED đài kính chuyển xanh `#38bdf8`, kỹ sư quan sát màn hình kép và kỹ thuật viên đứng chờ cạnh bệ đo tuabin.
2. **Nhấp `02 Machining` (`Gia Công & Spool`):** Kích hoạt pha phay cao tốc (`3.2x` tốc độ trục chính); 3 vòng nhiệt màu hổ phách (`#f59e0b`) phát xung tại mâm cặp CNC, kỹ sư cúi người gõ hiệu chỉnh trên bàn kính, kỹ thuật viên lùi về tư thế an toàn.
3. **Nhấp `03 Laser QC` (`Quét Laser QC`):** Kỹ thuật viên tiến gần bệ đo và nâng súng laser quét quạt tia cyan (`#22d3ee`) lên đĩa tuabin 12 cánh; vòng quét CNC đồng bộ dao động; kỹ sư nâng tablet và gật đầu duyệt dung sai.
4. **Nhấp `04 Sign-Off` (`Nghiệm Thu Lô`):** Vòng xanh ngọc lục bảo (`#10b981`) bật sáng quanh đài quan sát, bệ đo tuabin và buồng CNC; kỹ thuật viên nâng cổ tay xác nhận và kỹ sư ghi nhận chốt lô thành công.
5. **Nhấp `Auto` (`Tự Động`):** Bật/tắt chế độ tự động luân chuyển tuần tự 4 pha (mỗi pha kéo dài `5.5 giây`). Chọn thủ công bất kỳ pha nào sẽ tự dừng Auto để bạn quan sát chi tiết pha đó.

---

## 4. Quy Trình Thực Hành Các Mô-Đun Phân Tích SCADA (Core Workflows)

### A. Điều Khiển Robot KR-60 & Giả Lập 4 Sự Cố (Right Dock)
- **Chuyển chế độ `Auto` / `Manual` / `G-Code`:** Ở chế độ `Manual`, dùng 3 nút **IK Presets** (`Pick Belt`, `Weld Jig`, `Park Home`) hoặc kéo 6 thanh trượt khớp (`J1` đến `J5` + `Gripper`) để xem tọa độ TCP `(X, Y, Z mm)` và mô-men xoắn `(Nm)` cập nhật tức thì trên cánh tay 3D.
- **Tiêm sự cố trực tiếp (Fault Injection):** Bật một hoặc nhiều lỗi (`FLT-THM-02` quá nhiệt `+54°C`, `FLT-VIB-388` nứt vòng trong ổ bi `BPFI 388 Hz`, `FLT-QA-109` kẹt cổng quang, `FLT-PWR-3P` sụt áp `342V`). Quan sát OEE sụt giảm, khói đen quá nhiệt bốc lên từ CNC, đỉnh phổ FFT nhảy sang **ISO Zone D** và AI tự sinh lệnh bảo trì kèm BOM vật tư. Bấm **`Clear All Faults`** để khôi phục.

### B. Sử Dụng 6 Phòng Lab SCADA Bên Dưới (Modules 02 - 07)
1. **02 G-Code Sequencer:** Thêm/sắp xếp điểm đích, bấm **`Test Collision Guard (Z < 120mm)`** để chứng kiến khóa liên động chặn chạy robot (`LOCK`), bấm **`Restore Safe Program`** rồi bấm **`Play Program on 3D Arm`** hoặc xuất mã **`Export .NC`**.
2. **03 Predictive Maintenance Lab:** Theo dõi phổ FFT `0 - 2,500 Hz`, đường cong Weibull RUL và điều chỉnh tham số chi phí dừng máy trên bộ **Downtime ROI Simulator**.
3. **04 EVN Solar Optimizer:** Kéo thanh trượt `Solar PV (kWp)`, `LFP BESS (kWh)` và `3-Shift Utilization (%)` để xem biểu đồ phụ tải 24 giờ và tiền điện tiết kiệm theo biểu giá 3 khung giờ EVN.
4. **05 Six Sigma SPC Lab:** Quan sát 30 lô đo kiểm `X-Bar & R`, phát hiện quy tắc Western Electric / Nelson và bấm bù dao CNC **`G10`** đưa chỉ số `Cpk` trở lại vùng đạt chuẩn (`>= 1.33`).
5. **06 Line Balancing (TOC):** Điều chỉnh thời gian chu kỳ hoặc số robot song song tại 5 trạm (`ST-01`..`ST-05`) hoặc dùng nút cân bằng tự động để loại bỏ điểm nghẽn vượt Customer Takt Time.
6. **07 Reliability & ISO 50001 BESS Lab:** Chọn tài sản trọng yếu (`CNC-01 Spindle Bearing`, `Robot-6A Harmonic Drive`, `Hydraulic Servo Press`, `Optical QA Laser`), kéo tham số Weibull (`t`, `β`, `η`) để tìm khoảng bảo trì tối ưu `t*`, và tinh chỉnh hệ BESS cắt đỉnh 24 giờ.

---

## 5. Phím Tắt & Xuất Báo Cáo (Keyboard Shortcuts & Exports)

| Phím Tắt / Nút | Chức Năng (Action) |
| :--- | :--- |
| Phím `1` đến `7` | Chuyển nhanh tới mô-đun SCADA tương ứng (`01` 3D Bay Floor đến `07` BESS & RUL). |
| Phím `Space` | Tạm dừng / Tiếp tục chu kỳ mô phỏng. |
| Phím `R` | Đặt lại góc máy 3D về `Bay Hero`, ánh sáng `Halogen Bay`, tắt cutaway. |
| Phím `L` | Chuyển đổi tức thì ngôn ngữ giao diện **English (`EN`) / Tiếng Việt (`VI`)**. |
| Phím `?` / `Esc` | Mở/đóng bảng phím tắt; nhấn `Esc` để đóng nhanh hộp thoại Tài Liệu hoặc Bản Quyền. |
| `CSV` / `JSON` / `A4 Report` | Tải tệp `aeroforge-shift-telemetry.csv`, `aeroforge-digital-twin-snapshot.json`, hoặc in hồ sơ ca sản xuất chuẩn khổ A4. |
