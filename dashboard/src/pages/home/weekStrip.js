// Dải tuần trên Home (H1): tuần từ CN tới T7; vuốt một lần = đúng một tuần.
// Ngày dạng 'YYYY-MM-DD'; tính theo UTC để không lệch múi giờ.
const LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const toUTC = (d) => new Date(`${d}T00:00:00Z`);
const addDays = (d, n) => { const x = toUTC(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function weekDays(date) {
  const sunday = addDays(date, -toUTC(date).getUTCDay());
  return LABELS.map((label, i) => {
    const d = addDays(sunday, i);
    return { date: d, day: toUTC(d).getUTCDate(), label };
  });
}

export const shiftWeek = (date, weeks) => addDays(date, 7 * weeks);

// Ngày khác hôm nay → chấm ngày màu vàng (không có toast, chủ chốt 1/12)
export const isOtherDay = (date, today) => date !== today;
