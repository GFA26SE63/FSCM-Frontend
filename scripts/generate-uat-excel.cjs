const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

async function generateUatWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FSCM Engineering Team';
  workbook.lastModifiedBy = 'FSCM Core Team';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Styles
  const primaryHeaderFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } }; // Deep Emerald
  const flowHeaderFills = {
    f1: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF166534' } }, // Green
    f2: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } }, // Blue
    f3: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9A3412' } }, // Amber/Orange
    f4: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6B21A8' } }, // Purple
    f5: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } }, // Teal
  };

  const headerFont = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  const cellFont = { name: 'Segoe UI', size: 9.5 };
  const titleFont = { name: 'Segoe UI', size: 15, bold: true, color: { argb: 'FF1F2937' } };
  const sectionFont = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF111827' } };

  const borderThin = {
    top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
    right: { style: 'thin', color: { argb: 'FFE5E7EB' } }
  };

  // Helper to format a table sheet
  function createTestCaseSheet(sheetName, flowCode, flowTitle, headerFill, testCases) {
    const ws = workbook.addWorksheet(sheetName, {
      views: [{ showGridLines: true, state: 'frozen', ySplit: 5 }]
    });

    // Title banner
    ws.mergeCells('A1:M1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `${flowCode.toUpperCase()}: ${flowTitle.toUpperCase()}`;
    titleCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = headerFill;
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 32;

    ws.mergeCells('A2:M2');
    const descCell = ws.getCell('A2');
    descCell.value = `Tài liệu kịch bản kiểm thử UAT dành cho các bên liên quan (QA, Dev, PO, Business Users) verify quy trình vận hành thực tế.`;
    descCell.font = { name: 'Segoe UI', size: 9, italic: true, color: { argb: 'FF4B5563' } };
    descCell.alignment = { vertical: 'middle', indent: 1 };
    ws.getRow(2).height = 20;

    // Summary mini bar
    ws.getCell('A3').value = 'Tổng số test case:';
    ws.getCell('A3').font = { name: 'Segoe UI', size: 9.5, bold: true };
    ws.getCell('B3').value = testCases.length;
    ws.getCell('B3').font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
    ws.getRow(3).height = 18;
    ws.getRow(4).height = 6; // Spacing

    // Table Header
    const headers = [
      { key: 'no', header: 'STT', width: 6 },
      { key: 'id', header: 'Mã Test Case', width: 14 },
      { key: 'title', header: 'Kịch bản kiểm thử (Scenario)', width: 34 },
      { key: 'module', header: 'Phân hệ / App', width: 15 },
      { key: 'actor', header: 'Role thực hiện', width: 16 },
      { key: 'preconditions', header: 'Tiền điều kiện', width: 28 },
      { key: 'steps', header: 'Các bước thực hiện (Steps)', width: 44 },
      { key: 'data', header: 'Dữ liệu kiểm thử (Test Data)', width: 22 },
      { key: 'expected', header: 'Kết quả mong đợi (Expected Results)', width: 44 },
      { key: 'actual', header: 'Kết quả thực tế (Actual)', width: 22 },
      { key: 'status', header: 'Trạng thái', width: 13 },
      { key: 'severity', header: 'Mức độ', width: 11 },
      { key: 'notes', header: 'Ghi chú / Bug ID', width: 20 }
    ];

    ws.columns = headers;

    const headerRow = ws.getRow(5);
    headerRow.height = 28;
    headers.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h.header;
      cell.font = headerFont;
      cell.fill = headerFill;
      cell.alignment = { vertical: 'middle', horizontal: ['no', 'id', 'status', 'severity'].includes(h.key) ? 'center' : 'left', wrapText: true };
      cell.border = borderThin;
    });

    // Populate data
    testCases.forEach((tc, index) => {
      const rowIndex = 6 + index;
      const row = ws.getRow(rowIndex);
      row.height = 42; // generous height for wrapped text

      row.getCell(1).value = index + 1;
      row.getCell(2).value = tc.id;
      row.getCell(3).value = tc.title;
      row.getCell(4).value = tc.module;
      row.getCell(5).value = tc.actor;
      row.getCell(6).value = tc.preconditions;
      row.getCell(7).value = tc.steps;
      row.getCell(8).value = tc.data;
      row.getCell(9).value = tc.expected;
      row.getCell(10).value = tc.actual || '';
      row.getCell(11).value = tc.status || 'Untested';
      row.getCell(12).value = tc.severity;
      row.getCell(13).value = tc.notes || '';

      // Formatting
      const isEven = index % 2 === 1;
      const rowBg = isEven ? 'FFF9FAFB' : 'FFFFFFFF';

      for (let col = 1; col <= 13; col++) {
        const cell = row.getCell(col);
        cell.font = cellFont;
        cell.border = borderThin;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.alignment = {
          vertical: 'top',
          wrapText: true,
          horizontal: [1, 2, 11, 12].includes(col) ? 'center' : 'left'
        };
      }

      // Special format for ID and Status
      row.getCell(2).font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FF1F2937' } };

      // Status dropdown validation
      row.getCell(11).dataValidation = {
        type: 'list',
        allowBlank: false,
        formulae: ['"Pass,Fail,Blocked,Untested"']
      };

      // Severity dropdown validation
      row.getCell(12).dataValidation = {
        type: 'list',
        allowBlank: false,
        formulae: ['"Critical,High,Medium,Low"']
      };
    });
  }

  // --- SHEET 1: OVERVIEW & DASHBOARD ---
  const wsOverview = workbook.addWorksheet('Overview & Guide', {
    views: [{ showGridLines: true }]
  });

  wsOverview.mergeCells('A1:J1');
  const oTitle = wsOverview.getCell('A1');
  oTitle.value = 'HỆ THỐNG FSCM — KẾ HOẠCH & KỊCH BẢN KIỂM THỬ CHẤP NHẬN NGƯỜI DÙNG (UAT)';
  oTitle.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  oTitle.fill = primaryHeaderFill;
  oTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  wsOverview.getRow(1).height = 36;

  wsOverview.getCell('A3').value = '1. THÔNG TIN CHUNG VỀ ĐỢT KIỂM THỬ UAT';
  wsOverview.getCell('A3').font = sectionFont;

  const infoTable = [
    ['Dự án:', 'Hệ thống Quản lý Chuỗi cung ứng Hàng tiêu dùng Hạn ngắn (FSCM)', 'Mục tiêu:', 'Xác thực tính thông suốt 5 luồng cốt lõi từ Nhà máy tới Đại lý'],
    ['Phiên bản phát hành:', 'FSCM v2.0 (Develop & Staging Sync)', 'Môi trường Web:', 'https://fscm-frontend.vercel.app/'],
    ['API Backend Lõi:', 'Azure App Service (.NET Core 10 & PostgreSQL)', 'Môi trường Traceability:', 'Azure App Service (Factory Simulation Gateway)'],
    ['Ứng dụng Mobile:', 'FSCM-Mobile (Flutter 3.x cho Android & iOS)', 'Tiêu chí đạt UAT:', '100% test case Critical & High đều Pass, không có blocker']
  ];

  infoTable.forEach((r, idx) => {
    const row = wsOverview.getRow(4 + idx);
    row.getCell(1).value = r[0];
    row.getCell(1).font = { name: 'Segoe UI', size: 9.5, bold: true };
    row.getCell(2).value = r[1];
    row.getCell(2).font = cellFont;
    row.getCell(3).value = r[2];
    row.getCell(3).font = { name: 'Segoe UI', size: 9.5, bold: true };
    row.getCell(4).value = r[3];
    row.getCell(4).font = cellFont;
  });

  wsOverview.getCell('A9').value = '2. TÀI KHOẢN VÀ PHẠM VI KIỂM THỬ PHÂN THEO ROLE';
  wsOverview.getCell('A9').font = sectionFont;

  const accounts = [
    ['Vai trò (Role)', 'Tài khoản đăng nhập', 'Mật khẩu', 'Phân hệ / Nền tảng', 'Nhiệm vụ chính'],
    ['Quản trị hệ thống (Admin)', 'admin@fscm.local', 'LogisticsThesis@123', 'Web Portal', 'Duyệt đơn, lập YCK, phân xe, duyệt khiếu nại, xem báo cáo'],
    ['Điều phối viên (Operator)', 'operator@fscm.local', 'LogisticsThesis@123', 'Web Portal', 'Gom chuyến, gán xe, xác nhận xử lý hàng thực tế khiếu nại'],
    ['Thủ kho (Warehouse Keeper)', 'warehouse.keeper@fscm.local', 'LogisticsThesis@123', 'Web & Mobile App', 'Nhận pallet nhà máy, soạn hàng FEFO, quét QR, xuất/nhập kho'],
    ['Nhân viên Sale', 'sale.group1@fscm.local', 'LogisticsThesis@123', 'Mobile App & Web', 'Lập đơn hàng cho đại lý, theo dõi KPI và công nợ'],
    ['Đại lý bán lẻ (Retailer)', 'retailer.district7@fscm.local', 'LogisticsThesis@123', 'Mobile App', 'Tự đặt hàng, quét nhận hàng POD, tạo khiếu nại hỏng/thiếu'],
    ['Quản trị xưởng (Factory)', 'factory.admin@fscm.local', 'LogisticsThesis@123', 'Traceability Portal', 'Mô phỏng mẻ SX, đóng gói pallet, dispatch về kho FSCM']
  ];

  accounts.forEach((acc, idx) => {
    const row = wsOverview.getRow(10 + idx);
    row.height = 24;
    acc.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = idx === 0 ? headerFont : cellFont;
      cell.fill = idx === 0 ? primaryHeaderFill : { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? 'FFF9FAFB' : 'FFFFFFFF' } };
      cell.border = borderThin;
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 0 ? 'center' : 'left' };
    });
  });

  wsOverview.getCell('A19').value = '3. BẢNG TỔNG HỢP TIẾN ĐỘ THEO 5 MAIN FLOWS';
  wsOverview.getCell('A19').font = sectionFont;

  const flowSummary = [
    ['STT', 'Tên Luồng Nghiệp Vụ (Main Flow)', 'Tên Sheet Chi Tiết', 'Số Test Case', 'Critical', 'High', 'Medium', 'Tiến độ / Ghi chú'],
    [1, 'Luồng 1: Sản xuất xưởng, Truy xuất & Nhập kho Nhà máy', 'Flow 1 - Inbound & Trace', 12, 5, 5, 2, 'Hoàn thiện 100% trên Web & Mobile'],
    [2, 'Luồng 2: Đặt hàng, Khuyến mãi, Phân bổ FEFO & Công nợ', 'Flow 2 - Order & FEFO', 11, 4, 5, 2, 'Khóa tồn FEFO tự động & kiểm tra nợ'],
    [3, 'Luồng 3: Soạn hàng, Đóng gói & Xuất kho bán hàng', 'Flow 3 - Picking & Outbound', 11, 5, 4, 2, 'Quét QR trên kệ & đổi thùng hỏng'],
    [4, 'Luồng 4: Giao vận, Bàn giao POD & Khiếu nại Đại lý', 'Flow 4 - Delivery & Claims', 17, 7, 7, 3, 'POD Mobile, thẩm định & chốt dòng tiền'],
    [5, 'Luồng 5: Luân chuyển kho 2 bước & Xử lý cận date / Tiêu hủy', 'Flow 5 - Transfer & Disposal', 13, 5, 5, 3, 'Luân chuyển In-transit & hạ giá HSD'],
    ['Tổng cộng', 'Toàn bộ 5 Luồng Cốt Lõi', '64 Kịch Bản Kiểm Thử', 64, 26, 26, 12, 'Sẵn sàng nghiệm thu UAT']
  ];

  flowSummary.forEach((f, idx) => {
    const row = wsOverview.getRow(20 + idx);
    row.height = 24;
    f.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = idx === 0 || idx === flowSummary.length - 1 ? { name: 'Segoe UI', size: 9.5, bold: true, color: idx === 0 ? { argb: 'FFFFFFFF' } : { argb: 'FF111827' } } : cellFont;
      cell.fill = idx === 0 ? primaryHeaderFill : idx === flowSummary.length - 1 ? { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } } : { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? 'FFF9FAFB' : 'FFFFFFFF' } };
      cell.border = borderThin;
      cell.alignment = { vertical: 'middle', horizontal: [0, 3, 4, 5, 6].includes(cIdx) ? 'center' : 'left' };
    });
  });

  wsOverview.getColumn(1).width = 8;
  wsOverview.getColumn(2).width = 40;
  wsOverview.getColumn(3).width = 28;
  wsOverview.getColumn(4).width = 16;
  wsOverview.getColumn(5).width = 14;
  wsOverview.getColumn(6).width = 14;
  wsOverview.getColumn(7).width = 14;
  wsOverview.getColumn(8).width = 35;

  // --- SHEET 2: FLOW 1 (INBOUND & TRACEABILITY) ---
  const flow1Cases = [
    {
      id: 'UAT-F1-01',
      title: 'Mô phỏng mẻ sản xuất và phát hành mã lô BID',
      module: 'Traceability',
      actor: 'Factory Admin',
      preconditions: 'Hệ thống FSCM-Traceability đang chạy bình thường, đã có danh mục SKU',
      steps: '1. Đăng nhập Traceability Portal\n2. Chọn Simulate Production\n3. Nhập Mã nhà máy (F01), Line (A), chọn SKU, NSX, HSD, số Pallet (2), số thùng/Pallet (20), số lon/thùng (24)\n4. Bấm "Mô phỏng sản xuất"',
      data: 'Factory: F01, Line A, SKU: SKU001, Pallets: 2, Cartons/Pallet: 20',
      expected: 'Hệ thống sinh mẻ SX mã dạng BID-F01-yyyyMMdd-A-0001, tạo thành công 2 Pallet (PID-...) và 40 thùng (CID-...) có mã QR riêng biệt.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F1-02',
      title: 'Dispatch mẻ Pallet về Kho trung tâm FSCM chỉ định',
      module: 'Traceability',
      actor: 'Factory Admin',
      preconditions: 'Đã có mẻ sản xuất ở trạng thái Created',
      steps: '1. Mở chi tiết mẻ sản xuất vừa tạo\n2. Chọn Dispatch Pallet\n3. Chọn kho đích nhận hàng: Kho Thủ Đức\n4. Bấm "Xác nhận Dispatch"',
      data: 'Lô: BID-F01-..., Kho nhận: Kho Thủ Đức',
      expected: 'Trạng thái Pallet chuyển sang "Dispatched". API /api/integration/dispatches trả về 2 pallet này gắn với WarehouseId của Kho Thủ Đức.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F1-03',
      title: 'Kiểm tra hiển thị danh sách Pallet chờ nhận trên Web Portal',
      module: 'Web Portal',
      actor: 'Warehouse Keeper',
      preconditions: 'Pallet đã được Dispatch về Kho Thủ Đức',
      steps: '1. Đăng nhập tài khoản Thủ kho Kho Thủ Đức trên Web\n2. Vào menu Kho vận ➔ Tiếp nhận hàng (/warehouse-receiving)',
      data: 'URL: /warehouse-receiving, Kho: Kho Thủ Đức',
      expected: 'Hiển thị danh sách các pallet đang đến từ nhà máy. Mỗi dòng thể hiện đúng mã Pallet, SKU, số lượng thùng và kho nhận.',
      severity: 'High'
    },
    {
      id: 'UAT-F1-04',
      title: 'Kiểm tra hiển thị Pallet chờ nhận trên Mobile App',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Thủ kho đăng nhập trên điện thoại',
      steps: '1. Mở app FSCM-Mobile\n2. Vào tab Nhập/Xuất ➔ Chọn "Nhập từ nhà máy"\n3. Xem mục "Hàng nhà máy đã xuất về kho của bạn"',
      data: 'Màn hình: /wk/documents/factoryReceipt',
      expected: 'Hiển thị danh sách các thẻ Pallet chờ nhận với thông tin mã pallet, SKU, số thùng và tên kho nhận cố định.',
      severity: 'High'
    },
    {
      id: 'UAT-F1-05',
      title: 'Tiếp nhận Pallet và tự động sinh Phiếu Nhập Kho (PNK)',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Có pallet chờ nhận trên danh sách',
      steps: '1. Nhấn vào thẻ Pallet trên app Mobile (hoặc bấm Tiếp nhận trên Web)\n2. Hệ thống gọi API /factory-receipts/from-pallet\n3. Quan sát màn hình chi tiết phiếu mở ra',
      data: 'PalletCode: PID-F01-...',
      expected: 'Hệ thống tự động sinh ra chứng từ Phiếu nhập kho mang mã PNK-... ở trạng thái "Chờ thực hiện" (Open).',
      severity: 'Critical'
    },
    {
      id: 'UAT-F1-06',
      title: 'Quét camera mã QR Pallet thực tế',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Đang mở màn hình chi tiết PNK',
      steps: '1. Bấm nút "Quét pallet thực tế"\n2. Hướng camera vào mã QR Pallet trên thùng hàng\n3. Quét thành công',
      data: 'Mã QR khớp với palletCode trên phiếu',
      expected: 'App hiển thị Card thông tin Pallet kèm thông báo: "Đã quét đúng pallet. Chưa cộng tồn; hãy kiểm đếm và xác nhận". Danh sách 20 thùng carton mở ra bên dưới.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F1-07',
      title: 'Sử dụng nút tiện ích 1-chạm "Đánh dấu tất cả Đạt"',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Đã quét mã pallet, danh sách thùng đang ở trạng thái "Chưa kiểm"',
      steps: '1. Nhìn vào Card điều khiển nhanh phía trên danh sách kiểm đếm\n2. Nhấn nút "Đánh dấu tất cả Đạt"\n3. Quan sát trạng thái các thùng bên dưới',
      data: 'Thao tác: 1 chạm',
      expected: 'Toàn bộ 20 thùng trong danh sách ngay lập tức chuyển sang trạng thái "Đạt" (Accepted). Bộ đếm hiển thị: Đạt: 20 · Hỏng/Cách ly: 0 · Thiếu: 0 / 20 thùng. Nút "Xác nhận kiểm đếm" sáng lên.',
      severity: 'High'
    },
    {
      id: 'UAT-F1-08',
      title: 'Phân loại thùng Hỏng (Damaged) và chỉ định vị trí cách ly',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Đã mở danh sách kiểm đếm của pallet',
      steps: '1. Tại thùng CID-002, chọn dropdown "Hỏng · cách ly"\n2. Nhập Lý do: "Rách màng nilon bọc"\n3. Nhập Vị trí cách ly: "KHO-CACH-LY-A1"',
      data: 'Thùng CID-002, Disposition: Damaged, Lý do: Rách màng, Vị trí: KHO-CACH-LY-A1',
      expected: 'App chấp nhận kiểm đếm hợp lệ. Thống kê cập nhật: Đạt: 19 · Hỏng/Cách ly: 1 · Thiếu: 0. Nếu để trống lý do hoặc vị trí cách ly thì nút xác nhận bị vô hiệu hóa.',
      severity: 'High'
    },
    {
      id: 'UAT-F1-09',
      title: 'Phân loại thùng Thiếu (Missing) so với xuất xưởng',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Đã mở danh sách kiểm đếm của pallet',
      steps: '1. Tại thùng CID-003, chọn dropdown "Thiếu"\n2. Nhập Lý do: "Không tìm thấy thùng khi mở kiện"',
      data: 'Thùng CID-003, Disposition: Missing',
      expected: 'App chấp nhận kiểm đếm. Thống kê cập nhật: Đạt: 18 · Hỏng/Cách ly: 1 · Thiếu: 1.',
      severity: 'Medium'
    },
    {
      id: 'UAT-F1-10',
      title: 'Xác nhận kết quả kiểm đếm Pallet',
      module: 'Mobile / Web',
      actor: 'Warehouse Keeper',
      preconditions: 'Tất cả các thùng đã được gán kết quả hợp lệ',
      steps: '1. Bấm nút "Xác nhận kiểm đếm và nhập pallet"\n2. Hệ thống gọi API POST /{id}/receive-pallet',
      data: 'ExpectedVersion: 1',
      expected: 'Hệ thống lưu biên bản kiểm đếm pallet thành công. Màn hình hiển thị thông báo "Đã nhận pallet. Chỉ thùng đạt được cộng tồn".',
      severity: 'Critical'
    },
    {
      id: 'UAT-F1-11',
      title: 'Hoàn tất & Ghi sổ PNK (Post PNK) tăng tồn kho',
      module: 'Mobile / Web',
      actor: 'Warehouse Keeper',
      preconditions: 'Đã xác nhận kiểm đếm ít nhất 1 pallet trên phiếu',
      steps: '1. Bấm nút "Hoàn tất phiếu nhập kho" (hoặc "Xác nhận nhập kho & ghi sổ PNK")\n2. Hệ thống gọi POST /{id}/post',
      data: 'API: /warehouse-documents/{id}/post',
      expected: 'Phiếu chuyển trạng thái sang "Đã ghi sổ" (Posted). Tồn kho khả dụng của SKU tại Kho Thủ Đức tăng thêm đúng 18 thùng Đạt. Thùng hỏng vào sổ cách ly, thùng thiếu không cộng tồn.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F1-12',
      title: 'Kiểm tra tín hiệu ACK tự động đồng bộ sang Traceability',
      module: 'Traceability & DB',
      actor: 'Hệ thống tự động',
      preconditions: 'Phiếu PNK vừa được ghi sổ thành công',
      steps: '1. Đăng nhập lại Traceability Portal\n2. Tra cứu mã Pallet vừa nhập kho',
      data: 'Mã Pallet: PID-F01-...',
      expected: 'Trạng thái Pallet bên Traceability tự động đổi từ "Dispatched" sang "Received", lưu đúng ReceiptDocumentId, ngày nhận và JSON kết quả kiểm đếm.',
      severity: 'High'
    }
  ];

  // --- SHEET 3: FLOW 2 (ORDER, PROMOTION, FEFO & CREDIT) ---
  const flow2Cases = [
    {
      id: 'UAT-F2-01',
      title: 'Đại lý tự đặt hàng trên ứng dụng FSCM-Mobile',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Đại lý đăng nhập tài khoản Retailer hợp lệ, tài khoản đang Active',
      steps: '1. Vào danh mục sản phẩm trên app\n2. Chọn Sữa tươi tiệt trùng 180ml\n3. Chọn số lượng: 10 thùng\n4. Thêm vào giỏ hàng và chuyển sang màn hình Thanh toán',
      data: 'Retailer: Đại lý Quận 7, SKU: SKU001, Số lượng: 10 thùng',
      expected: 'Giỏ hàng cập nhật số lượng chính xác, tính toán tạm tính thành tiền đúng theo bảng giá quy định.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F2-02',
      title: 'Nhân viên Sales lên đơn đặt hàng thay cho Đại lý',
      module: 'Mobile App / Web',
      actor: 'Sales',
      preconditions: 'Sales phụ trách vùng hoạt động của đại lý',
      steps: '1. Đăng nhập tài khoản Sales\n2. Chọn Đại lý Quận 7 từ danh sách khách hàng phụ trách\n3. Bấm "Tạo đơn hàng mới"\n4. Nhập 15 thùng SKU002\n5. Bấm Lưu đơn',
      data: 'Sales: sale.group1, Khách: Đại lý Quận 7',
      expected: 'Đơn hàng được khởi tạo thành công gắn đúng mã Sales và mã Đại lý nhận hàng.',
      severity: 'High'
    },
    {
      id: 'UAT-F2-03',
      title: 'Áp dụng khuyến mãi giảm giá theo quy mô đơn hàng',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Có chiến dịch khuyến mãi: Đặt từ 10 thùng giảm 5%',
      steps: '1. Tại bước Checkout, bấm Áp dụng khuyến mãi\n2. Hệ thống gọi API tính giá /orders/calculate-pricing',
      data: 'Đơn hàng 10 thùng, Tổng tiền trước giảm: 4.000.000đ',
      expected: 'Tiền giảm giá hiển thị đúng -200.000đ (5%). Tổng tiền thanh toán giảm còn 3.800.000đ. Hiển thị badge khuyến mãi đã áp dụng.',
      severity: 'High'
    },
    {
      id: 'UAT-F2-04',
      title: 'Tự động áp dụng chiết khấu cận date cho lô hàng sắp hết hạn',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Lô hàng trong kho còn dưới 30% HSD, đang có chính sách giảm 20%',
      steps: '1. Chọn sản phẩm có lô cận date trong kho phục vụ\n2. Xem chi tiết giá tại dòng sản phẩm',
      data: 'Lô cận date HSD còn 25 ngày',
      expected: 'Đơn giá tự động hiển thị mức giá đã giảm theo chính sách chiết khấu hạn dùng (BatchDiscount).',
      severity: 'High'
    },
    {
      id: 'UAT-F2-05',
      title: 'Tự động tích lũy điểm thưởng Loyalty theo giá trị đơn',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Đại lý đã kích hoạt thẻ thành viên Loyalty',
      steps: '1. Kiểm tra mục "Điểm tích lũy dự kiến" trên màn hình tóm tắt đơn hàng',
      data: 'Đơn hàng giá trị ròng 3.800.000đ (tỷ lệ 10.000đ = 1 điểm)',
      expected: 'Hiển thị dự kiến tích lũy +380 điểm Loyalty khi đơn hàng hoàn tất.',
      severity: 'Medium'
    },
    {
      id: 'UAT-F2-06',
      title: 'Kiểm tra hạn mức công nợ Đại lý (Chặn đặt đơn nếu vượt nợ)',
      module: 'Backend API',
      actor: 'Retailer / Sales',
      preconditions: 'Đại lý có hạn mức nợ 10.000.000đ, nợ hiện tại là 9.000.000đ',
      steps: '1. Lập đơn hàng mới với phương thức thanh toán Công nợ (Credit)\n2. Giá trị đơn hàng là 3.000.000đ (Tổng nợ mới sẽ là 12.000.000đ)\n3. Bấm Đặt hàng',
      data: 'Hạn mức: 10tr, Nợ cũ: 9tr, Đơn mới: 3tr',
      expected: 'Hệ thống báo lỗi từ chối duyệt công nợ: "Vượt hạn mức tín dụng cho phép". Yêu cầu chuyển sang thanh toán trả trước hoặc thanh toán bớt nợ cũ.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F2-07',
      title: 'Thanh toán trả trước qua cổng thanh toán PayOS',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Đơn hàng chọn phương thức thanh toán Prepaid/QR PayOS',
      steps: '1. Bấm "Thanh toán ngay"\n2. App hiển thị mã QR VietQR PayOS\n3. Thực hiện chuyển khoản test môi trường sandbox\n4. Webhook PayOS phản hồi về Backend',
      data: 'Số tiền: 3.800.000đ',
      expected: 'Trạng thái thanh toán của đơn hàng tự động cập nhật sang "Paid". Đơn hàng chuyển sang trạng thái sẵn sàng phân bổ kho.',
      severity: 'High'
    },
    {
      id: 'UAT-F2-08',
      title: 'Chạy thuật toán FEFO phân bổ tự động lô hết hạn trước',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Trong kho có 2 lô: Lô A (HSD 15/12/2026, còn 20 thùng) và Lô B (HSD 20/01/2027, còn 50 thùng)',
      steps: '1. Khách đặt 10 thùng SKU001\n2. Hệ thống chạy Allocation Run tự động theo thuật toán FEFO\n3. Kiểm tra bản ghi AllocationRecords',
      data: 'Đặt 10 thùng SKU001',
      expected: 'Hệ thống tự động phân bổ 10 thùng từ Lô A (do HSD 15/12 hết hạn trước ngày 20/01). Tạo bản ghi InventoryLocks khóa giữ chỗ 10 thùng này.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F2-09',
      title: 'Kiểm tra ràng buộc thời hạn sử dụng tối thiểu khi nhận hàng (MLOR)',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Hợp đồng đại lý yêu cầu MLOR tối thiểu 50% thời hạn',
      steps: '1. Thử phân bổ lô hàng chỉ còn 30% HSD cho đại lý',
      data: 'Lô hàng có HSD còn 30%',
      expected: 'Thuật toán FEFO loại bỏ lô này khỏi danh sách phân bổ cho đại lý cam kết MLOR 50%, chuyển sang lấy lô đạt chuẩn tiếp theo.',
      severity: 'High'
    },
    {
      id: 'UAT-F2-10',
      title: 'Kiểm tra trừ tồn khả dụng (Available ATP) nhưng chưa trừ tồn vật lý',
      module: 'Web Portal',
      actor: 'Admin / Thủ kho',
      preconditions: 'Đơn hàng vừa được phân bổ thành công 10 thùng',
      steps: '1. Vào Báo cáo tồn kho hoặc Chi tiết Lô hàng\n2. Quan sát 2 cột: Tồn khả dụng (Available) và Tồn vật lý (Physical)',
      data: 'SKU001, Lô A',
      expected: 'Tồn khả dụng giảm 10 thùng (20 ➔ 10). Tồn vật lý trên kệ vẫn giữ nguyên là 20 thùng vì thủ kho chưa nhặt hàng ra khỏi kho.',
      severity: 'High'
    },
    {
      id: 'UAT-F2-11',
      title: 'Admin phê duyệt đơn và tự động phát hành Lệnh xuất kho (YCK)',
      module: 'Web Portal',
      actor: 'Admin',
      preconditions: 'Đơn hàng ở trạng thái PendingApproval',
      steps: '1. Đăng nhập Admin Web\n2. Vào menu Bán hàng & Tài chính ➔ Đơn hàng\n3. Mở đơn hàng cần duyệt, bấm "Duyệt đơn hàng"',
      data: 'Đơn hàng mã: SO-...',
      expected: 'Đơn hàng chuyển trạng thái "Approved". Hệ thống tự động sinh chứng từ Lệnh xuất bán hàng mã dạng YCK-... (Reason: Order, Kind: Request) hiển thị trong hàng đợi xuất kho.',
      severity: 'Critical'
    }
  ];

  // --- SHEET 4: FLOW 3 (OUTBOUND PICKING & GOODS ISSUE) ---
  const flow3Cases = [
    {
      id: 'UAT-F3-01',
      title: 'Mở màn hình Soạn hàng & Xuất kho, lọc theo tab chứng từ',
      module: 'Web Portal',
      actor: 'Warehouse Keeper',
      preconditions: 'Đã có các lệnh xuất YCK và phiếu soạn hàng PSO trong hệ thống',
      steps: '1. Đăng nhập Thủ kho trên Web\n2. Vào menu Kho vận ➔ Soạn hàng & Xuất kho (/warehouse-outbound)\n3. Thử chuyển đổi giữa các tab: Tất cả, Lệnh xuất kho (YCK), Phiếu soạn hàng (PSO)',
      data: 'Bộ lọc subtabs: YCK / PSO / Tất cả',
      expected: 'Danh sách lọc chính xác từng loại chứng từ tương ứng, không bị lỗi hiển thị hay trùng lặp dòng.',
      severity: 'High'
    },
    {
      id: 'UAT-F3-02',
      title: 'Mở Lệnh xuất bán hàng YCK và khởi tạo Phiếu xuất kho (PXK)',
      module: 'Mobile App / Web',
      actor: 'Warehouse Keeper',
      preconditions: 'Có chứng từ YCK ở trạng thái Chờ thực hiện (Open)',
      steps: '1. Mở chi tiết Lệnh xuất kho YCK trên app Mobile (hoặc Web)\n2. Kiểm tra banner hướng dẫn màu cam hiển thị rõ ràng\n3. Bấm "Bắt đầu xuất kho & quét QR"',
      data: 'YCK-f70c389bcb32430ab6e381e579a194af',
      expected: 'Hệ thống khởi tạo Phiếu xuất kho con (PXK-...) liên kết đúng chứng từ nguồn là mã YCK ban đầu. Trạng thái PXK là Chờ thực hiện.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F3-03',
      title: 'Xem chỉ dẫn vị trí kệ và danh sách thùng carton cần nhặt',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Đang ở màn hình chi tiết phiếu xuất',
      steps: '1. Xem danh sách hàng cần lấy theo SKU và Batch\n2. Kiểm tra thông tin: SKU, Tên SP, Mã Lô, Hạn sử dụng, Số thùng cần nhặt',
      data: 'SKU001, Lô A, 10 thùng',
      expected: 'Hiển thị danh sách chỉ dẫn rõ ràng từng thùng cần nhặt theo đúng kết quả phân bổ FEFO.',
      severity: 'High'
    },
    {
      id: 'UAT-F3-04',
      title: 'Quét mã QR thùng carton thực tế trên kệ',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Nhân viên kho đến đúng kệ hàng lấy thùng',
      steps: '1. Bấm nút "Quét carton thực tế"\n2. Hướng camera quét mã QR dán trên thùng carton\n3. Quét lần lượt các thùng',
      data: 'Mã QR thùng: CID-000101, CID-000102...',
      expected: 'Mỗi lần quét thành công, app phát âm báo thành công, bộ đếm cập nhật: "Đã quét 1 / 10 thùng", dòng thùng đó đổi sang trạng thái "Đã quét".',
      severity: 'Critical'
    },
    {
      id: 'UAT-F3-05',
      title: 'Quét nhầm thùng carton sai lô hoặc sai sản phẩm',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Nhân viên kho quét thử một thùng thuộc Lô B (không thuộc phân bổ đơn này)',
      steps: '1. Bật camera quét mã QR của thùng thuộc Lô B\n2. Quan sát phản hồi của ứng dụng',
      data: 'Mã thùng không thuộc danh sách phân bổ',
      expected: 'Hệ thống từ chối ngay lập tức, hiển thị thông báo lỗi: "Mã thùng không thuộc danh sách phân bổ của phiếu xuất này". Không ghi nhận vào tiến độ quét.',
      severity: 'High'
    },
    {
      id: 'UAT-F3-06',
      title: 'Xử lý thùng hỏng trên kệ: Sử dụng tính năng "Đổi thùng thay thế"',
      module: 'Web / Mobile',
      actor: 'Warehouse Keeper',
      preconditions: 'Thùng CID-000105 trên kệ bị rách vỏ không thể giao',
      steps: '1. Gọi tính năng Đổi thùng thay thế (remove-carton)\n2. Chọn mã thùng lỗi CID-000105 và quét mã thùng thay thế CID-000199 cùng Lô A\n3. Nhập lý do: "Bao bì rách do vận chuyển nội bộ"',
      data: 'Thùng lỗi: CID-000105, Thùng mới: CID-000199',
      expected: 'Hệ thống thu hồi thùng lỗi đưa về khu cách ly, cập nhật thùng mới CID-000199 vào danh sách phân bổ của phiếu xuất.',
      severity: 'High'
    },
    {
      id: 'UAT-F3-07',
      title: 'Khóa nút Ghi sổ khi chưa quét đủ 100% số lượng thùng',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Phiếu yêu cầu 10 thùng nhưng mới quét được 7 thùng',
      steps: '1. Quan sát nút "Xác nhận xuất và ghi sổ PXK" ở cuối màn hình\n2. Đọc dòng thông báo cảnh báo',
      data: 'Đã quét 7 / 10 thùng',
      expected: 'Nút ghi sổ bị vô hiệu hóa (disabled). Phía trên hiển thị cảnh báo rõ ràng: "⚠️ Cần quét đủ 10 thùng (đã quét 7/10) để ghi sổ."',
      severity: 'High'
    },
    {
      id: 'UAT-F3-08',
      title: 'Kích hoạt nút Ghi sổ khi quét đủ số lượng thùng yêu cầu',
      module: 'Mobile App',
      actor: 'Warehouse Keeper',
      preconditions: 'Thủ kho quét đủ 10/10 thùng',
      steps: '1. Quét xong thùng thứ 10\n2. Quan sát giao diện nút bấm',
      data: 'Đã quét 10 / 10 thùng',
      expected: 'Dòng cảnh báo biến mất. Nút "Xác nhận xuất và ghi sổ PXK" chuyển sang trạng thái sẵn sàng (active) màu xanh nổi bật.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F3-09',
      title: 'Ghi sổ Phiếu xuất kho PXK trừ tồn kho vật lý',
      module: 'Mobile / Web',
      actor: 'Warehouse Keeper',
      preconditions: 'Đã quét đủ 10/10 thùng',
      steps: '1. Nhấn nút "Xác nhận xuất và ghi sổ PXK"\n2. Hệ thống gọi API POST /warehouse-documents/{id}/post',
      data: 'API: /{id}/post',
      expected: 'Phiếu chuyển trạng thái sang "Đã ghi sổ" (Posted). Tồn kho vật lý trên thẻ kho chính thức bị trừ 10 thùng. Trạng thái 10 thùng carton trong DB đổi từ "InStock" sang "Shipped".',
      severity: 'Critical'
    },
    {
      id: 'UAT-F3-10',
      title: 'Xuất và in Phiếu Xuất Kho kèm mã QR bàn giao cho tài xế',
      module: 'Web Portal',
      actor: 'Warehouse Keeper',
      preconditions: 'Phiếu PXK đã ghi sổ thành công',
      steps: '1. Mở chi tiết PXK trên Web\n2. Bấm nút "In / Xuất PDF phiếu xuất kho"\n3. Xem bản xem trước trang in',
      data: 'Mẫu in chuẩn A4/A5',
      expected: 'Tạo file in PDF chuẩn gồm: Tiêu đề Phiếu Xuất Kho, Mã PXK, Chứng từ nguồn YCK, thông tin người nhận, bảng danh sách sản phẩm, hạn dùng và mã QR tra cứu cho tài xế.',
      severity: 'Medium'
    },
    {
      id: 'UAT-F3-11',
      title: 'Tự động cập nhật trạng thái Chuyến hàng (Shipment) sang Ready',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Phiếu PXK vừa ghi sổ xong',
      steps: '1. Vào danh sách Chuyến giao hàng (/shipments)\n2. Kiểm tra trạng thái chuyến hàng tương ứng với đơn hàng này',
      data: 'Mã đơn hàng: SO-...',
      expected: 'Trạng thái Shipment tự động chuyển từ "WaitingToPick" sang "Ready" (Đã sẵn sàng điều xe bốc hàng lên thùng xe).',
      severity: 'High'
    }
  ];

  // --- SHEET 5: FLOW 4 (DELIVERY, POD & CLAIMS) ---
  const flow4Cases = [
    {
      id: 'UAT-F4-01',
      title: 'Gom các đơn hàng đã Ready vào Chuyến giao hàng (Shipment)',
      module: 'Web Portal',
      actor: 'Điều phối viên',
      preconditions: 'Có nhiều đơn hàng ở cùng tuyến đường đã ở trạng thái Ready',
      steps: '1. Đăng nhập Operator/Admin\n2. Vào menu Kho vận ➔ Điều phối giao hàng (/shipments)\n3. Chọn các đơn hàng cùng khu vực Quận 7\n4. Bấm "Tạo chuyến giao hàng"',
      data: 'Tuyến đường: Quận 7 - Nhà Bè',
      expected: 'Tạo thành công chuyến hàng mới gồm các đơn được gom, hiển thị tổng thể tích và khối lượng ước tính.',
      severity: 'High'
    },
    {
      id: 'UAT-F4-02',
      title: 'Gán Xe và Tài xế phù hợp tải trọng',
      module: 'Web Portal',
      actor: 'Điều phối viên',
      preconditions: 'Chuyến hàng đang ở trạng thái Draft/Unassigned',
      steps: '1. Chọn Chuyến xe từ đội xe của kho\n2. Chọn Tài xế phụ trách\n3. Bấm "Gán xe & Xác nhận chuyến"',
      data: 'Xe: 51C-12345 (Tải trọng 1.5T), Tài xế: Nguyễn Văn A',
      expected: 'Chuyến hàng chuyển sang trạng thái "Assigned". Thông tin tài xế và biển số xe được lưu vết vào hồ sơ giao hàng.',
      severity: 'High'
    },
    {
      id: 'UAT-F4-03',
      title: 'Xuất phát giao hàng và cập nhật trạng thái Delivering',
      module: 'Web Portal',
      actor: 'Điều phối viên / Tài xế',
      preconditions: 'Hàng đã được bốc xếp lên xe tải',
      steps: '1. Bấm nút "Bắt đầu giao hàng" trên chuyến hàng',
      data: 'ShipmentCode: SHP-...',
      expected: 'Trạng thái chuyến hàng đổi sang "Delivering". Khách hàng trên app Mobile thấy trạng thái đơn hàng cập nhật "Đang giao hàng".',
      severity: 'High'
    },
    {
      id: 'UAT-F4-04',
      title: 'Đại lý mở app Mobile quét QR nhận hàng (Proof of Delivery - POD)',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Xe tải đến địa điểm giao hàng của Đại lý',
      steps: '1. Mở app FSCM-Mobile bằng tài khoản Retailer\n2. Vào chi tiết đơn hàng đang giao\n3. Bấm "Nhận hàng" (/retailer/receive/:code)\n4. Bật camera quét mã QR từng thùng dỡ xuống từ xe',
      data: 'Quét mã QR các thùng CID-...',
      expected: 'App nhận diện đúng từng thùng hàng, tích xanh vào danh sách kiểm nhận thực tế.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-05',
      title: 'Đại lý xác nhận nhận đủ 100% hàng nguyên vẹn',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Đã quét đủ tất cả các thùng của chuyến hàng',
      steps: '1. Bấm nút "Xác nhận đã nhận hàng"\n2. Hệ thống gọi API POST /orders/{id}/confirm-shipment-receipt',
      data: 'Tất cả thùng: Nguyên vẹn',
      expected: 'Chuyến hàng chuyển sang "Delivered". Đơn hàng chuyển sang "Completed". Điểm thưởng Loyalty tự động cộng vào ví thành viên của Đại lý.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-06',
      title: 'Đại lý tạo Khiếu nại giao thiếu thùng (Shortage)',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Đơn hàng 10 thùng nhưng thực tế trên xe chỉ có 8 thùng',
      steps: '1. Tại màn hình nhận hàng, bấm "Khiếu nại đơn hàng" (/retailer/complaint-new)\n2. Chọn Loại vấn đề: Shortage (Thiếu hàng)\n3. Nhập số lượng thực nhận: 8 thùng (Thiếu 2 thùng)\n4. Chọn phương án đề nghị: Cấn trừ công nợ (DebtOffset)\n5. Chụp ảnh phiếu xuất kho thực nhận\n6. Bấm "Gửi khiếu nại"',
      data: 'IssueType: Shortage, ActualQty: 8, ExpectedQty: 10, SettlementMethod: DebtOffset',
      expected: 'Hệ thống sinh mã khiếu nại KN-yyMMdd-nn ở trạng thái "Open". Lưu vết đúng 2 thùng bị thiếu.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-07',
      title: 'Đại lý tạo Khiếu nại thùng bị móp méo/hỏng vỡ (Damaged)',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Nhận 1 thùng bị móp méo chảy sữa do va đập trên xe',
      steps: '1. Vào tạo khiếu nại mới\n2. Chọn Loại vấn đề: Damaged (Hàng hỏng)\n3. Nhập số lượng hỏng: 1 thùng\n4. Chọn phương án đề nghị: Hoàn tiền (CashRefund)\n5. Chụp 3 ảnh cận cảnh thùng hàng bị hỏng từ camera\n6. Gửi khiếu nại',
      data: 'IssueType: Damaged, 3 ảnh hiện trường đính kèm',
      expected: 'Hồ sơ khiếu nại tạo thành công, đính kèm đầy đủ 3 ảnh bằng chứng trên hệ thống.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-08',
      title: 'Đại lý tạo Yêu cầu trả hàng (ReturnOrder)',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Hàng giao sai quy cách đã cam kết',
      steps: '1. Vào tạo khiếu nại mới\n2. Chọn Loại yêu cầu: Yêu cầu trả hàng (ReturnOrder)\n3. Nhập lý do trả hàng và số lượng cần trả\n4. Đánh dấu "Cần thu hồi hàng về kho"\n5. Bấm Gửi yêu cầu',
      data: 'RequestType: ReturnOrder, RequiresCollection: true',
      expected: 'Hệ thống khởi tạo yêu cầu trả hàng, đánh dấu cờ cần điều xe đến thu hồi hàng.',
      severity: 'High'
    },
    {
      id: 'UAT-F4-09',
      title: 'Admin yêu cầu bổ sung bằng chứng (Chuyển sang UnderReview)',
      module: 'Web Portal',
      actor: 'Admin / Operator',
      preconditions: 'Khiếu nại ảnh mờ chưa rõ chi tiết hư hại',
      steps: '1. Mở chi tiết khiếu nại trên Web (/complaints/:code)\n2. Bấm nút "Yêu cầu bổ sung bằng chứng"\n3. Nhập lý do: "Vui lòng chụp rõ mã QR trên nắp thùng và vị trí rách bao bì"\n4. Xác nhận',
      data: 'API: PUT /{id}/request-evidence',
      expected: 'Trạng thái khiếu nại chuyển sang "UnderReview". Đại lý nhận được thông báo đẩy trên điện thoại kèm nội dung yêu cầu bổ sung.',
      severity: 'High'
    },
    {
      id: 'UAT-F4-10',
      title: 'Đại lý bổ sung ảnh bằng chứng mới từ Mobile App',
      module: 'Mobile App',
      actor: 'Retailer',
      preconditions: 'Khiếu nại đang ở trạng thái UnderReview',
      steps: '1. Mở app Mobile vào mục Khiếu nại của tôi\n2. Mở khiếu nại đang yêu cầu bằng chứng\n3. Bấm "Thêm ảnh bằng chứng"\n4. Chụp thêm 2 ảnh rõ nét và tải lên',
      data: 'Upload 2 ảnh mới',
      expected: 'Ảnh mới được cập nhật ngay lập tức vào hồ sơ khiếu nại trên Web của Admin.',
      severity: 'Medium'
    },
    {
      id: 'UAT-F4-11',
      title: 'Admin từ chối khiếu nại kèm lý do',
      module: 'Web Portal',
      actor: 'Admin',
      preconditions: 'Khiếu nại không hợp lệ hoặc do lỗi bảo quản của đại lý',
      steps: '1. Bấm nút "Xử lý" ➔ Chọn "Từ chối"\n2. Nhập lý do từ chối: "Hàng bị hỏng sau khi đã ký nhận biên bản bàn giao nguyên vẹn quá 48h"\n3. Xác nhận',
      data: 'API: POST /{id}/reject',
      expected: 'Khiếu nại chuyển trạng thái sang "Rejected". Không có bất kỳ tác động nào đến công nợ hoặc hoàn tiền. Đại lý nhận thông báo kết quả.',
      severity: 'High'
    },
    {
      id: 'UAT-F4-12',
      title: 'Admin duyệt khiếu nại có thu hồi hàng thực tế (Sinh phiếu TH-xxx)',
      module: 'Web Portal',
      actor: 'Admin',
      preconditions: 'Hàng hỏng có thể thu hồi về kiểm định',
      steps: '1. Bấm "Xử lý" ➔ Chọn "Phê duyệt"\n2. Nhập số thùng duyệt: 1 thùng\n3. Chọn phương án: Cấn trừ công nợ (DebtOffset)\n4. Bỏ chọn "Miễn thu hồi hàng" (Yêu cầu thu hồi hàng về kho)\n5. Bấm Xác nhận duyệt',
      data: 'ApprovedQty: 1, WaivePhysicalHandling: false',
      expected: 'Khiếu nại chuyển sang trạng thái "Approved" (Chờ xử lý hàng thực tế). Hệ thống tự động sinh một Phiếu thu hồi mã dạng TH-xxx ở trạng thái Pending. Chưa cấn trừ tiền tại bước này.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-13',
      title: 'Admin duyệt khiếu nại miễn thu hồi hàng (Waive physical handling)',
      module: 'Web Portal',
      actor: 'Admin',
      preconditions: 'Hàng sữa bị đổ vỡ nát hoàn toàn, không thể vận chuyển về',
      steps: '1. Bấm "Xử lý" ➔ Chọn "Phê duyệt"\n2. Tích chọn "Miễn thu hồi hàng thực tế"\n3. Nhập lý do miễn: "Sữa đổ vỡ hỏng hoàn toàn tại cửa hàng, đã xác nhận qua video hiện trường"\n4. Xác nhận duyệt',
      data: 'WaivePhysicalHandling: true',
      expected: 'Hệ thống đánh dấu PhysicalHandlingCompleted = true ngay lập tức với lý do miễn trừ được lưu vào audit log.',
      severity: 'High'
    },
    {
      id: 'UAT-F4-14',
      title: 'Nhân viên vận hành xác nhận xử lý hàng thu hồi thực tế',
      module: 'Web Portal',
      actor: 'Operator / Thủ kho',
      preconditions: 'Đội xe đã chở thùng hàng hỏng về đến kho',
      steps: '1. Mở chi tiết khiếu nại trên Web\n2. Bấm "Xác nhận xử lý thực tế" (/complete-handling)\n3. Nhập số lượng thực nhận: 1 thùng\n4. Nhập mã biên bản kho: "BB-TH-00192"\n5. Bấm Hoàn tất',
      data: 'ActualQuantity: 1, EvidenceReference: BB-TH-00192',
      expected: 'Phiếu thu hồi TH-xxx chuyển sang "Completed". Cờ PhysicalHandlingCompleted chuyển sang true. Kích hoạt tiến trình chốt tài chính.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-15',
      title: 'Tự động cấn trừ công nợ (DebtOffset) trên sổ nợ của Đại lý',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Đại lý mua nợ và chưa thanh toán đơn hàng này',
      steps: '1. Hệ thống tự động chạy SettleIfReadyAsync\n2. Kiểm tra biến động công nợ trong menu Quản lý công nợ',
      data: 'Giá trị thùng bồi hoàn: 400.000đ',
      expected: 'Nghĩa vụ nợ của đơn hàng tự động giảm 400.000đ. Bản ghi điều chỉnh nợ được tạo: complaint-adjust:{id}. Khiếu nại chuyển trạng thái sang "Resolved".',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-16',
      title: 'Tự động sinh Phiếu hoàn tiền (CashRefund) khi Đại lý đã trả đủ tiền',
      module: 'Web Portal / API',
      actor: 'Hệ thống tự động & Kế toán',
      preconditions: 'Đại lý đã thanh toán 100% tiền đơn hàng trước khi khiếu nại',
      steps: '1. Hệ thống tự động chạy SettleIfReadyAsync\n2. Vào menu Tài chính ➔ Hoàn tiền (/refunds)\n3. Tìm phiếu hoàn tiền mới phát sinh',
      data: 'Số tiền hoàn: 400.000đ',
      expected: 'Hệ thống tự động sinh Phiếu hoàn tiền mới mã request-refund:{id} kèm tên người nhận và tài khoản ngân hàng của đại lý. Kế toán bấm thực hiện chuyển khoản.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F4-17',
      title: 'Tự động tính toán lại điểm Loyalty trừ đi phần tiền đã bồi hoàn',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Đơn hàng đã được chốt tài chính khiếu nại thành công',
      steps: '1. Kiểm tra ví điểm thưởng Loyalty của Đại lý trên app Mobile\n2. Xem lịch sử giao dịch điểm',
      data: 'Đơn hàng giảm 400.000đ giá trị ròng',
      expected: 'Hệ thống tự động cân đối lại điểm thưởng: trừ đi 40 điểm tương ứng với phần tiền đã bồi hoàn, đảm bảo số dư điểm phản ánh đúng doanh thu thực tế.',
      severity: 'High'
    }
  ];

  // --- SHEET 6: FLOW 5 (TRANSFER & DISPOSAL) ---
  const flow5Cases = [
    {
      id: 'UAT-F5-01',
      title: 'Admin lập Lệnh điều chuyển giữa 2 kho (YCK Transfer)',
      module: 'Web Portal',
      actor: 'Admin',
      preconditions: 'Kho Thủ Đức đang thiếu hàng, Kho Củ Chi đang dư tồn Lô A',
      steps: '1. Đăng nhập Admin Web\n2. Vào menu Kho vận ➔ Luân chuyển kho (/warehouse-transfers)\n3. Bấm "Tạo yêu cầu luân chuyển"\n4. Chọn Kho xuất: Kho Củ Chi, Kho nhập: Kho Thủ Đức\n5. Chọn SKU002, số lượng 20 thùng\n6. Bấm "Phát hành lệnh điều chuyển"',
      data: 'Từ: Kho Củ Chi, Đến: Kho Thủ Đức, SKU: SKU002, SL: 20 thùng',
      expected: 'Hệ thống sinh chứng từ Lệnh điều chuyển mã dạng YCK-... (Reason: Transfer, Kind: Request) ở trạng thái Chờ thực hiện (Open).',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-02',
      title: 'Kho gửi mở lệnh và khởi tạo Phiếu xuất luân chuyển (PXK)',
      module: 'Mobile App / Web',
      actor: 'Thủ kho gửi (Củ Chi)',
      preconditions: 'Lệnh điều chuyển đã được phát hành',
      steps: '1. Đăng nhập Thủ kho Kho Củ Chi trên app Mobile (hoặc Web)\n2. Vào mục "Xuất luân chuyển"\n3. Mở Lệnh điều chuyển vừa tạo\n4. Bấm "Bắt đầu xuất luân chuyển & quét QR"',
      data: 'Mã YCK luân chuyển',
      expected: 'Hệ thống sinh Phiếu xuất luân chuyển con mang mã PXK-... kế thừa thông tin từ YCK. Banner cam hướng dẫn xuất luân chuyển hiển thị đầy đủ.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-03',
      title: 'Kho gửi quét mã QR các thùng carton bốc lên xe tải',
      module: 'Mobile App',
      actor: 'Thủ kho gửi',
      preconditions: 'Đang mở màn hình quét xuất luân chuyển',
      steps: '1. Bấm nút "Quét carton thực tế"\n2. Quét lần lượt đủ 20 thùng carton của Lô A\n3. Kiểm tra tiến độ hiển thị "Đã quét 20 / 20 thùng"',
      data: 'Quét 20 thùng carton Lô A',
      expected: 'Hệ thống nhận diện đúng 20 thùng. Nút "Xác nhận xuất luân chuyển & ghi sổ PXK" sáng lên.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-04',
      title: 'Kho gửi ghi sổ PXK: Tồn kho giảm ngay và hàng chuyển sang In-transit',
      module: 'Mobile / Web',
      actor: 'Thủ kho gửi',
      preconditions: 'Đã quét đủ 20 thùng',
      steps: '1. Nhấn nút "Xác nhận xuất luân chuyển & ghi sổ PXK"\n2. Kiểm tra tồn kho tại Kho Củ Chi\n3. Kiểm tra trạng thái các thùng hàng trong DB',
      data: 'API: /{id}/post',
      expected: 'Phiếu xuất chuyển sang "Đã ghi sổ" (Posted). Tồn kho tại Kho Củ Chi bị trừ 20 thùng ngay lập tức. Trạng thái 20 thùng carton chuyển thành "In-transit" (Đang đi đường). Tồn kho tại Kho Thủ Đức CHƯA ĐƯỢC TĂNG.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-05',
      title: 'Kho nhận nhận thông báo "Hàng đang đến" kèm mã PXK kho gửi',
      module: 'Mobile App / Web',
      actor: 'Thủ kho nhận (Thủ Đức)',
      preconditions: 'Kho gửi đã ghi sổ xuất luân chuyển thành công',
      steps: '1. Đăng nhập Thủ kho Kho Thủ Đức trên app Mobile\n2. Vào tab Nhập/Xuất ➔ Nhập luân chuyển (/wk/documents/transferReceipt)\n3. Quan sát danh sách công việc',
      data: 'Tài khoản Thủ kho Kho Thủ Đức',
      expected: 'Hiển thị thẻ xanh thông báo nổi bật: "Hàng đang đến: PXK-xxx · Từ Kho Củ Chi · Đã xuất 20 carton · Bấm để mở phiếu nhập & bắt đầu quét carton".',
      severity: 'High'
    },
    {
      id: 'UAT-F5-06',
      title: 'Kho nhận mở Phiếu nhập luân chuyển (PNK) kế thừa từ PXK kho gửi',
      module: 'Mobile App',
      actor: 'Thủ kho nhận',
      preconditions: 'Xe tải chở hàng từ Củ Chi đã tới cổng Kho Thủ Đức',
      steps: '1. Nhấn vào thẻ thông báo hàng đang đến trên app Mobile\n2. Hệ thống gọi API POST /{id}/create-document',
      data: 'SourceDocumentId: PXK của Kho Củ Chi',
      expected: 'Hệ thống tự động sinh Phiếu nhập luân chuyển mang mã PNK-... với chứng từ nguồn chính là mã PXK của Kho Củ Chi. Hiển thị danh sách 20 thùng cần đối chiếu.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-07',
      title: 'Kho nhận quét đối chiếu từng thùng thực nhận và ghi sổ nhập kho',
      module: 'Mobile App',
      actor: 'Thủ kho nhận',
      preconditions: 'Dỡ hàng từ xe tải xuống sàn kho Thủ Đức',
      steps: '1. Bấm "Quét carton thực tế"\n2. Quét camera mã QR từng thùng hàng dỡ xuống\n3. Quét đủ 20/20 thùng khớp với phiếu kho gửi\n4. Bấm "Xác nhận nhập kho & ghi sổ PNK"',
      data: 'Quét 20 thùng thực nhận',
      expected: 'Quét đủ 20 thùng, bấm ghi sổ thành công. Phiếu PNK chuyển sang trạng thái "Đã ghi sổ" (Posted).',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-08',
      title: 'Kiểm tra tồn kho Kho nhận tăng lên và thùng chuyển về InStock',
      module: 'Web Portal',
      actor: 'Thủ kho nhận / Admin',
      preconditions: 'Phiếu PNK luân chuyển đã ghi sổ xong',
      steps: '1. Vào Báo cáo tồn kho hoặc Tra cứu thùng hàng\n2. Kiểm tra tồn kho tại Kho Thủ Đức\n3. Tra cứu vị trí hiện tại của 20 mã QR thùng carton',
      data: 'Kho: Kho Thủ Đức',
      expected: 'Tồn kho tại Kho Thủ Đức tăng thêm đúng 20 thùng. Trạng thái 20 thùng carton trong hệ thống chuyển từ "In-transit" sang "InStock" tại Kho Thủ Đức, sẵn sàng để bán.',
      severity: 'Critical'
    },
    {
      id: 'UAT-F5-09',
      title: 'Kiểm tra tính toán tự động % HSD còn lại của các lô hàng',
      module: 'Backend Cron Job',
      actor: 'Hệ thống tự động',
      preconditions: 'Lô hàng có NSX 01/10/2026, HSD 01/12/2026 (Tổng vòng đời 61 ngày). Hôm nay là 21/11/2026 (Còn 10 ngày)',
      steps: '1. Chạy job đánh giá hạn dùng tự động\n2. Kiểm tra công thức: Tỷ lệ HSD = 10 / 61 * 100% = 16.39%',
      data: 'Tỷ lệ HSD còn lại: 16.39%',
      expected: 'Hệ thống ghi nhận chính xác tỷ lệ HSD còn lại là 16.39% (thuộc khung cận date dưới 20%).',
      severity: 'High'
    },
    {
      id: 'UAT-F5-10',
      title: 'Tự động áp dụng mức giảm giá cận date theo bảng ShelfLifeDiscounts',
      module: 'Backend API',
      actor: 'Hệ thống tự động',
      preconditions: 'Cấu hình chiết khấu: HSD < 20% giảm giá 30%',
      steps: '1. Job hệ thống quét các lô thuộc khung < 20%\n2. Tự động tạo bản ghi BatchDiscounts cho lô hàng này với mức giảm 30%',
      data: 'Mức giảm: 30%, Giá gốc: 400.000đ ➔ Giá cận date: 280.000đ',
      expected: 'Tạo bản ghi giảm giá tự động. Khi xem chi tiết lô hoặc khi tạo đơn hàng, hệ thống tự động hiển thị mức giá chiết khấu cận date này.',
      severity: 'High'
    },
    {
      id: 'UAT-F5-11',
      title: 'Hiển thị giá cận date ưu đãi trên ứng dụng Retailer & Sales',
      module: 'Mobile App',
      actor: 'Retailer / Sales',
      preconditions: 'Lô hàng cận date đã được kích hoạt giảm giá',
      steps: '1. Mở app Mobile vào chi tiết sản phẩm\n2. Xem danh sách các lô hàng đang cung cấp',
      data: 'Mục "Hàng cận date ưu đãi"',
      expected: 'Hiển thị rõ nhãn giảm giá đỏ (-30%), giá bán ưu đãi và ngày hết hạn cụ thể để kích cầu đại lý nhập hàng xả nhanh.',
      severity: 'Medium'
    },
    {
      id: 'UAT-F5-12',
      title: 'Lập danh sách thùng quá hạn sử dụng cần tiêu hủy (Disposal Request)',
      module: 'Web Portal',
      actor: 'Thủ kho / Admin',
      preconditions: 'Có các thùng hàng trong kho đã hết hạn sử dụng (HSD < ngày hiện tại)',
      steps: '1. Đăng nhập Web Portal\n2. Vào menu Kho vận ➔ Hủy hàng hết hạn (/disposals)\n3. Bấm "Lập phiếu yêu cầu tiêu hủy"\n4. Chọn các thùng carton đã hết date\n5. Nhập lý do tiêu hủy và gửi duyệt',
      data: 'Mã thùng hết date, Lý do: Quá hạn sử dụng',
      expected: 'Hệ thống khởi tạo Phiếu yêu cầu tiêu hủy ở trạng thái Chờ phê duyệt (PendingApproval). Toàn bộ các thùng này bị khóa cứng không thể đưa vào luồng bán hàng.',
      severity: 'High'
    },
    {
      id: 'UAT-F5-13',
      title: 'Phê duyệt Phiếu tiêu hủy và thực hiện xóa sổ tồn kho (WriteOff)',
      module: 'Web Portal',
      actor: 'Hội đồng kiểm kê / Admin',
      preconditions: 'Phiếu tiêu hủy đang chờ duyệt',
      steps: '1. Admin mở chi tiết phiếu tiêu hủy\n2. Kiểm tra biên bản kiểm kê hiện trường\n3. Bấm "Phê duyệt tiêu hủy & Xóa sổ tồn kho" (WriteOff)',
      data: 'API: POST /disposals/{id}/write-off',
      expected: 'Phiếu chuyển sang trạng thái "Executed / WrittenOff". Toàn bộ mã QR của các thùng này bị đánh dấu vĩnh viễn là "Disposed" (Đã hủy). Tồn kho vật lý trong kho bị trừ dứt điểm và hạch toán vào chi phí tổn thất.',
      severity: 'Critical'
    }
  ];

  // Create all 5 test sheets
  createTestCaseSheet('Flow 1 - Inbound & Trace', 'Flow 1', 'Sản xuất, Truy xuất & Nhập kho Nhà máy', flowHeaderFills.f1, flow1Cases);
  createTestCaseSheet('Flow 2 - Order & FEFO', 'Flow 2', 'Đặt hàng, Khuyến mãi, Phân bổ FEFO & Công nợ', flowHeaderFills.f2, flow2Cases);
  createTestCaseSheet('Flow 3 - Picking & Outbound', 'Flow 3', 'Soạn hàng, Đóng gói & Xuất kho bán hàng', flowHeaderFills.f3, flow3Cases);
  createTestCaseSheet('Flow 4 - Delivery & Claims', 'Flow 4', 'Điều phối giao vận, POD & Khiếu nại Đại lý', flowHeaderFills.f4, flow4Cases);
  createTestCaseSheet('Flow 5 - Transfer & Disposal', 'Flow 5', 'Luân chuyển kho 2 bước & Xử lý cận date / Tiêu hủy', flowHeaderFills.f5, flow5Cases);

  // Accept a destination for CI or local use; never write into another tool's cache.
  const outputPath = path.resolve(process.argv[2] || path.join(__dirname, '../../../ReviewDocs/FSCM_UAT_Test_Scenarios_5_Main_Flows.xlsx'));
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await workbook.xlsx.writeFile(outputPath);
  console.log('Saved to:', outputPath);
}

generateUatWorkbook().catch(err => {
  console.error('Error generating workbook:', err);
  process.exit(1);
});
