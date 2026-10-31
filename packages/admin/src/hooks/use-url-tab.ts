import { useSearchParams } from 'react-router-dom';

// Keeps the open tab in the URL query, so a refresh or a shared link opens the same tab. The fallback tab leaves the
// URL clean. Other query parameters on the page are kept.
export function useUrlTab<T extends string>(param: string, tabs: readonly T[], fallback: T) {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get(param);
  const value = (tabs as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback;

  function setValue(next: T) {
    const params = new URLSearchParams(searchParams);
    if (next === fallback) params.delete(param);
    else params.set(param, next);
    setSearchParams(params, { replace: true });
  }

  return [value, setValue] as const;
}
