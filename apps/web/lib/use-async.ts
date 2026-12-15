'use client';

import * as React from 'react';
import { errorMessage } from './api';

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

export function useAsync<T>(
  loader: () => Promise<T>,
  deps: React.DependencyList = [],
): AsyncState<T> & { reload: (silent?: boolean) => Promise<void>; setData: (data: T) => void } {
  const [state, setState] = React.useState<AsyncState<T>>({
    data: null,
    error: null,
    loading: true,
  });

  const loaderRef = React.useRef(loader);
  loaderRef.current = loader;
  const requestRef = React.useRef(0);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Invalide toute reponse encore en vol au demontage.
      requestRef.current += 1;
    };
  }, []);

  const load = React.useCallback(async (silent = false) => {
    const requestId = ++requestRef.current;
    if (!silent) setState((current) => ({ ...current, loading: true }));
    try {
      const data = await loaderRef.current();
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setState({ data, error: null, loading: false });
    } catch (error) {
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setState((current) => ({ ...current, error: errorMessage(error), loading: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, ...deps]);

  const setData = React.useCallback((data: T) => {
    if (!mountedRef.current) return;
    setState((current) => ({ ...current, data }));
  }, []);

  return { ...state, reload: load, setData };
}
