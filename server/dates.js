const pad = (n, len = 2) => String(n).padStart(len, '0');

export const formatDate = (d) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Hôm nay / tháng này theo giờ máy, không phải UTC. */
export const today = () => formatDate(new Date());
export const currentMonth = () => today().slice(0, 7);

export const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export const addMonths = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
};

export const monthDays = (month) =>
  Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${pad(i + 1)}`);

/** Ngày lớn nhất ứng dụng chấp nhận (khớp isDate). */
export const MAX_DATE = '2100-12-31';

const utc = (date) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8)));

export const addDays = (date, delta) => new Date(utc(date) + delta * 86_400_000).toISOString().slice(0, 10);

/** Số ngày từ `from` đến `to`. */
export const daysBetween = (from, to) => (utc(to) - utc(from)) / 86_400_000;

const yearOk = (s) => { const y = Number(s.slice(0, 4)); return y >= 1900 && y <= 2100; };

export const isMonth = (s) =>
  typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && yearOk(s);

export const isDate = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isMonth(s.slice(0, 7))
  && Number(s.slice(8)) >= 1 && Number(s.slice(8)) <= daysInMonth(s.slice(0, 7));
