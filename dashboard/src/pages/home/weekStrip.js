// Dải ngày trên Home (H1): 7 ngày một màn, tuần từ CN tới T7; cuộn tự do theo quán tính của máy (chủ chốt 25/12).
// Ngày dạng 'YYYY-MM-DD'; tính theo UTC để không lệch múi giờ.
const LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const toUTC = (d) => new Date(`${d}T00:00:00Z`);
const addDays = (d, n) => { const x = toUTC(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function weekDays(date) {
  const sunday = weekStart(date);
  return LABELS.map((label, i) => {
    const d = addDays(sunday, i);
    return { date: d, day: toUTC(d).getUTCDate(), label };
  });
}

export const weekStart = (date) => addDays(date, -toUTC(date).getUTCDay());

// Các ô của một tuần trên dải: 7 ngày, thêm một ô mốc tháng ngay trước ngày 1 ("Thg 2"; tháng 1 thì ghi năm)
export const weekSlots = (date) => weekDays(date).flatMap(d => {
  if (d.day !== 1) return [d];
  const [y, m] = d.date.split('-').map(Number);
  return [{ mark: m === 1 ? String(y) : `Thg ${m}` }, d];
});

// Vị trí ô của một ngày so với `base` = số ngày + số mốc tháng ở giữa. Tính thẳng ra, không cần dựng các ô ở giữa
const monthNo = (d) => toUTC(d).getUTCFullYear() * 12 + toUTC(d).getUTCMonth();
export const slotOf = (base, date) => (toUTC(date) - toUTC(base)) / 864e5 + monthNo(date) - monthNo(base);

// Ô nằm ở mép trái khi dải về một ngày: CN của tuần đó, hoặc xa hơn vừa đủ để ngày ấy là ô thứ 7 đang thấy
export const SCREEN = 7;
export const restSlot = (base, date) => Math.max(slotOf(base, weekStart(date)), slotOf(base, date) - (SCREEN - 1));

export const addWeeks = (date, n) => addDays(date, 7 * n);
export const weeksBetween = (a, b) => (toUTC(weekStart(b)) - toUTC(weekStart(a))) / 864e5 / 7;

const DAY_NAMES = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
export const fullDate = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return `${DAY_NAMES[toUTC(date).getUTCDay()]}, ${d} tháng ${m} năm ${y}`;
};

// Ngày khác hôm nay → chấm ngày màu vàng (không có toast, chủ chốt 1/12)
export const isOtherDay = (date, today) => date !== today;
