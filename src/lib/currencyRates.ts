// Live exchange rates — fetched from open.er-api.com (same data source as XE)
// Cached in sessionStorage for the browser session to avoid repeated fetches

const CACHE_KEY = 'live_fx_rates';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface RatesCache {
  rates: Record<string, number>; // key = currency code, value = 1 USD = X units
  fetchedAt: number;
}

// Fallback rates if the API is unreachable
const FALLBACK_RATES: Record<string, number> = {
  USD: 1, INR: 84, AED: 3.67, EUR: 0.92, GBP: 0.79,
  SGD: 1.34, AUD: 1.53, CAD: 1.36, JPY: 155, SAR: 3.75,
  QAR: 3.64, KWD: 0.31, BHD: 0.38, OMR: 0.38, MYR: 4.71,
  THB: 35.1, ZAR: 18.6, NPR: 134, BDT: 110, LKR: 320,
};

let _ratesPromise: Promise<Record<string, number>> | null = null;

export async function fetchLiveRates(): Promise<Record<string, number>> {
  // Return cached promise if already in-flight
  if (_ratesPromise) return _ratesPromise;

  // Check sessionStorage cache
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (raw) {
      const cached: RatesCache = JSON.parse(raw);
      if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return cached.rates;
      }
    }
  } catch { /* ignore */ }

  _ratesPromise = (async () => {
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const rates: Record<string, number> = data.rates ?? {};
      // Persist to session cache
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ rates, fetchedAt: Date.now() }));
      return rates;
    } catch {
      console.warn('[currencyRates] Live fetch failed — using fallback rates');
      return FALLBACK_RATES;
    } finally {
      _ratesPromise = null;
    }
  })();

  return _ratesPromise;
}

/**
 * Convert `amount` in `fromCurrency` to INR using live rates.
 * `rates` is the Record returned by fetchLiveRates() (all vs USD).
 */
export function convertToINR(amount: number, fromCurrency: string, rates: Record<string, number>): number {
  if (!amount || amount === 0) return 0;
  const cur = (fromCurrency ?? 'INR').toUpperCase();
  if (cur === 'INR') return amount;
  const inrPerUsd = rates['INR'] ?? FALLBACK_RATES['INR'] ?? 84;
  const curPerUsd = rates[cur] ?? FALLBACK_RATES[cur] ?? 84;
  // amount / curPerUsd = USD; USD * inrPerUsd = INR
  return Math.round((amount / curPerUsd) * inrPerUsd);
}

// ─── Date-of-travel rates ─────────────────────────────────────────────────────
// A foreign-currency amount must be converted at the rate on the DATE the expense was incurred
// (travel / DA day / bill date), not at today's rate. Historical daily rates (mid-market, per 1 USD)
// come from the fawazahmed0 currency-api (daily snapshots on jsdelivr / pages.dev). A past day's rate
// never changes, so it is cached forever in localStorage and in memory. Future / invalid dates and
// network failures fall back to the latest live rates.

const DATED_PREFIX = 'fx_hist_v1_';
const _dated = new Map<string, Record<string, number>>();   // date -> { CUR: perUSD }
const _datedInflight = new Map<string, Promise<void>>();
const _listeners = new Set<() => void>();

function isoDay(d?: string | null): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(d ?? '').trim());
  return m ? m[1] : '';
}

function todayLocalISO(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function readDatedLocal(date: string): Record<string, number> | undefined {
  try {
    const raw = localStorage.getItem(DATED_PREFIX + date);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return undefined;
}

/** Synchronous lookup of already-loaded rates for a date (undefined until fetched). */
export function getCachedRatesForDate(dateISO?: string | null): Record<string, number> | undefined {
  const d = isoDay(dateISO);
  if (!d) return undefined;
  let r = _dated.get(d);
  if (!r) { r = readDatedLocal(d); if (r) _dated.set(d, r); }
  return r;
}

async function fetchDatedFromNetwork(date: string): Promise<Record<string, number>> {
  const urls = [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/usd.json`,
    `https://${date}.currency-api.pages.dev/v1/currencies/usd.json`,
  ];
  let lastErr: unknown;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(data?.usd ?? {})) {
        if (k.length === 3 && typeof v === 'number' && v > 0) out[k.toUpperCase()] = v;
      }
      if (!out.INR) throw new Error('no INR in response');
      return out;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

/** Load (once) the rates for each given date. Future dates are skipped (live rate is used). */
export function ensureRatesForDates(dates: Array<string | null | undefined>): Promise<void> {
  const today = todayLocalISO();
  const unique = [...new Set(dates.map(isoDay).filter(Boolean))].filter(d => d <= today && !getCachedRatesForDate(d));
  return Promise.all(unique.map(d => {
    let p = _datedInflight.get(d);
    if (!p) {
      p = fetchDatedFromNetwork(d)
        .then(rates => {
          _dated.set(d, rates);
          try { localStorage.setItem(DATED_PREFIX + d, JSON.stringify(rates)); } catch { /* quota */ }
          _listeners.forEach(fn => fn());
        })
        .catch(() => { console.warn(`[currencyRates] historical rates for ${d} unavailable — using live rates`); })
        .finally(() => { _datedInflight.delete(d); });
      _datedInflight.set(d, p);
    }
    return p;
  })).then(() => undefined);
}

/** INR per 1 unit of `currency` on `date`; falls back to `fallbackRates` (live) when the date's rates aren't available. */
export function inrPerUnitOnDate(currency: string, date: string | null | undefined, fallbackRates: Record<string, number>): number {
  const cur = (currency ?? 'INR').toUpperCase();
  if (cur === 'INR') return 1;
  const dated = getCachedRatesForDate(date);
  const rates = dated && dated[cur] && dated.INR ? dated : fallbackRates;
  const inrPerUsd = rates['INR'] ?? FALLBACK_RATES['INR'] ?? 84;
  const curPerUsd = rates[cur] ?? FALLBACK_RATES[cur] ?? 84;
  return inrPerUsd / curPerUsd;
}

/** Convert `amount` to INR at the rate in effect on `date` (date of travel / expense). */
export function convertToINROnDate(amount: number, currency: string, date: string | null | undefined, fallbackRates: Record<string, number>): number {
  if (!amount) return 0;
  const cur = (currency ?? 'INR').toUpperCase();
  if (cur === 'INR') return amount;
  return Math.round(amount * inrPerUnitOnDate(cur, date, fallbackRates));
}

/** React hook — loads historical rates for `dates` and re-renders when they arrive. Returns a version counter for memo deps. */
export function useDatedRates(dates: Array<string | null | undefined>): number {
  const [version, setVersion] = useState(0);
  const key = [...new Set(dates.map(isoDay).filter(Boolean))].sort().join(',');
  useEffect(() => {
    const bump = () => setVersion(v => v + 1);
    _listeners.add(bump);
    ensureRatesForDates(key ? key.split(',') : []).then(bump);
    return () => { _listeners.delete(bump); };
  }, [key]);
  return version;
}

/** React hook — fetches once and keeps rates in state */
import { useState, useEffect } from 'react';

export function useLiveRates() {
  const [rates, setRates] = useState<Record<string, number>>(FALLBACK_RATES);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchLiveRates().then(r => { setRates(r); setLoading(false); });
  }, []);

  return { rates, loading };
}
