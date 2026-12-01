export const pickingShortageDecisions = {
  WaitForOriginalLot: 'Chờ bổ sung đúng lô đã phân bổ',
  ProposeAlternateLot: 'Đề nghị phân bổ lô khác',
  ProposePartialDispatch: 'Đề nghị giao phần có sẵn',
  ProposeCloseShort: 'Đề nghị chốt phần thiếu',
};

export type PickingShortageDecision = keyof typeof pickingShortageDecisions;

export const pickingShortageDecisionOptions = Object.entries(pickingShortageDecisions)
  .map(([value, label]) => ({ value, label }));
