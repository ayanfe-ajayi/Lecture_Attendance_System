import { useEffect, useState } from 'react';

// Callers memoize load with useCallback, including the identity/query parameters.
export function useResource(load, pollMilliseconds = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null); setData(null);
    let inFlight = false;
    function fetchData() {
      if (inFlight || cancelled) return;
      inFlight = true;
      Promise.resolve().then(load).then(result => {
        if (!cancelled) { setData(result); setError(null); }
      }).catch(issue => { if (!cancelled) setError(issue); }).finally(() => {
        inFlight = false;
        if (!cancelled) setLoading(false);
      });
    }
    fetchData();
    const interval = pollMilliseconds ? setInterval(fetchData, pollMilliseconds) : null;
    return () => { cancelled = true; if (interval) clearInterval(interval); };
  }, [load, revision, pollMilliseconds]);
  return { data, error, loading, reload: () => setRevision(value => value + 1) };
}
