import { createElement } from 'react';
import { Redirect } from 'react-router-dom';

export function TransfersPage() {
  return createElement(Redirect, { to: '/warehouse-transfers' });
}

export const TransferDetailPage = TransfersPage;
