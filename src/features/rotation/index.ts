import { createElement } from 'react';
import { Redirect } from 'react-router-dom';

export function RotationPage() {
  return createElement(Redirect, { to: '/batches' });
}

export const RotationDetailPage = RotationPage;
