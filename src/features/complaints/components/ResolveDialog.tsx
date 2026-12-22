import { useAuth } from '@/shared/auth/AuthContext';
import { can } from '@/shared/auth/permissions';
import { FormDialog, FormField, TextArea } from '@/shared/ui';
import { useComplaint, useDecideComplaint } from '../hooks';
import type { ComplaintDecision } from '../api';
import { settlementLabel } from '../types';

const MIN_REASON_LENGTH = 5;

const reasonLabel = (decision: string) =>
  decision === 'reject' ? 'Lý do từ chối'
    : decision === 'requestEvidence' ? 'Bằng chứng cần bổ sung'
    : 'Căn cứ chấp nhận / ghi chú';

const reasonPlaceholder = (decision: string) =>
  decision === 'reject' ? 'Nêu rõ lý do từ chối khiếu nại'
    : decision === 'requestEvidence' ? 'Nêu rõ bằng chứng nhà bán lẻ cần bổ sung (ảnh tem, biên bản giao nhận…)'
    : 'Nêu căn cứ chấp nhận khiếu nại';

/**
 * F62 review dialog. Admin approves or rejects; Operator can only ask the
 * retailer for more evidence.
 */
export function ResolveDialog({ code, onClose }: { code: string | null; onClose: () => void }) {
  const decide = useDecideComplaint();
  const query = useComplaint(code ?? '');
  const { user } = useAuth();
  const mayDecide = can(user, 'complaints.decide');
  const claim = query.data;
  if (!code || !claim) return null;
  if (claim.status === 'Approved' && !mayDecide) return null;
  const options = claim?.status === 'Approved' ? [{value:'approve',label:claim.origin === 'POD' ? 'Chốt xử lý POD đã duyệt' : 'Chốt tài chính cho yêu cầu đã duyệt'}] : [
    { value: 'requestEvidence', label: 'Yêu cầu nhà bán lẻ bổ sung bằng chứng' },
    ...(mayDecide
      ? [
          { value: 'approve', label: 'Chấp nhận và chọn phương án xử lý' },
          { value: 'reject', label: 'Từ chối khiếu nại (bắt buộc nêu lý do)' },
        ]
      : []),
  ];
  // The server fixes compensation by payment method: prepaid is refunded, credit reduces debt.
  const fromPod = claim.origin === 'POD';
  const requiredSettlement = fromPod ? 'None' : claim.orderPaymentMethod === 'Prepaid' ? 'CashRefund'
    : claim.orderPaymentMethod === 'Credit' ? 'DebtOffset' : undefined;
  const settlementOptions = claim.status === 'Approved' && claim.approvedSettlementMethod
    ? [{ value: claim.approvedSettlementMethod, label: settlementLabel(claim.approvedSettlementMethod) }]
    : (fromPod ? [{ value: 'None', label: 'Chưa tính tiền, không bồi hoàn lần nữa' }]
      : [{ value: 'DebtOffset', label: 'Cấn trừ công nợ' }, { value: 'CashRefund', label: 'Hoàn tiền' }])
        .filter(o => !requiredSettlement || o.value === requiredSettlement);
  return (
    <FormDialog
      open={!!code}
      width={560}
      columns={1}
      title={`Xử lý yêu cầu ${code}`}
      submitLabel="Xác nhận"
      initial={{ decision: claim.status === 'Approved' ? 'approve' : 'requestEvidence', result: '', approvedQuantity: claim.approvedQuantity ?? claim.requestedQuantity ?? claim.expectedQuantity - claim.actualQuantity,
        settlementMethod: claim.approvedSettlementMethod ?? requiredSettlement ?? claim.settlementMethod ?? 'DebtOffset',
        resolutionType: claim.resolutionType ?? 'FinancialAdjustment', waive: false, waiverReason: '' }}
      fields={[
        ...(claim.reasonName ? [{ key: 'reasonName', type: 'info' as const, label: 'Lý do', info: () => claim.reasonName }] : []),
        ...(claim.requestedHandlingName ? [{ key: 'requestedHandlingName', type: 'info' as const,
          label: 'Hình thức xử lý mong muốn', info: () => claim.requestedHandlingName }] : []),
        { key: 'decision', type: 'select', required: true, label: 'Quyết định', options },
        { key: 'approvedQuantity', type: 'number', required: true, label: 'Số thùng được duyệt', visible: v => v.decision === 'approve',
          validate: value => !Number.isInteger(Number(value)) || Number(value) <= 0 || Number(value) > (claim.requestedQuantity ?? claim.expectedQuantity - claim.actualQuantity) ? 'Số nguyên dương, không vượt số yêu cầu.' : undefined },
        { key: 'resolutionType', type: 'select', label: 'Cách xử lý', required: true, visible: v => v.decision === 'approve' && claim.status === 'Open',
          options: fromPod ? [{ value: 'FinancialAdjustment', label: 'Xử lý ngoại lệ POD, chưa tính tiền' }]
            : [{ value: 'FinancialAdjustment', label: 'Cấn trừ hoặc hoàn tiền' },
              { value: 'Replacement', label: claim.issueType === 'Shortage' ? 'Giao bù hàng thiếu' : 'Đổi hàng' }] },
        { key: 'settlementMethod', type: 'select', label: 'Phương án tài chính', required: true, visible: v => v.decision === 'approve' && v.resolutionType !== 'Replacement',
          options: settlementOptions },
        { key: 'policy', type: 'info', label: 'Đối soát', visible: v => v.decision === 'approve' && v.resolutionType !== 'Replacement',
          info: () => fromPod ? 'Phần hàng này đã bị loại khỏi hóa đơn. Không trừ tiền hoặc điểm lần hai. Nếu tiếp tục giao, mở đơn SO gốc để lập/duyệt lịch DO bù theo nhu cầu còn lại; DO bù tính tiền khi thực nhận. Hàng hỏng cần thu hồi hoặc có lý do miễn xử lý.'
            : 'Khoản chưa thu được cấn trừ. Phần đã thu thừa chuyển sang quy trình hoàn tiền. Yêu cầu trả hoặc thu hồi chờ kho xác nhận.' },
        { key: 'waive', type: 'check', label: fromPod ? 'Miễn xử lý hàng thực tế (bắt buộc có lý do)' : 'Miễn xử lý hàng thực tế và chốt tài chính ngay',
          visible: v => v.decision === 'approve' && (claim.requestType !== 'Complaint' || !!claim.requiresCollection || (v.resolutionType === 'Replacement' && claim.issueType === 'Damaged')) },
        { key: 'waiverReason', type: 'textarea', required: true, label: 'Lý do miễn xử lý hàng', visible: v => v.decision === 'approve' && !!v.waive },
        {
          key: 'result',
          type: 'custom',
          required: true,
          label: 'Lý do / ghi chú',
          // Custom so the message names what is missing for the chosen decision, and so a
          // whitespace-only or one-word reason is not accepted.
          validate: (value, v) => {
            const text = String(value ?? '').trim();
            if (text.length >= MIN_REASON_LENGTH) return undefined;
            const what = v.decision === 'reject' ? 'lý do từ chối'
              : v.decision === 'requestEvidence' ? 'nội dung bằng chứng cần bổ sung'
              : 'căn cứ chấp nhận';
            return text.length === 0
              ? `Vui lòng nhập ${what}.`
              : `Vui lòng nhập ${what} rõ ràng (tối thiểu ${MIN_REASON_LENGTH} ký tự).`;
          },
          render: (v, set, error) => (
            <FormField label={reasonLabel(String(v.decision))} required error={error}
              hint={!error ? 'Nội dung này được gửi cho nhà bán lẻ và lưu vào lịch sử xử lý.' : undefined}>
              <TextArea value={v.result ?? ''} invalid={!!error} onChange={(e) => set('result', e.target.value)}
                placeholder={reasonPlaceholder(String(v.decision))} />
            </FormField>
          ),
        },
      ]}
      onClose={onClose}
      onSubmit={async (v) => {
        await decide.mutateAsync({ code, id: claim.id, expectedVersion: claim.version, decision: v.decision as ComplaintDecision, text: String(v.result).trim(),
          ...(v.decision === 'approve' ? { approvedQuantity: Number(v.approvedQuantity), settlementMethod: String(v.settlementMethod),
            ...(claim.status === 'Open' ? { resolutionType: String(v.resolutionType) } : {}),
            expectedVersion: claim.version, waivePhysicalHandling: !!v.waive, waiverReason: String(v.waiverReason).trim() } : {}) });
        onClose();
      }}
    />
  );
}
