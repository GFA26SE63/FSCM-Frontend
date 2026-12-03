import { graphql } from '@/shared/api/graphql';
import { http } from '@/shared/api/http';
import { ApiError } from '@/shared/api/errors';

import { applyLabelPrintLayout, keepLabels } from './printLayout';

import {
  isPrintableLabel,
  type GenerateQrLabelRequest,
  type PrintTarget,
  type QrLabel,
  type QrLabelDetail,
  type QrGenerationCapacity,
} from './types';

const labelFields = `
  id qrCode qrPayload batchId batchCode warehouseId warehouseCode productId sku productName
  productionDate expirationDate goodsReceiptId receiptCode quantity status parentLabelId parentQrCode
  rootLabelId rootQrCode blobUrl version generatedAt updatedAt invalidatedAt
  currentPalletCode originalPalletCode
`;

async function listLabels(params?: { warehouseId?: string; batchId?: string }): Promise<QrLabel[]> {
  const data = await graphql<{ qrLabelReads: QrLabel[] }>(`
    query QrLabelReads($warehouseId: UUID, $batchId: UUID) {
      qrLabelReads(warehouseId: $warehouseId, batchId: $batchId) { ${labelFields} }
    }
  `, params);
  return data.qrLabelReads;
}

export const qrLabelApi = {
  list: listLabels,
  listByBatch: (batchId: string) => listLabels({ batchId }),

  generationCapacity: async (batchId: string): Promise<QrGenerationCapacity> => {
    const data = await graphql<{ qrGenerationCapacity: QrGenerationCapacity }>(`
      query QrGenerationCapacity($batchId: UUID!) {
        qrGenerationCapacity(batchId: $batchId) { batchId physicalQuantity labelledQuantity unlabelledQuantity }
      }
    `, { batchId });
    return data.qrGenerationCapacity;
  },

  generate: (req: GenerateQrLabelRequest, idempotencyKey?: string): Promise<void> => {
    const key =
      idempotencyKey ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

    return http
      .post<void>('/qr-labels', req, {
        headers: {
          'Idempotency-Key': key,
        },
      })
      .then((res) => res.data);
  },

  detail: async (qrCode: string): Promise<QrLabelDetail> => {
    const data = await graphql<{ qrLabelRead: QrLabelDetail }>(`
      query QrLabelRead($qrCode: String!) {
        qrLabelRead(qrCode: $qrCode) {
          label { ${labelFields} }
          lineage { ${labelFields} }
          events { id labelId operationKey eventType warehouseId warehouseCode fromStatus toStatus quantity referenceCode note performedByUserId occurredAt }
        }
      }
    `, { qrCode });
    return data.qrLabelRead;
  },

  printable: async (target: PrintTarget): Promise<string> => {
    if (target.kind === 'batch') {
      const { batchQrPrintHtml } = await graphql<{ batchQrPrintHtml: string }>(
        'query BatchQrPrintHtml($batchId: UUID!) { batchQrPrintHtml(batchId: $batchId) }', { batchId: target.batchId },
      );
      return applyLabelPrintLayout(target.qrCodes ? keepLabels(batchQrPrintHtml, target.qrCodes) : batchQrPrintHtml);
    }

    // Kiểm tra lại trạng thái mới nhất trước khi lấy HTML.
    const detail = await qrLabelApi.detail(target.qrCode);

    if (!isPrintableLabel(detail.label)) {
      throw new ApiError(
        409,
        'Không thể in tem',
        'Tem đã bị vô hiệu hóa. Hãy tải lại danh sách tem.',
      );
    }

    const { qrPrintHtml } = await graphql<{ qrPrintHtml: string }>(
      'query QrPrintHtml($code: String!) { qrPrintHtml(code: $code) }', { code: target.qrCode },
    );
    return applyLabelPrintLayout(qrPrintHtml);
  },
};
