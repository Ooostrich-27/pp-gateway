import { useEffect, useState } from 'react';
import { api } from './api.js';

export function useResource(path) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    api(path)
      .then((data) => {
        if (live) setState({ status: 'ready', data, error: '' });
      })
      .catch((error) => {
        if (!live) return;
        setState((current) => ({
          status: current.data ? 'ready' : 'error',
          data: current.data,
          error: error.message,
        }));
      });
    return () => {
      live = false;
    };
  }, [path, tick]);

  return { ...state, reload: () => setTick((value) => value + 1) };
}
