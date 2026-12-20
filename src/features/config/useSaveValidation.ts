import { useState } from 'react';

// Only display errors for the draft the user actually tried to save.
export function useSaveValidation(valid: boolean, ...draft: unknown[]) {
  const [rejected, setRejected] = useState<unknown[] | null>(null);
  const changed = rejected !== null && draft.some((field, i) => !Object.is(field, rejected[i]));
  if (changed) setRejected(null);
  const showErrors = !valid && rejected !== null && !changed;

  function validate() {
    setRejected(valid ? null : draft);
    return valid;
  }

  return { showErrors, validate };
}
