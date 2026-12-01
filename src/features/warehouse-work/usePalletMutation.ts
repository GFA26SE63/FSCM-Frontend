import { useRef, useState } from 'react';
import { errorMessage, toApiError } from '@/shared/api/errors';
import { palletOperation, type PalletOperation } from './warehousePalletModel';

/** A lost response must retry the same payload, including its original snapshot/version. */
export function usePalletMutation<T>(scope: string, execute: (payload: T, operationId: string) => Promise<unknown>, onSuccess: (result: unknown, payload: T) => void, onRejected: () => void) {
  const operation = useRef<PalletOperation | null>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<T | null>(null);
  const [error, setError] = useState('');
  async function submit(payload: T) {
    if (running.current) return;
    running.current = true; setBusy(true); setError('');
    operation.current = palletOperation(operation.current, scope, payload);
    try {
      const result = await execute(payload, operation.current.operationId);
      operation.current = null; setRetry(null);
      onSuccess(result, payload);
    } catch (e) {
      const status = toApiError(e).status;
      setError(errorMessage(e));
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        operation.current = null; setRetry(null); onRejected();
      } else setRetry(payload);
    } finally { running.current = false; setBusy(false); }
  }
  return { busy, retry, error, setError, submit, locked: busy || retry !== null };
}
