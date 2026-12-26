// Japanese large-number units: 万, 億, 兆, 京 ... every 10^4.
const UNITS = ['', '万', '億', '兆', '京', '垓', '𥝱', '穣', '溝', '澗', '正', '載', '極'];

export function yen(n: number): string {
  if (!isFinite(n)) return '∞';
  if (n < 0) return '-' + yen(-n);
  if (n < 1000) return n < 10 ? n.toFixed(1).replace(/\.0$/, '') : Math.floor(n).toString();
  if (n < 10_000) return Math.floor(n).toLocaleString('ja-JP');
  const idx = Math.min(UNITS.length - 1, Math.floor(Math.log10(n) / 4));
  const v = n / 10 ** (idx * 4);
  const digits = v < 10 ? 2 : v < 100 ? 1 : 0;
  return v.toFixed(digits) + UNITS[idx];
}

export function duration(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}分${s % 60 ? `${s % 60}秒` : ''}`;
  const h = Math.floor(m / 60);
  return `${h}時間${m % 60 ? `${m % 60}分` : ''}`;
}
