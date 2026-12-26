// Lịch chọn ngày S6 (Figma "S6 · Select: Date"): lối tắt, các tháng, trạng thái từng ô ngày.
// Mọi ngày là chuỗi 'YYYY-MM-DD' theo giờ máy; "today" là hôm nay của spa (getLogicalDate).

const pad = n => String(n).padStart(2, '0');
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
const monthIndex = s => { const [y, m] = s.split('-').map(Number); return y * 12 + (m - 1); };

// Hôm nay, Ngày mai, Thứ 7 này, Chủ nhật này. Hôm nay là Thứ 7 / Chủ nhật → ẩn cả hai lối tắt cuối tuần (chủ chốt 1/12).
// Thứ Sáu → ẩn "Thứ 7 này" vì trùng ngày với "Ngày mai" (chủ chốt 25/12).
export function quickPicks(today) {
  const dow = parse(today).getDay(); // 0 = Chủ nhật
  const out = [
    { key: 'today', label: 'Hôm nay', date: today },
    { key: 'tomorrow', label: 'Ngày mai', date: addDays(today, 1) }
  ];
  if (dow === 0 || dow === 6) return out;
  if (dow !== 5) out.push({ key: 'sat', label: 'Thứ 7 này', date: addDays(today, 6 - dow) });
  out.push({ key: 'sun', label: 'Chủ nhật này', date: addDays(today, 7 - dow) });
  return out;
}

// Lịch sắp tới: từ tháng này tới 6 tháng sau. Lịch đã xong / đã hủy (allowPast): thêm 6 tháng trước.
// Luôn có tháng của ngày đang chọn.
export function monthsToShow({ today, selected, allowPast }) {
  const now = monthIndex(today);
  const sel = selected ? monthIndex(selected) : now;
  const from = Math.min(allowPast ? now - 6 : now, sel);
  const to = Math.max(now + 6, sel);
  const out = [];
  for (let i = from; i <= to; i++) out.push({ y: Math.floor(i / 12), m: (i % 12) + 1 });
  return out;
}

// Các tuần của tháng (m: 1–12), tuần bắt đầu thứ Hai; ô ngoài tháng là null.
export function monthWeeks(y, m) {
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${y}-${pad(m)}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Lịch sắp tới: ngày đã qua xám và không bấm được. Lịch đã xong / đã hủy: ngày nào cũng như nhau.
export function dayState(date, { today, selected, allowPast }) {
  const past = !allowPast && date < today;
  return { past, today: date === today, selected: date === selected, disabled: past };
}

export const monthTitle = (y, m) => `Tháng ${m} năm ${y}`;
