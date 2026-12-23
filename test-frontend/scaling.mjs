// So chi phí ở hai cỡ đầu vào thay vì đặt ngưỡng giây: máy chậm hay đang bận thì cả hai cùng chậm, còn thuật toán bậc hai thì tỉ lệ vọt lên.
import assert from 'node:assert/strict';

const FLOOR = 25; // dưới ngần này ms thì sai số đo lớn hơn chính việc cần đo
/** Thời gian CPU của tiến trình này, không tính lúc phải nhường máy cho tiến trình khác. */
async function cost(fn) {
  const from = process.cpuUsage();
  await fn();
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
}
/**
 * Đòi `big` tốn không quá `limit` lần `small`. Lấy lần đo tốt nhất của mỗi bên và đo lại khi chưa đạt, vì nhiễu chỉ làm số đo tăng lên.
 * Đầu vào gấp 4 lần: tuyến tính cho khoảng 4, bậc hai khoảng 16, nên `limit` 9 là vừa.
 */
export async function assertScales(name, small, big, { limit = 9, rounds = 5 } = {}) {
  let [a, b] = [Infinity, Infinity];
  for (let i = 0; i < rounds; i++) {
    a = Math.min(a, await cost(small));
    b = Math.min(b, await cost(big));
    if (b <= Math.max(a, FLOOR) * limit) return;
  }
  assert.fail(`${name}: đầu vào lớn tốn ${(b / a).toFixed(1)} lần đầu vào nhỏ (${a.toFixed(0)} → ${b.toFixed(0)} ms CPU), cho phép ${limit}`);
}
