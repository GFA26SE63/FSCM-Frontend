import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { http } from '@/shared/api/http';
import { ApiError } from '@/shared/api/errors';
import { Button, Callout, Card, Checkbox, FormField, Input, PageHeader, Select } from '@/shared/ui';
import { WeightsEditor } from '@/features/config/components/WeightsEditor';
import { validAllocationWeights } from '@/features/config/validation';
import { downloadTemplate, exportReport, metricKeys, metrics, number, profiles, profileRule, profileWeights, readOrderFile, scenarios,
  type BenchmarkReport, type Metric, type OrderLine, type Scenario, type Weights } from './benchmark';
import './allocation-comparison.css';

const date = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
}).format(new Date(value));
const delta = (value: number) => value > 0 ? `+${number(value)}` : number(value);
const message = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.detail || error.message : error instanceof Error ? error.message : fallback;

type FileOrders = { name: string; lines: OrderLine[] };
type RunInput = { orderCount: number | null; orderLines: OrderLine[] | null; weights: Weights | null; seed: number; horizonDays: number; scenario: Scenario; includeFefo: boolean };

export function AllocationComparisonPage() {
  const published = useQuery({
    queryKey: ['allocation-comparison-weights'],
    queryFn: async () => (await http.get<Weights>('/allocation-comparisons/weights')).data,
  });
  const run = useMutation({
    mutationFn: async (input: RunInput) => (await http.post<BenchmarkReport>('/allocation-comparisons', input)).data,
  });
  const [source, setSource] = useState('generated');
  const [scenario, setScenario] = useState<Scenario>('mixed');
  const [count, setCount] = useState('40');
  const [seed, setSeed] = useState('42');
  const [horizon, setHorizon] = useState('7');
  const [trial, setTrial] = useState(false);
  const [editedWeights, setEditedWeights] = useState<{ wE: string; wD: string; wQ: string }>();
  const [file, setFile] = useState<FileOrders>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ report: BenchmarkReport; revision: number }>();
  const weights = editedWeights ?? {
    wE: String(published.data?.shelfLife ?? ''), wD: String(published.data?.distance ?? ''), wQ: String(published.data?.coverage ?? ''),
  };
  const validWeights = validAllocationWeights(Object.values(weights));

  async function loadFile(selected?: File) {
    setFile(undefined);
    setError('');
    if (!selected) return;
    setReading(true);
    try {
      setFile({ name: selected.name, lines: await readOrderFile(selected) });
    } catch (failure) {
      setError(message(failure, 'Không đọc được tệp Excel.'));
    } finally {
      setReading(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (run.isPending || reading || (source === 'import' && !file) || (trial && !validWeights)) return;
    setError('');
    run.mutate({
      seed: Number(seed), horizonDays: Number(horizon), scenario, includeFefo: true,
      orderCount: source === 'generated' ? Number(count) : null,
      orderLines: source === 'import' ? file?.lines ?? null : null,
      weights: trial ? { shelfLife: Number(weights.wE), distance: Number(weights.wD), coverage: Number(weights.wQ) } : null,
    }, {
      onSuccess: report => setResult(previous => ({ report, revision: (previous?.revision ?? 0) + 1 })),
      onError: failure => setError(message(failure, 'Không chạy được mô phỏng.')),
    });
  }

  return <div className="allocation-comparison">
    <PageHeader title="So sánh thuật toán phân bổ" subtitle="Chạy FSCM và FIFO trên cùng một kịch bản để so sánh mức đáp ứng đơn, tồn cận hạn và mức độ xé lẻ lô." />
    <Card title="Thiết lập mô phỏng">
      <form onSubmit={submit} className="comparison-stack">
        <div className="comparison-fields">
          <FormField label="Kịch bản tồn kho">
            <Select value={scenario} disabled={run.isPending}
              options={Object.entries(scenarios).map(([value, option]) => ({ value, label: option.label }))}
              onChange={event => {
                const selected = event.target.value as Scenario;
                setScenario(selected);
                setHorizon(String(scenarios[selected].horizon));
                if (selected === 'transfer' && count === '40') setCount('1');
                if (scenario === 'transfer' && selected !== 'transfer' && count === '1') setCount('40');
              }} />
          </FormField>
          <FormField label="Nguồn đơn hàng">
            <Select value={source} options={[{ value: 'generated', label: 'Sinh đơn tự động' }, { value: 'import', label: 'Nhập tệp Excel' }]}
              onChange={event => { setSource(event.target.value); setError(''); }} disabled={run.isPending || reading} />
          </FormField>
          {source === 'generated' && <FormField label="Số đơn cần chạy">
            <Input type="number" required min={1} max={500} value={count} onChange={event => setCount(event.target.value)} />
          </FormField>}
          <FormField label="Seed" hint="Dùng lại cùng seed và cùng đầu vào để tái lập kịch bản.">
            <Input type="number" required min={-2147483648} max={2147483647} value={seed} onChange={event => setSeed(event.target.value)} />
          </FormField>
          <FormField label="Kỳ theo dõi hết hạn (ngày)">
            <Input type="number" required min={1} max={30} value={horizon} onChange={event => setHorizon(event.target.value)} />
          </FormField>
        </div>
        <p className="muted small">{scenarios[scenario].description}</p>
        {source === 'import' && <div className="comparison-import">
          <FormField label="Tệp đơn hàng" hint="Dùng mã RT-1 đến RT-3 và SKU-1 đến SKU-3 trong tệp mẫu.">
            <Input type="file" accept=".xlsx" disabled={reading || run.isPending}
              onChange={event => void loadFile(event.target.files?.[0])} />
          </FormField>
          <Button onClick={() => void downloadTemplate().catch(() => setError('Không tải được tệp mẫu.'))}>Tải tệp mẫu</Button>
          {reading && <p role="status">Đang đọc tệp Excel…</p>}
          {file && <p role="status" className="muted small">{file.name} · {new Set(file.lines.map(line => line.orderCode.toUpperCase())).size} đơn · {file.lines.length} dòng</p>}
        </div>}
        <div className="comparison-weights">
          <p className="muted small">
            Trọng số hiện hành (HSD / Khoảng cách / Độ phủ) {published.data ? profileWeights(published.data) :
              published.isError ? '· Chưa tải được' : '· Đang tải…'}
          </p>
          <Checkbox label="Chạy thêm với bộ trọng số thử nghiệm" checked={trial} onChange={setTrial} />
          {trial && <WeightsEditor value={weights} onChange={setEditedWeights} />}
        </div>
        <p className="muted small">Tất cả phương án bắt đầu từ cùng tồn kho giả lập, dùng cùng tuyến, yêu cầu HSD tối thiểu, hạn giao và thứ tự đơn. Kho gần rồi FEFO ưu tiên kho theo từng SKU. Khi kho gần hết hàng đủ điều kiện, phương án xét kho tiếp theo.</p>
        {error && <Callout tone="danger">{error}</Callout>}
        <div><Button type="submit" variant="primary" loading={run.isPending}
          disabled={reading || (source === 'import' && !file) || (trial && !validWeights)}>Chạy mô phỏng</Button></div>
      </form>
    </Card>
    {result && <Report key={result.revision} report={result.report} />}
  </div>;
}

function Report({ report }: { report: BenchmarkReport }) {
  const [metric, setMetric] = useState<Metric>('atRiskRemainingQuantity');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const baselines = report.profiles.filter(profile => profile.key !== 'current' && profile.key !== 'trial');
  const [baselineKey, setBaselineKey] = useState<string>('fefo');
  const baseline = baselines.find(profile => profile.key === baselineKey) ?? baselines[0];
  const current = report.profiles.find(profile => profile.key === 'current')!;
  const isTransfer = report.scenario === 'transfer';
  const [selectedOrder, setSelectedOrder] = useState(isTransfer ? current.orders[0]?.orderCode ?? '' : '');
  const availableMetrics = metricKeys(report.scenario);
  const trial = report.profiles.find(profile => profile.key === 'trial');
  const chart = report.profiles.map(profile => ({ ...profiles[profile.key], value: profile.metrics[metric] }));
  const saved = (value: number) => baseline.metrics.atRiskRemainingQuantity - value;

  return <section className="comparison-stack" aria-label="Báo cáo so sánh" aria-live="polite">
    <Card title="Kết quả mô phỏng" actions={<Button size="sm" loading={exporting} onClick={async () => {
      setExportError(false);
      setExporting(true);
      try { await exportReport(report); }
      catch { setExportError(true); }
      finally { setExporting(false); }
    }}>Xuất báo cáo Excel</Button>}>
      <div className="comparison-stack">
        <p className="muted small">
          {scenarios[report.scenario ?? 'mixed'].label} · {report.imported ? 'Đơn nhập từ Excel' : 'Đơn sinh tự động'} · {number(report.orderCount)} đơn · {number(report.requestedQuantity)} thùng cần phân bổ ·
          Seed {report.seed} · Bán kính {number(report.maximumDistanceMeters / 1000)} km
        </p>
        <p className="muted small">Kỳ theo dõi {date(report.asOf)} – {date(report.horizonEnd)} · {number(report.atRiskStartingQuantity)} thùng cận hạn ban đầu</p>
        <div className="comparison-kpis">
          {report.profiles.map(profile => <div className="comparison-kpi" key={profile.key}>
            <span style={{ color: profiles[profile.key].color }}>{profiles[profile.key].label}</span>
            <strong>{number(profile.metrics.fulfillmentPercent)}%</strong>
            <span>{profile.metrics.fulfilledOrders}/{report.orderCount} đơn phân bổ đủ</span>
            <span className="muted small">{profileRule(profile)}</span>
            {(profile.key === 'current' || profile.key === 'trial') &&
              <span>{delta(saved(profile.metrics.atRiskRemainingQuantity))} thùng giảm tồn hết hạn so với {profiles[baseline.key].label}</span>}
          </div>)}
        </div>
        {exportError && <Callout tone="danger">Không xuất được báo cáo Excel.</Callout>}
      </div>
    </Card>
    <Card title="Biểu đồ đối chứng">
      <div className="comparison-chart-filter">
        <FormField label="Chỉ số hiển thị">
          <Select value={metric} options={availableMetrics.map(key => ({ value: key, label: metrics[key][0] }))}
            onChange={event => setMetric(event.target.value as Metric)} />
        </FormField>
      </div>
      <div className="comparison-chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height={Math.max(250, 52 * report.profiles.length)}>
          <BarChart data={chart} layout="vertical" margin={{ right: 30, left: 6 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" domain={[0, metric === 'fulfillmentPercent' ? 100 : 'auto']} tickFormatter={number} />
            <YAxis type="category" dataKey="label" width={140} tick={{ fontSize: 12 }} />
            <Tooltip formatter={(value) => `${number(Number(value))} ${metrics[metric][1]}`} />
            <Bar dataKey="value" name={metrics[metric][0]} maxBarSize={34}>
              {chart.map(item => <Cell key={item.label} fill={item.color} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
    <Card title="Bảng so sánh">
      <div className="comparison-chart-filter">
        <FormField label="Mốc tính chênh lệch">
          <Select value={baseline.key} options={baselines.map(profile => ({ value: profile.key, label: profiles[profile.key].label }))}
            onChange={event => setBaselineKey(event.target.value)} />
        </FormField>
      </div>
      <div className="comparison-table-wrap"><table className="comparison-table">
        <thead><tr><th scope="col">Chỉ số</th><th scope="col">Đơn vị</th>
          {report.profiles.map(profile => <th scope="col" key={profile.key}>{profiles[profile.key].label}</th>)}
          <th scope="col">FSCM − {profiles[baseline.key].label}</th>{trial && <th scope="col">Thử nghiệm − hiện hành</th>}
        </tr></thead>
        <tbody>{availableMetrics.map(key => <tr key={key}>
          <th scope="row">{metrics[key][0]}</th><td>{metrics[key][1]}</td>
          {report.profiles.map(profile => <td key={profile.key}>{number(profile.metrics[key])}</td>)}
          <td>{delta(current.metrics[key] - baseline.metrics[key])}{key === 'fulfillmentPercent' && ' đ. %'}</td>
          {trial && <td>{delta(trial.metrics[key] - current.metrics[key])}{key === 'fulfillmentPercent' && ' đ. %'}</td>}
        </tr>)}</tbody>
      </table></div>
      <details className="comparison-definitions">
        <summary>Cách tính các chỉ số</summary>
        <ul>
          <li><b>Lô còn nguyên</b> có tồn cuối bằng tồn đầu. <b>Lô bị xé lẻ, còn tồn</b> đã cấp một phần và vẫn còn hàng cuối lượt chạy.</li>
          <li><b>Lô được chia cho nhiều đơn</b> đã cấp hàng cho ít nhất hai đơn, kể cả khi đã xuất hết.</li>
          <li><b>Hàng giảm tồn hết hạn</b> bằng tồn đến hạn ở mốc so sánh trừ tồn đến hạn của phương án. Số âm thể hiện tồn đến hạn tăng. Ước tính dựa trên tồn cuối và ngày hết hạn trong kỳ.</li>
          <li><b>Tổng quãng đường</b> cộng khoảng cách từ mỗi kho cấp hàng đến nhà bán lẻ theo từng đơn. <b>HSD bình quân</b> tính theo số thùng đã phân bổ.</li>
        </ul>
      </details>
    </Card>
    {isTransfer && <Card title="Lô nhập mới và lô luân chuyển">
      <div className="comparison-table-wrap"><table className="comparison-table">
        <thead><tr>
          <th scope="col">Lô</th><th scope="col">Nguồn</th><th scope="col">Vào kho</th><th scope="col">Hết hạn</th>
          <th scope="col">Tồn đầu</th>
          {report.profiles.map(profile => <th scope="col" key={profile.key}>Tồn cuối · {profiles[profile.key].label}</th>)}
        </tr></thead>
        <tbody>{report.stock.map((batch, index) => <tr key={batch.batchCode}>
          <th scope="row">{batch.batchCode}</th>
          <td>{batch.transferredFrom ? `${batch.transferredFrom} → ${batch.warehouseCode}` : `Nhập mới tại ${batch.warehouseCode}`}</td>
          <td>{date(batch.receivedAt)}</td><td>{date(batch.expiresAt)}</td><td>{number(batch.startingQuantity)}</td>
          {report.profiles.map(profile => <td key={profile.key}>{number(profile.batches[index].remainingQuantity)}</td>)}
        </tr>)}</tbody>
      </table></div>
    </Card>}
    <Card title="Chi tiết theo đơn">
      <div className="comparison-chart-filter"><FormField label="Đơn hàng">
        <Select placeholder="Chọn mã đơn để xem lô đã lấy" value={selectedOrder} onChange={event => setSelectedOrder(event.target.value)}
          options={current.orders.map(order => order.orderCode)} />
      </FormField></div>
      {selectedOrder && <div className="comparison-kpis comparison-order-details">
        {report.profiles.map(profile => {
          const order = profile.orders.find(row => row.orderCode === selectedOrder)!;
          return <div className="comparison-kpi" key={profile.key}>
            <b>{profiles[profile.key].label}</b>
            <span>{order.fulfilled ? 'Phân bổ đủ' : order.shortageReason}</span>
            {order.draws.map((draw, index) => <span key={index}>{draw.batchCode} · {number(draw.quantity)} thùng</span>)}
          </div>;
        })}
      </div>}
    </Card>
  </section>;
}
