import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/shared/auth/AuthContext';
import { errorMessage } from '@/shared/api/errors';
import { formatDate, formatDateTime } from '@/shared/lib/dates';
import { formatCases } from '@/shared/lib/format';
import { useNavigate } from '@/shared/router/compat';
import { Button, Callout, Checkbox, FormField, TextArea, useToast } from '@/shared/ui';
import { productionPlans, type FiscalYearOption, type PlanLine, type PlanRun } from './api';
import { changeBaseline, lineKey, monthLabel, periodLabel, statusLabels } from './planning';

export type PlanAction =
  | { type: 'generate'; fiscalYear: FiscalYearOption; rerun?: boolean }
  | { type: 'adjust'; run: PlanRun; edits: { line: PlanLine; cartons: number }[] }
  | { type: 'approve'; run: PlanRun; changes: PlanLine[] }
  | { type: 'reject'; run: PlanRun };

function execute(action: PlanAction, reason: string) {
  switch (action.type) {
    case 'generate': return productionPlans.generate(action.fiscalYear.code);
    case 'approve': return productionPlans.approve(action.run.id);
    case 'reject': return productionPlans.reject(action.run.id, reason);
    case 'adjust': return productionPlans.adjust(action.run.id, action.edits.map(({ line, cartons }) => ({
      productId: line.productId, warehouseId: line.warehouseId, month: line.month, plannedCartons: cartons,
    })), reason);
  }
}

export function PlanDialog({ action, onClose }: { action: PlanAction; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const navigate = useNavigate();
  const cache = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const warnings = action.type === 'approve' ? action.run.warnings ?? [] : [];
  const cannotSubmit = (!!warnings.length && !acknowledged) || (action.type === 'approve' && action.run.blocked);
  const requiresReason = action.type === 'adjust' || action.type === 'reject';
  const title = {
    generate: 'Lập kế hoạch sản xuất năm tài chính',
    adjust: 'Xác nhận điều chỉnh',
    approve: 'Duyệt kế hoạch',
    reject: 'Từ chối kế hoạch',
  }[action.type];
  const save = useMutation({
    mutationFn: () => execute(action, reason.trim()),
    onSuccess: (result) => {
      void cache.invalidateQueries({ queryKey: ['production-plans'], exact: true });
      void cache.invalidateQueries({ queryKey: ['production-plans', 'settings'], exact: true });
      cache.setQueryData(['production-plans', result.run.id], result);
    },
  });
  const canHold = action.type === 'generate' || (action.type === 'adjust' && action.run.algorithmVersion === 2);
  const confirm = action.type === 'reject' ? 'Từ chối' : isAdmin ? 'Công bố cho nhà máy' : 'Gửi duyệt';

  return <dialog className="plan-dialog" ref={dialog} aria-labelledby="plan-action-title" onCancel={event => {
    event.preventDefault();
    if (!save.isPending) onClose();
  }}>
    <form className="modal" onSubmit={event => {
      event.preventDefault();
      if (!save.isPending && !cannotSubmit) save.mutate(undefined, { onSuccess: ({ run }) => {
        toast.show(periodLabel(run) + ' · ' + statusLabels[run.status]);
        onClose();
        if (action.type === 'generate' || action.type === 'adjust') navigate('/production-plans/' + run.id);
      } });
    }}>
      <h2 className="modal-hd modal-title" id="plan-action-title">{title}</h2>
      <div className="modal-bd">
        {action.type === 'generate' ? <>
          <strong>{action.fiscalYear.code} ({formatDate(action.fiscalYear.planStartDate ?? action.fiscalYear.startDate)} – {formatDate(action.fiscalYear.endDate)})</strong>
          <span>
            Master Plan V2 dùng dữ liệu lịch sử tối đa 24 tháng tính đến hết {formatDate(action.fiscalYear.previousEndDate)}
            {action.fiscalYear.previousCode && action.fiscalYear.previousClosingAt &&
              ` (đã chốt sổ ${action.fiscalYear.previousCode} lúc ${formatDateTime(action.fiscalYear.previousClosingAt)})`}.
            {' '}Đơn hàng của năm mới và các phân bổ kho ghi nhận từ thời điểm chốt sổ trở đi sẽ bị loại.
            {action.rerun && ' Hệ thống lập lại bản mới cho năm tài chính đã bị từ chối.'}
          </span>
        </> : <>
          <strong>{periodLabel(action.run)} · Bản {action.run.revision} · {formatCases(action.run.plannedCartons)}</strong>
          {action.type === 'adjust' && <div>
            <strong>{action.edits.length} dòng thay đổi</strong>
            <ul>{action.edits.map(({ line, cartons }) =>
              <li key={lineKey(line)}>
                {monthLabel(line.month)} · {line.sku} · {line.warehouseCode} · {formatCases(line.plannedCartons)} → {formatCases(cartons)}
              </li>)}</ul>
            Tổng mới {formatCases(action.run.plannedCartons + action.edits.reduce((sum, e) => sum + e.cartons - e.line.plannedCartons, 0))}
          </div>}
          {action.type === 'approve' && action.changes.length > 0 && <details className="plan-method" open={action.changes.length <= 5}>
            <summary>{action.changes.length} dòng thay đổi trong toàn bộ kế hoạch</summary>
            <ul>{action.changes.map(line => {
              const before = changeBaseline(line);
              return <li key={lineKey(line)}>
                <strong>{line.sku} · {line.warehouseCode} · {monthLabel(line.month)}</strong>
                <div>{before === line.publishedCartons ? 'Đã công bố' : 'Trước điều chỉnh'}{' '}
                  {formatCases(before)} → {formatCases(line.plannedCartons)}</div>
                {line.modifiedBy && <div className="small muted">
                  {line.recalculated ? 'Tự tính lại sau điều chỉnh của ' : 'Điều chỉnh bởi '}{line.modifiedBy}
                </div>}
              </li>;
            })}</ul>
          </details>}
        </>}
        {action.type !== 'reject' && <Callout tone={isAdmin ? 'warn' : 'info'}>
          {isAdmin ? 'Bản này sẽ áp dụng làm kế hoạch chính thức cho nhà máy của năm tài chính đã chọn.'
            : 'Quản trị viên cần duyệt trước khi nhà máy thấy kế hoạch.'}
        </Callout>}
        {isAdmin && canHold && <div className="muted">Nếu cần kiểm tra quy chuẩn, tồn kho hoặc công suất,
          hệ thống sẽ giữ bản mới ở trạng thái chờ duyệt và giữ nguyên lịch đang áp dụng.</div>}
        {warnings.length > 0 && <>
          <Callout tone="warn"><strong>Lưu ý trước khi duyệt</strong>
            <ul className="plan-warnings">{warnings.map((message, i) => <li key={i}>{message}</li>)}</ul>
          </Callout>
          <Checkbox checked={acknowledged} onChange={setAcknowledged} label="Tôi đã xem các cảnh báo và xác nhận kế hoạch có thể thực hiện." />
        </>}
        {requiresReason && <FormField label={action.type === 'adjust' ? 'Lý do điều chỉnh' : 'Lý do từ chối'} required>
          <TextArea required rows={3} maxLength={500} value={reason} disabled={save.isPending}
            onChange={e => setReason(e.target.value)} />
        </FormField>}
        {save.isError && <div role="alert"><Callout tone="danger">{errorMessage(save.error)}</Callout></div>}
      </div>
      <div className="modal-ft">
        <Button onClick={onClose} disabled={save.isPending}>Hủy</Button>
        <Button type="submit" variant={action.type === 'reject' ? 'danger-solid' : 'primary'} loading={save.isPending}
          disabled={cannotSubmit || (requiresReason && !reason.trim())}>{confirm}</Button>
      </div>
    </form>
  </dialog>;
}
