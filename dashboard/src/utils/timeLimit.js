// Chạy run(signal), quá ms thì hủy và ném lỗi có slow = true (kể cả khi run lờ tín hiệu hủy)
export function within(ms, run) {
  const stop = new AbortController();
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error('timeout'), { slow: true }));
      stop.abort();
    }, Math.max(0, ms));
  });
  return Promise.race([Promise.resolve().then(() => run(stop.signal)), late]).finally(() => clearTimeout(timer));
}
