import { graphql } from '@/shared/api/graphql';
import type { FinancialReportResult, ReceivablesReportResult, PromotionsReportResult, LoyaltyReportResult, ClaimsReportResult, FulfillmentReportResult, InventoryRiskReportResult } from './types';

export async function loadFinancialReport(query: {
  fromDate: string;
  toDate: string;
  tab?: string;
  regionId?: string;
  salesGroupId?: string;
  search?: string;
  status?: string;
  paymentMethod?: string;
  page?: number;
  pageSize?: number;
}): Promise<FinancialReportResult> {
  const data = await graphql<{ financialReport: FinancialReportResult }>(`
    query FinancialReport($query: FinancialReportQueryInput!) {
      financialReport(query: $query) {
        fromDate toDate tab scope
        summary {
          createdOrderCount completedOrderCount grossOrderValue discountAmount claimAdjustmentAmount
          recognizedRevenue collectedAmount unappliedCreditAmount refundedAmount pendingRefundAmount
          writeOffLossValue writeOffIncluded netCashflow
        }
        orders {
          page pageSize totalCount
          items {
            orderId orderCode createdAt recognitionDate retailerId retailerCode retailerName regionName
            salesGroupCode salesGroupName salesUserName status paymentMethod grossAmount discountAmount
            adjustmentAmount netRecognizedAmount paidAmount remainingAmount
          }
        }
        receipts {
          page pageSize totalCount
          items {
            receiptId receiptCode confirmedAt channel retailerId retailerCode retailerName regionName
            receivedAmount allocatedAmount unappliedCreditAmount confirmedByName reference note
          }
        }
        refunds {
          page pageSize totalCount
          items {
            refundId refundCode orderId orderCode retailerId retailerCode retailerName regionName amount status
            recipient reason createdAt submittedByName submittedAt verifiedByName verifiedAt transactionReference
          }
        }
        notes
      }
    }
  `, { query });
  return data.financialReport;
}

export async function loadReceivablesReport(query: {
  dueFrom?: string;
  dueTo?: string;
  view?: string;
  regionId?: string;
  salesGroupId?: string;
  search?: string;
  bucket?: string;
  includeSettled?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<ReceivablesReportResult> {
  const data = await graphql<{ receivablesReport: ReceivablesReportResult }>(`
    query ReceivablesReport($query: ReceivablesReportQueryInput!) {
      receivablesReport(query: $query) {
        asOfDate view scope
        summary {
          openInvoiceCount settledInvoiceCount debtorRetailerCount totalReceivable currentAmount overdue1To7Amount
          overdue8To30Amount overdue31PlusAmount totalOverdueAmount
        }
        buckets {
          key label invoiceCount amount
        }
        invoices {
          page pageSize totalCount
          items {
            paymentId orderId orderCode hasDeliveryInvoice invoiceCode retailerId retailerCode retailerName regionName salesGroupCode
            salesGroupName salesUserName orderCreatedAt deliveredDate dueDate daysOverdue agingBucket
            adjustedAmount confirmedAmount outstandingAmount paymentStatus payOsLinkStatus creditLimit note
          }
        }
        customers {
          page pageSize totalCount
          items {
            retailerId retailerCode retailerName regionName salesGroupName salesUserName openInvoices
            overdueInvoices adjustedTotal paidTotal outstandingTotal overdueTotal maxDaysOverdue creditLimit
            creditTermDays unappliedCreditAmount
          }
        }
        notes
      }
    }
  `, { query });
  return data.receivablesReport;
}

export async function loadPromotionsReport(query: {
  fromDate: string;
  toDate: string;
  regionId?: string;
  retailer?: string;
  program?: string;
  exactProgramCode?: string;
  itemSearch?: string;
  itemOrderStatus?: string;
  itemSort?: string;
  itemSortDescending?: boolean;
  discountType?: string;
  status?: string;
  completedOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PromotionsReportResult> {
  const data = await graphql<{ promotionsReport: PromotionsReportResult }>(`
    query PromotionsReport($query: PromotionsReportQueryInput!) {
      promotionsReport(query: $query) {
        fromDate toDate scope
        summary {
          appliedOrderCount completedOrderCount totalQuantity grossAmount campaignDiscountAmount
          shelfLifeDiscountAmount totalDiscountAmount netAmount completedNetAmount completedDiscountAmount
          effectiveDiscountRatePercent
        }
        byProgram {
          programCode programName discountType orderCount completedOrderCount totalQuantity grossAmount
          discountAmount campaignDiscountAmount shelfLifeDiscountAmount netAmount completedDiscountAmount
          completedNetAmount discountRatePercent
        }
        items {
          page pageSize totalCount
          items {
            id acceptedAt orderId orderCode orderStatus retailerId retailerCode retailerName regionName
            discountType programCode programName sku productName batchCode quantity listUnitPrice grossAmount
            campaignDiscountAmount shelfLifeDiscountAmount totalDiscountAmount netAmount explanation
          }
        }
        notes
      }
    }
  `, { query });
  return data.promotionsReport;
}

export async function loadLoyaltyReport(query: {
  fromDate: string;
  toDate: string;
  tab?: string;
  regionId?: string;
  retailer?: string;
  program?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<LoyaltyReportResult> {
  const data = await graphql<{ loyaltyReport: LoyaltyReportResult }>(`
    query LoyaltyReport($query: LoyaltyReportQueryInput!) {
      loyaltyReport(query: $query) {
        fromDate toDate tab scope
        summary {
          totalRedemptions pendingRedemptions completedRedemptions overdueRedemptions redeemedPointsCompleted
          giftsDeliveredQuantity periodEarnedPoints periodUsedPoints periodExpiredPoints periodNetPointChange
          currentAvailablePoints currentHeldPoints activeCardCount
        }
        redemptions {
          page pageSize totalCount
          items {
            id createdAt retailerId retailerCode retailerName regionName programCode programName rewardCode
            rewardName quantity redeemedPoints status orderId orderCode transactionId createdByName
            approvedByUserId approvedByName approvedAt deliveredByName deliveredAt fulfilledAt cancelledAt note
          }
        }
        ledger {
          page pageSize totalCount
          items {
            id createdAt retailerId retailerCode retailerName regionName programCode programName transactionType
            points balanceAfter orderId orderCode createdByName note
          }
        }
        balances {
          page pageSize totalCount
          items {
            retailerId retailerCode retailerName regionName salesGroupName currentPoints heldPoints
            lifetimeEarnedPoints lifetimeRedeemedPoints pendingRedemptionsCount lastTransactionAt
            earliestProgramExpiryAt
          }
        }
        notes
      }
    }
  `, { query });
  return data.loyaltyReport;
}

export async function loadClaimsReport(query: {
  fromDate: string;
  toDate: string;
  regionId?: string;
  retailer?: string;
  search?: string;
  requestType?: string;
  settlementMethod?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<ClaimsReportResult> {
  const data = await graphql<{ claimsReport: ClaimsReportResult }>(`
    query ClaimsReport($query: ClaimsReportQueryInput!) {
      claimsReport(query: $query) {
        fromDate toDate scope
        summary {
          totalClaims openClaims resolvedClaims physicalCollectionPendingCount averageResolutionHours
          requestedQuantity approvedQuantity totalDebtOffsetAmount totalRefundAmount completedRefundAmount
        }
        byWarehouse {
          warehouseCode warehouseName claimCount openCount approvedQuantity financialImpactAmount
        }
        items {
          page pageSize totalCount
          items {
            id claimCode reportedAt orderId orderCode retailerId retailerCode retailerName regionName
            salesGroupName salesUserName warehouseCode warehouseName requestType settlementMethod resolutionType
            status requestedQuantity approvedQuantity handledQuantity requiresCollection physicalHandlingCompleted
            financialAdjustmentApplied debtOffsetAmount refundAmount refundId refundCode refundStatus returnDocCode
            returnDocStatus reviewedByName reviewedAt resolvedAt resolutionHours note
          }
        }
        notes
      }
    }
  `, { query });
  return data.claimsReport;
}

export async function loadFulfillmentReport(query: {
  fromDate: string;
  toDate: string;
  tab?: string;
  regionId?: string;
  warehouseId?: string;
  search?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<FulfillmentReportResult> {
  const data = await graphql<{ fulfillmentReport: FulfillmentReportResult }>(`
    query FulfillmentReport($query: FulfillmentReportQueryInput!) {
      fulfillmentReport(query: $query) {
        fromDate toDate tab scope
        summary {
          shipmentCount deliveredShipmentCount exceptionShipmentCount fillRatePercent onTimeRatePercent
          shortageCartons goodsReceiptCount goodsReceiptCartons pickingCount pickingExceptionCount transferCount
          transferInTransitCount
        }
        shipments {
          page pageSize totalCount
          items {
            shipmentId shipmentCode orderId orderCode warehouseCode warehouseName retailerCode retailerName
            driverName plateNumber status totalQuantity receivedQuantity shortageQuantity readyAt issuedAt
            dispatchedAt receivedAt estimatedArrivalAt isOnTime transitHours exceptionReason
          }
        }
        drivers {
          page pageSize totalCount
          items {
            driverId driverCode driverName plateNumber warehouseCode tripCount completedTrips exceptionTrips
            onTimeTrips totalCartons receivedCartons fillRatePercent onTimeRatePercent
          }
        }
        inbound {
          page pageSize totalCount
          items {
            documentId documentCode sourceType createdAt completedAt warehouseCode warehouseName regionName
            lineCount receivedQuantity status leadTimeHours createdByName note
          }
        }
        picking {
          page pageSize totalCount
          items {
            pickingId pickingCode orderId orderCode warehouseCode warehouseName status lineCount requestedQuantity
            pickedQuantity createdAt startedAt confirmedAt pickingMinutes assigneeName confirmedByName
          }
        }
        transfers {
          page pageSize totalCount
          items {
            transferId transferCode sourceWarehouseCode sourceWarehouseName destinationWarehouseCode
            destinationWarehouseName status driverName plateNumber requestedQuantity dispatchedQuantity
            receivedQuantity requestedAt dispatchedAt receivedAt inTransitHours note
          }
        }
        notes
      }
    }
  `, { query });
  return data.fulfillmentReport;
}

export async function loadInventoryRiskReport(query: {
  fromDate: string;
  toDate: string;
  tab?: string;
  regionId?: string;
  warehouseId?: string;
  search?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<InventoryRiskReportResult> {
  const data = await graphql<{ inventoryRiskReport: InventoryRiskReportResult }>(`
    query InventoryRiskReport($query: InventoryRiskReportQueryInput!) {
      inventoryRiskReport(query: $query) {
        fromDate toDate tab scope
        summary {
          nearExpiryBatchCount nearExpiryCartons expiredUnsoldBatchCount expiredUnsoldCartons
          estimatedExpiryRiskValue activeLockCount activeLockedCartons locksRequiringResolutionCount
          estimatedLockedValue writeOffDocCount disposedCartonsInPeriod estimatedWriteOffLossValue
        }
        expiry {
          page pageSize totalCount
          items {
            batchId batchCode warehouseId warehouseCode warehouseName regionName sku productName productionDate
            expirationDate daysUntilExpiry expiryStatus physicalQuantity reservedQuantity lockedQuantity
            availableQuantity hasActiveBatchPromo unitPrice estimatedAtRiskValue
          }
        }
        locks {
          page pageSize totalCount
          items {
            lockId warehouseCode warehouseName regionName batchCode sku productName expirationDate lockedQuantity
            reason requiresResolution status daysOpen lockedByName releasedByName createdAt releasedAt
            estimatedValue note
          }
        }
        disposals {
          page pageSize totalCount
          items {
            lineId writeOffId writeOffCode createdAt warehouseId warehouseCode warehouseName regionName batchCode
            sku productName expirationDate quantity unitPriceAtWriteOff lossAmount disposalMethod createdByName
            note
          }
        }
        notes
      }
    }
  `, { query });
  return data.inventoryRiskReport;
}
