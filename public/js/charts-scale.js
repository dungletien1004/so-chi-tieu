/** Các mốc trục tròn số, bắt đầu từ 0. */
export function ticks(max, want) {
  if (max <= 0) return [0];
  const raw = max / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) * mag);
  const out = [];
  for (let i = 0; i <= Math.ceil(max / step - 1e-9); i++) out.push(i * step);
  return out;
}
