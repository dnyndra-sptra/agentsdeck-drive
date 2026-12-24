const nf1 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

export function formatBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n < 1024) return `${nf0.format(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const str = v >= 100 ? nf0.format(v) : v >= 10 ? nf1.format(Math.round(v * 10) / 10) : nf1.format(v);
  return `${str} ${units[i]}`;
}

export function formatExactBytes(n: number): string {
  return `${nf0.format(n)} byte`;
}

export function formatCount(n: number): string {
  return nf0.format(n);
}

const dtShort = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dtLong = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dfDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatDate(ts: number, style: 'short' | 'long' = 'short'): string {
  if (!ts) return '—';
  return (style === 'long' ? dtLong : dtShort).format(new Date(ts));
}

export function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'baru saja';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} mnt lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} jam lalu`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} hari lalu`;
  return dfDate.format(new Date(ts));
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  return `${formatBytes(bytesPerSec)}/dtk`;
}

export function formatEta(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))} dtk`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} mnt ${Math.floor(seconds % 60)} dtk`;
  return `${Math.floor(seconds / 3600)} j ${Math.floor((seconds % 3600) / 60)} mnt`;
}

export function plural(n: number, word: string): string {
  return `${formatCount(n)} ${word}`;
}
