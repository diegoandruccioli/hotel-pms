import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useRetryableLoad } from './useRetryableLoad';

const INITIAL: string[] = [];

describe('useRetryableLoad', () => {
  it('starts loading and then returns the loaded data', async () => {
    const load = vi.fn().mockResolvedValue(['a']);
    const { result } = renderHook(() => useRetryableLoad(load, INITIAL));
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBe(INITIAL);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(['a']);
    expect(result.current.error).toBeNull();
  });

  it('exposes the error and falls back to the initial data when the load rejects', async () => {
    const boom = new Error('boom');
    const load = vi.fn().mockRejectedValue(boom);
    const { result } = renderHook(() => useRetryableLoad(load, INITIAL));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(boom);
    expect(result.current.data).toBe(INITIAL);
  });

  it('retry loads again, clears the error and returns the new data', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(['b']);
    const { result } = renderHook(() => useRetryableLoad(load, INITIAL));
    await waitFor(() => expect(result.current.error).not.toBeNull());

    act(() => { result.current.retry(); });

    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.data).toEqual(['b']));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('reads again when the loader changes', async () => {
    const first = vi.fn().mockResolvedValue(['one']);
    const second = vi.fn().mockResolvedValue(['two']);
    const { result, rerender } = renderHook(({ load }) => useRetryableLoad(load, INITIAL), {
      initialProps: { load: first },
    });
    await waitFor(() => expect(result.current.data).toEqual(['one']));
    rerender({ load: second });
    await waitFor(() => expect(result.current.data).toEqual(['two']));
  });

  it('does not load while disabled, and loads once enabled', async () => {
    const load = vi.fn().mockResolvedValue(['c']);
    const { result, rerender } = renderHook(({ enabled }) => useRetryableLoad(load, INITIAL, enabled), {
      initialProps: { enabled: false },
    });
    expect(load).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.data).toEqual(['c']));
  });

  it('ignores an answer that arrives after the loader changed', async () => {
    let resolveSlow: (v: string[]) => void = () => {};
    const slow = vi.fn(() => new Promise<string[]>((resolve) => { resolveSlow = resolve; }));
    const fast = vi.fn().mockResolvedValue(['fast']);
    const { result, rerender } = renderHook(({ load }) => useRetryableLoad(load, INITIAL), {
      initialProps: { load: slow as () => Promise<string[]> },
    });
    rerender({ load: fast });
    await waitFor(() => expect(result.current.data).toEqual(['fast']));
    await act(async () => { resolveSlow(['slow']); });
    expect(result.current.data).toEqual(['fast']);
  });

  it('does not update after unmount', async () => {
    let resolveLoad: (v: string[]) => void = () => {};
    const load = vi.fn(() => new Promise<string[]>((resolve) => { resolveLoad = resolve; }));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useRetryableLoad(load, INITIAL));
    unmount();
    await act(async () => { resolveLoad(['late']); });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
