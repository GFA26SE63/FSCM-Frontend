import { downloadExcel, type ExcelSheet } from '@/shared/lib/excel';

export interface OrderLine {
  orderCode: string;
  retailerCode: string;
  sku: string;
  quantity: number;
}

export interface Weights {
  shelfLife: number;
  distance: number;
  coverage: number;
}

export const profiles = {
  current: { label: 'FSCM hiện hành', color: '#157468' },
  fifo: { label: 'FIFO', color: '#576681' },
  fefo: { label: 'FEFO toàn mạng', color: '#385c9b' },
  nearestFefo: { label: 'Kho gần rồi FEFO', color: '#7048a2' },
  trial: { label: 'FSCM thử nghiệm', color: '#975519' },
};

export const baselineRules = {
  fifo: 'Lô nhập trước trong toàn mạng',
  fefo: 'Lô hết hạn sớm nhất trong toàn mạng',
  nearestFefo: 'Theo từng SKU, lấy lô hết hạn sớm nhất trong kho gần. Hết hàng đủ điều kiện thì chuyển sang kho tiếp theo.',
};

export const scenarios = {
  mixed: { label: 'Tồn kho hỗn hợp', horizon: 7, description: 'Nhiều SKU và kho, các lô có hạn dùng và thời điểm nhập khác nhau.' },
  transfer: { label: 'Lô cận hạn luân chuyển đến sau', horizon: 10, description: 'Cùng tại WH-1, lô nhập mới hết hạn 30/12. Lô từ WH-4 đến sau, giữ hạn 15/12. Cả hai lô đủ hạn sử dụng tối thiểu khi giao trong kịch bản này.' },
  routine: { label: 'Nhập hàng thông thường', horizon: 7, description: 'Lô nhập sớm cũng hết hạn sớm. Dùng cùng đơn và lượng tồn đầu với kịch bản hỗn hợp khi seed và số đơn giống nhau.' },
  shortage: { label: 'Thiếu hàng, tồn lệch kho', horizon: 7, description: 'Nhu cầu giữ như kịch bản hỗn hợp khi dùng cùng seed. Tồn giảm và tập trung nhiều hơn ở một kho, giúp kiểm tra khả năng đáp ứng đơn và chia kho.' },
};

export type Scenario = keyof typeof scenarios;

export const metrics = {
  fulfilledOrders: ['Đơn phân bổ đủ', 'đơn'],
  fulfillmentPercent: ['Tỷ lệ đơn phân bổ đủ', '%'],
  allocatedQuantity: ['Hàng đã phân bổ', 'thùng'],
  unfulfilledQuantity: ['Nhu cầu chưa đáp ứng', 'thùng'],
  untouchedBatches: ['Lô còn nguyên', 'lô'],
  depletedBatches: ['Lô đã phân bổ hết', 'lô'],
  partialBatches: ['Lô bị xé lẻ, còn tồn', 'lô'],
  sharedBatches: ['Lô được chia cho nhiều đơn', 'lô'],
  atRiskAllocatedQuantity: ['Hàng cận hạn đã phân bổ', 'thùng'],
  transferredAllocatedQuantity: ['Hàng luân chuyển đã phân bổ', 'thùng'],
  atRiskRemainingQuantity: ['Hàng còn tồn đến hạn trong kỳ', 'thùng'],
  atRiskClearedBatches: ['Lô cận hạn đã phân bổ hết', 'lô'],
  atRiskRemainingBatches: ['Lô cận hạn còn tồn', 'lô'],
  multiWarehouseOrders: ['Đơn lấy từ nhiều kho', 'đơn'],
  warehouseLegs: ['Lượt kho phục vụ đơn', 'lượt'],
  routeKilometers: ['Tổng quãng đường ước tính', 'km'],
  averageLifeHours: ['HSD bình quân khi giao', 'giờ'],
} as const;

export type Metric = keyof typeof metrics;
export const metricKeys = (scenario?: Scenario) => (Object.keys(metrics) as Metric[]).filter(key =>
  key !== 'transferredAllocatedQuantity' || scenario === 'transfer');

export interface BenchmarkReport {
  scenario?: Scenario;
  seed: number;
  imported: boolean;
  asOf: string;
  horizonEnd: string;
  maximumDistanceMeters: number;
  orderCount: number;
  requestedQuantity: number;
  atRiskStartingQuantity: number;
  orderLines: OrderLine[];
  stock: { batchCode: string; sku: string; warehouseCode: string; receivedAt: string; expiresAt: string;
    startingQuantity: number; atRisk: boolean; transferredFrom?: string | null }[];
  profiles: {
    key: keyof typeof profiles;
    weights: Weights | null;
    metrics: Record<Metric, number>;
    orders: { orderCode: string; fulfilled: boolean; shortageReason: string | null; draws: {
      sku: string; batchCode: string; warehouseCode: string; quantity: number; lifeHoursAtArrival: number;
    }[] }[];
    batches: { batchCode: string; remainingQuantity: number; ordersUsingBatch: number }[];
  }[];
}

const orderHeaders = ['orderCode', 'retailerCode', 'sku', 'quantity'] as const;
const sampleRows = [['TEST-0001', 'RT-1', 'SKU-1', 12], ['TEST-0001', 'RT-1', 'SKU-2', 8], ['TEST-0002', 'RT-2', 'SKU-3', 20]];

async function orderWorkbook() {
  const module = await import('exceljs');
  const ExcelJS = (module as unknown as { default?: typeof module }).default ?? module;
  return new ExcelJS.Workbook();
}

export async function downloadTemplate() {
  const workbook = await orderWorkbook();
  const sheet = workbook.addWorksheet('DonHang');
  sheet.columns = orderHeaders.map(header => ({ header, width: 20 }));
  sheet.addRows(sampleRows);
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'mau-don-hang-mo-phong.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readOrderFile(file: File): Promise<OrderLine[]> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 2_000_000)
    throw new Error('Chọn tệp Excel .xlsx dung lượng tối đa 2 MB.');
  const workbook = await orderWorkbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.getWorksheet('DonHang') ?? workbook.worksheets[0];
  const headerRow = sheet && [1, 2, 3, 4, 5].find(row =>
    orderHeaders.every((name, index) => sheet.getRow(row).getCell(index + 1).text.trim() === name));
  if (!sheet || !headerRow)
    throw new Error('Cần có bốn cột theo thứ tự orderCode, retailerCode, sku, quantity. Hãy dùng tệp mẫu.');
  if (sheet.lastRow && sheet.lastRow.number > headerRow + 1500) throw new Error('Tệp hỗ trợ tối đa 1.500 dòng đơn hàng.');
  const lines: OrderLine[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRow) return;
    const values = orderHeaders.map((_, index) => row.getCell(index + 1).value);
    if (values.every(value => value == null || value === '')) return;
    if (values.some(value => typeof value !== 'string' && typeof value !== 'number'))
      throw new Error(`Dòng Excel ${rowNumber} thiếu dữ liệu hoặc có ô chứa công thức.`);
    const [orderCode, retailerCode, sku, rawQuantity] = values.map(value => String(value).trim());
    const quantity = Number(rawQuantity);
    if (!orderCode || orderCode.length > 60 || !/^RT-[1-3]$/i.test(retailerCode) ||
      !/^SKU-[1-3]$/i.test(sku) || !Number.isInteger(quantity) || quantity < 1 || quantity > 100_000)
      throw new Error(`Dòng Excel ${rowNumber} có mã đơn, mã nhà bán lẻ, SKU hoặc số lượng chưa hợp lệ.`);
    lines.push({ orderCode, retailerCode, sku, quantity });
  });
  if (!lines.length) throw new Error('Tệp chưa có dòng đơn hàng.');
  if (new Set(lines.map(line => line.orderCode.toUpperCase())).size > 500)
    throw new Error('Chỉ hỗ trợ tối đa 500 đơn hàng mỗi lần.');
  return lines;
}

const columns = (...headers: string[]) => headers.map(header => ({ header }));
export const number = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
export const profileWeights = (weights: Weights) =>
  [weights.shelfLife, weights.distance, weights.coverage].map(value => `${number(value * 100)}%`).join(' / ');

export const profileRule = (profile: BenchmarkReport['profiles'][number]) =>
  profile.key === 'current' || profile.key === 'trial'
    ? (profile.weights ? profileWeights(profile.weights) : '')
    : baselineRules[profile.key];

export function exportReport(report: BenchmarkReport) {
  const current = report.profiles.find(profile => profile.key === 'current')!;
  const trial = report.profiles.find(profile => profile.key === 'trial');
  const baselines = report.profiles.filter(profile => profile.key !== 'current' && profile.key !== 'trial');
  const sheets: ExcelSheet[] = [{
    name: 'Tong hop', title: 'So sánh thuật toán phân bổ',
    info: [
      `Kịch bản · ${scenarios[report.scenario ?? 'mixed'].label}`,
      `${report.imported ? 'Đơn nhập từ Excel' : 'Đơn sinh tự động'} · Seed ${report.seed} · ${report.orderCount} đơn · ${report.requestedQuantity} thùng`,
      `Mốc mô phỏng ${report.asOf} · Hết kỳ ${report.horizonEnd} · Bán kính ${report.maximumDistanceMeters / 1000} km`,
      `Tồn cận hạn ban đầu ${report.atRiskStartingQuantity} thùng · Trọng số theo thứ tự HSD / Khoảng cách / Độ phủ`,
      ...report.profiles.map(profile => `${profiles[profile.key].label} · ${profileRule(profile)}`),
      'Cùng đơn, tồn, tuyến, MLOR, hạn giao và quy tắc phân bổ đủ đơn.',
      'Hàng còn tồn đến hạn trong kỳ là ước tính từ mô phỏng với tồn và tuyến giả lập.',
    ],
    blocks: [{
      columns: columns('Chỉ số', 'Đơn vị', ...report.profiles.map(p => profiles[p.key].label),
        ...baselines.map(p => `FSCM − ${profiles[p.key].label}`), ...(trial ? ['Thử nghiệm − hiện hành'] : [])),
      rows: metricKeys(report.scenario).map(key => [metrics[key][0], metrics[key][1], ...report.profiles.map(p => p.metrics[key]),
        ...baselines.map(p => current.metrics[key] - p.metrics[key]), ...(trial ? [trial.metrics[key] - current.metrics[key]] : [])]),
    }],
  }, {
    name: 'DonHang', title: 'Đơn hàng theo thứ tự xử lý', blocks: [{
      columns: columns(...orderHeaders),
      rows: report.orderLines.map(line => [line.orderCode, line.retailerCode, line.sku, line.quantity]),
    }],
  }, {
    name: 'Chi tiet don', title: 'Kết quả theo đơn và lô lấy hàng', blocks: [{
      columns: columns('Phương án', 'Mã đơn', 'Trạng thái', 'Lý do thiếu', 'SKU', 'Lô', 'Kho', 'SL thùng', 'HSD khi giao (giờ)'),
      rows: report.profiles.flatMap(p => p.orders.flatMap(order => order.draws.length
        ? order.draws.map(draw => [profiles[p.key].label, order.orderCode, 'Đủ', null, draw.sku, draw.batchCode,
          draw.warehouseCode, draw.quantity, draw.lifeHoursAtArrival])
        : [[profiles[p.key].label, order.orderCode, 'Thiếu', order.shortageReason]])),
    }],
  }, {
    name: 'Ton theo lo', title: 'Tồn theo lô', blocks: [{
      columns: columns('Lô', 'SKU', 'Kho', 'Luân chuyển từ', 'Nhập kho', 'Hết hạn', 'Tồn đầu', 'Cận hạn',
        ...report.profiles.flatMap(p => [`${profiles[p.key].label} · Tồn cuối`, `${profiles[p.key].label} · Số đơn sử dụng`])),
      rows: report.stock.map((batch, index) => [batch.batchCode, batch.sku, batch.warehouseCode, batch.transferredFrom, batch.receivedAt,
        batch.expiresAt, batch.startingQuantity, batch.atRisk ? 'Có' : 'Không',
        ...report.profiles.flatMap(p => [p.batches[index].remainingQuantity, p.batches[index].ordersUsingBatch])]),
    }],
  }];
  return downloadExcel(`so-sanh-phan-bo-${report.scenario ?? 'mixed'}-seed-${report.seed}`, sheets);
}
