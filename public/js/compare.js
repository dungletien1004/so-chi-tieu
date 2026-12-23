// So sánh giữa hai tháng và chia mức đậm nhạt cho lịch. Module thuần.

const upTo = (sum, day) => sum.by_day.reduce((a, d) => (Number(d.date.slice(8)) <= day
  ? { income: a.income + d.income, expense: a.expense + d.expense } : a), { income: 0, expense: 0 });

/**
 * So hai kỳ luôn cùng số ngày. Tháng đang chạy: ngày 1..D với ngày 1..D của tháng trước (hoặc hết tháng trước nếu nó ngắn hơn).
 * Tháng đã qua: cả tháng với cả tháng. Tháng chưa tới: null.
 * @param cur, prev kết quả api.summary của tháng đang xem và tháng liền trước.
 */
export function samePeriod(cur, prev, today) {
  const month = today.slice(0, 7);
  if (cur.month > month) return null;
  const running = cur.month === month;
  const day = running ? Number(today.slice(8)) : 31;
  return { running, now: upTo(cur, day), before: upTo(prev, day) };
}

/** null khi kỳ trước bằng 0 (không có gì để so); `dir`: 'less' | 'more' | 'near' (chênh dưới 5%). */
export function versus(now, before) {
  if (!before) return null;
  const amount = Math.abs(now - before);
  return { dir: amount < before * 0.05 ? 'near' : now < before ? 'less' : 'more', amount };
}

/**
 * Mức đậm 0..4 của từng ngày theo phân vị các ngày có chi, nên một ngày trả tiền nhà không làm phẳng các ngày khác.
 * Dưới 4 ngày có chi thì chưa đủ để so, mọi ngày cùng mức 2.
 */
export function dayLevels(amounts) {
  const spent = amounts.filter((x) => x > 0).sort((a, b) => a - b);
  if (spent.length < 4) return amounts.map((x) => (x > 0 ? 2 : 0));
  const [p25, p50, p80] = [0.25, 0.5, 0.8].map((q) => spent[Math.floor((spent.length - 1) * q)]);
  return amounts.map((x) => (x <= 0 ? 0 : x <= p25 ? 1 : x <= p50 ? 2 : x <= p80 ? 3 : 4));
}

/** Bỏ các tháng trống trước tháng đầu tiên có dữ liệu. */
export function sinceFirst(rows) {
  const i = rows.findIndex((r) => r.income || r.expense);
  return i < 0 ? [] : rows.slice(i);
}
