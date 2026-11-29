import { useCallback, useEffect, useState } from 'react';

export interface RetryableLoad<T> {
  /** The loaded value, or `initial` before the first answer and after a failure. */
  data: T;
  loading: boolean;
  /** What the loader rejected with; `null` while loading and after a success. */
  error: unknown;
  /** Runs the loader again. */
  retry: () => void;
}

interface Settled<T> {
  load: () => Promise<T>;
  attempt: number;
  ok: boolean;
  data: T;
  error: unknown;
}

/**
 * Loads secondary data for a form (room list, menu, code tables) and keeps a failure visible
 * instead of folding it into an empty list: a form that cannot tell "none" from "could not read"
 * shows a false "no rooms" and leaves the user stuck.
 *
 * `load` must be a stable reference (module-level function or `useCallback`): a new one reads
 * again, which is how a form re-reads when its dates change. `initial` is read once, on mount. `enabled = false` loads nothing and is not loading.
 *
 * Loading is derived (an answer that belongs to an older loader or attempt does not count), so no
 * state is set synchronously inside the effect.
 */
export function useRetryableLoad<T>(load: () => Promise<T>, initial: T, enabled = true): RetryableLoad<T> {
  const [initialValue] = useState(initial);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    load()
      .then((data) => {
        if (!cancelled) setSettled({ load, attempt, ok: true, data, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) setSettled({ load, attempt, ok: false, data: initialValue, error });
      });
    return () => { cancelled = true; };
  }, [load, enabled, attempt, initialValue]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const current = settled !== null && settled.load === load && settled.attempt === attempt ? settled : null;
  return {
    data: settled !== null && settled.ok ? settled.data : initialValue,
    loading: enabled && current === null,
    error: current !== null && !current.ok ? current.error : null,
    retry,
  };
}
