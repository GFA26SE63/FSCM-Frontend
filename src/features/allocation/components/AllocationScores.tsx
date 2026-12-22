import { useState } from 'react';
import type { TraceScore, TraceWeights } from '@/features/orders/types';
import { formatNumber } from '@/shared/lib';
import { Card, Select, SimpleTable } from '@/shared/ui';

export type AllocationScore = TraceScore;
export type AllocationWeights = TraceWeights;

const n = (value: number) => formatNumber(value, 6);

export function AllocationScores({ scores, weights }: { scores: AllocationScore[]; weights: AllocationWeights }) {
  const [chosen, setChosen] = useState<number>();
  const rounds = [...new Set(scores.map(s => s.iteration))].sort((a, b) => a - b);
  const round = chosen && rounds.includes(chosen) ? chosen : rounds[0];
  const rows = scores.filter(s => s.iteration === round).sort((a, b) => a.rank - b.rank);
  const winner = rows.find(s => s.selected);
  const next = rows.find(s => !s.selected);
  if (!rows.length) return <Card>Không có lượt chấm điểm nào được lưu cho dòng này.</Card>;

  return <Card title="Xếp hạng lô hàng">
    <div className="stack">
      <div className="row-wrap">
        <label className="strong">
          Lượt chọn lô
          <Select aria-label="Lượt chọn lô" value={String(round)} onChange={e => setChosen(Number(e.target.value))}
            options={rounds.map(r => ({ value: String(r), label: 'Lượt ' + r }))} />
        </label>
        <div className="spacer">
          Cần cấp <b>{n(rows[0].remainingDemand)} thùng</b> ở đầu lượt · {rows.length} lô được so sánh
          {winner && <div className="text-primary strong">Chọn {n(winner.selectedQuantity)} thùng từ {winner.batchCode} · còn thiếu {n(winner.remainingDemand - winner.selectedQuantity)} thùng</div>}
        </div>
      </div>
      <SimpleTable compact rows={rows} paginate={rows.length > 10} resetPageKey={String(round)} columns={[
        { header: 'Hạng', cell: s => <strong className={s.selected ? 'text-primary' : undefined}>{s.rank}</strong> },
        { header: 'Kho / Lô', cell: s => <><strong>{s.batchCode}</strong><div className="muted">{s.warehouseCode}</div></> },
        { header: 'Hạn dùng', align: 'right', cell: s => n(s.shelfLifeScore) },
        { header: 'Khoảng cách', align: 'right', cell: s => n(s.distanceScore) },
        { header: 'Đáp ứng', align: 'right', cell: s => n(s.coverageScore) },
        { header: 'Tổng điểm', align: 'right', cell: s => <strong>{n(s.weightedScore)}</strong> },
        { header: 'Quyết định', align: 'right', cell: s => s.selected
          ? <span className="strong text-primary">Lấy {n(s.selectedQuantity)} thùng</span> : 'Không chọn' },
      ]} />
      {winner && <div className="stack-xs">
        <strong>Vì sao chọn {winner.batchCode}?</strong>
        <div className="mono">
          {n(weights.shelfLife)} × {n(winner.shelfLifeScore)} + {n(weights.distance)} × {n(winner.distanceScore)} + {n(weights.coverage)} × {n(winner.coverageScore)} ≈ <b>{n(winner.weightedScore)}</b>
        </div>
        <div>{!next ? 'Đây là lô duy nhất được chấm điểm trong lượt này.'
          : winner.weightedScore > next.weightedScore
            ? <>Cao hơn lô {next.batchCode} đứng kế tiếp khoảng <b>{n(winner.weightedScore - next.weightedScore)} điểm</b>.</>
            : <>Điểm hiển thị bằng lô {next.batchCode} sau khi làm tròn. Hệ thống xét điểm gốc, sau đó ưu tiên hạn hết sớm hơn rồi mã lô tăng dần.</>}</div>
        {next && <CompareLots key={round} rows={rows} winner={winner} weights={weights} />}
      </div>}
      <div className="stack-xs muted">
        <div><b>Hạn dùng × {n(weights.shelfLife)}</b> · Ưu tiên lô gần hết hạn còn đạt yêu cầu. Điểm bằng 1 − (giờ còn lại − ngưỡng) / (tổng giờ hạn dùng − ngưỡng). Nếu mẫu số ≤ 0, điểm bằng 1.</div>
        <div><b>Khoảng cách × {n(weights.distance)}</b> · Điểm bằng 1 − khoảng cách / {n(weights.maximumDistanceMeters)} m. Hai điểm trên được giới hạn từ 0 đến 1.</div>
        <div><b>Đáp ứng × {n(weights.coverage)}</b> · Chia số thùng lô có thể cấp cho số thùng còn cần, tối đa 1. Sau mỗi lượt, bỏ lô đã chọn và tính lại theo nhu cầu còn thiếu.</div>
      </div>
    </div>
  </Card>;
}

function CompareLots({ rows, winner, weights }: {
  rows: AllocationScore[];
  winner: AllocationScore;
  weights: AllocationWeights;
}) {
  const [id, setId] = useState('');
  const others = rows.filter(row => !row.selected);
  const other = others.find(row => row.batchId === id) ?? others[0];
  if (!other) return null;
  const factors = [
    { name: 'Hạn dùng', weight: weights.shelfLife, first: winner.shelfLifeScore, second: other.shelfLifeScore },
    { name: 'Khoảng cách', weight: weights.distance, first: winner.distanceScore, second: other.distanceScore },
    { name: 'Đáp ứng', weight: weights.coverage, first: winner.coverageScore, second: other.coverageScore },
  ];
  return <details className="trace-compare">
    <summary>So sánh điểm từng tiêu chí với lô khác</summary>
    <div className="stack-sm">
      <label className="strong">So sánh {winner.batchCode} với
        <Select aria-label="Lô đối chiếu" value={other.batchId} onChange={event => setId(event.target.value)}
          options={others.map(s => ({ value: s.batchId, label: s.batchCode + ' · ' + s.warehouseCode }))} />
      </label>
      <SimpleTable compact paginate={false} rows={factors} columns={[
        { header: 'Tiêu chí', cell: f => f.name },
        { header: 'Trọng số', align: 'right', cell: f => n(f.weight) },
        { header: winner.batchCode, align: 'right', cell: f => n(f.first * f.weight) },
        { header: other.batchCode, align: 'right', cell: f => n(f.second * f.weight) },
        { header: 'Chênh lệch', align: 'right', cell: f => {
          const delta = Number(((f.first - f.second) * f.weight).toFixed(6));
          return <strong className={delta > 0 ? 'text-primary' : delta < 0 ? 'text-warn' : undefined}>
            {delta > 0 && '+'}{n(delta || 0)}
          </strong>;
        } },
      ]} />
      <div className="muted small">Mỗi điểm đã nhân trọng số. Số dương là phần {winner.batchCode} hơn {other.batchCode}, số âm là phần kém hơn. Các điểm thành phần đã được làm tròn đến 6 chữ số thập phân.</div>
    </div>
  </details>;
}
