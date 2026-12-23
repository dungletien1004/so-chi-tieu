// Tiến độ và huỷ giữa chừng. Các vòng lặp dài gọi `tick(phần đã xong)` sau mỗi nhóm; kết quả khác undefined thì phải chờ.
const NAP = 40; // chạy liền quá ngần này ms thì nhường một nhịp, để nút Huỷ và giao diện kịp chạy
const pause = () => new Promise((ok) => setTimeout(ok));
const idle = () => undefined;

/**
 * @param onProgress (tỉ lệ 0..1, 'unzip' | 'cells' | 'rows') chỉ tăng, mỗi lần ít nhất 1%
 * @param signal     AbortSignal; bị huỷ thì tick ném `signal.reason`
 */
export function createMeter({ onProgress, signal } = {}) {
  if (!onProgress && !signal) return { span: () => idle };
  let shown = 0;
  let rested = performance.now();
  return {
    /** Hàm tick cho đoạn [from, to] của toàn bộ công việc. */
    span: (from, to, stage) => (part) => {
      signal?.throwIfAborted();
      const value = from + (to - from) * Math.min(1, part);
      if (value - shown >= 0.01) {
        shown = value;
        onProgress?.(value, stage);
        signal?.throwIfAborted();
      }
      if (performance.now() - rested < NAP) return undefined;
      return pause().then(() => { rested = performance.now(); signal?.throwIfAborted(); });
    },
  };
}
