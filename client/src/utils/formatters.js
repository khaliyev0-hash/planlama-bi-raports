export function formatNumber(val, decimals = 0) {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('az-AZ', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(num);
}

export function formatCurrency(val, decimals = 0) {
  return `${formatNumber(val, decimals)} ₼`;
}

export function formatCompact(val) {
  const num = Number(val) || 0;
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return formatNumber(num, 0);
}

export function formatDateAZ(isoStr) {
  if (!isoStr) return '—';
  const parts = String(isoStr).slice(0, 10).split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function formatShortDate(isoStr) {
  if (!isoStr) return '—';
  const parts = String(isoStr).slice(0, 10).split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}.${parts[1]}`;
}

export function formatTimeAgo(isoTimestamp) {
  if (!isoTimestamp) return 'Yüklənməyib';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoTimestamp).getTime()) / 1000));
  if (diffSec < 10) return 'İndicə';
  if (diffSec < 60) return `${diffSec} san əvvəl`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dəq əvvəl`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} saat əvvəl`;
}

export function truncate(str, max = 26) {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}
