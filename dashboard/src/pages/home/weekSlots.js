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

// Căn dải theo lề 24 như Figma (Week strip 58706:782): các ô rộng 1/7 màn, còn bề ngang thật của ngày thì khác nhau
// ("17" hẹp hơn "20"). spread: mỗi ngày trong 7 ngày đang thấy lệch khỏi giữa ô của nó bao nhiêu để ngày đầu và ngày cuối
// chạm lề, khoảng giữa các ngày đều nhau. hugs = bề ngang từng ngày, kể cả đệm.
export const PAD = 12; // đệm hai bên của .ph-week
export function spread(hugs, width) {
  const slot = (width - 2 * PAD) / SCREEN;
  const gap = (width - 2 * PAD - hugs.reduce((a, b) => a + b, 0)) / (SCREEN - 1);
  let x = PAD;
  return hugs.map((h, i) => {
    const mid = x + h / 2;
    x += h + gap;
    return mid - (PAD + (i + 0.5) * slot);
  });
}

// Đang kéo dở giữa hai ô: pha dần từ chỗ dừng này sang chỗ dừng kế, nên không ô nào giật, và dừng ở ô nào cũng đúng lề.
// at = ô đang ở mép trái (số lẻ khi đang kéo). Trả về Map: ô → số px, kèm một ô ngoài mỗi mép.
export function shiftsAt(at, hugOf, width) {
  const k = Math.floor(at), part = at - k;
  const hugs = Array.from({ length: SCREEN + 1 }, (_, i) => hugOf(k + i));
  const here = spread(hugs.slice(0, SCREEN), width), next = spread(hugs.slice(1), width);
  const out = new Map();
  for (let i = -1; i <= SCREEN + 1; i++) {
    const a = here[Math.min(Math.max(i, 0), SCREEN - 1)], b = next[Math.min(Math.max(i - 1, 0), SCREEN - 1)];
    out.set(k + i, a + (b - a) * part);
  }
  return out;
}

export const addWeeks = (date, n) => addDays(date, 7 * n);
export const weeksBetween = (a, b) => (toUTC(weekStart(b)) - toUTC(weekStart(a))) / 864e5 / 7;

const DAY_NAMES = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
export const fullDate = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return `${DAY_NAMES[toUTC(date).getUTCDay()]}, ${d} tháng ${m} năm ${y}`;
};

// Ngày khác hôm nay → chấm ngày màu vàng (không có toast, chủ chốt 1/12)
export const isOtherDay = (date, today) => date !== today;
