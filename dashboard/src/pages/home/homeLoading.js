// Khung chờ của Home (chủ chốt 25/12, bản s1): khi nào hiện, và nhịp các vạch xám biến thành dòng thật. Logic thuần.
import { dayKey, needsBars } from './checkInLanding.js';

// Mở app: nhịp đầy đủ. Đổi ngày / chi nhánh: cùng kiểu nhưng gọn, dòng cuối đọc được trong 350ms (chủ chốt 25/12).
// lead: dòng hiện sau vạch xám bao lâu; step: cách nhau; cap: dòng cuối bắt đầu muộn nhất; fade, bar: dòng hiện / vạch mờ trong bao lâu
export const FULL = { lead: 60, step: 45, cap: 400, fade: 320, bar: 250 };
export const QUICK = { lead: 40, step: 20, cap: 160, fade: 220, bar: 180 };

// Lúc từng dòng bắt đầu hiện, từ trên xuống
export function rowDelays(count, pace = FULL) {
  const step = Math.min(pace.step, count > 1 ? pace.cap / (count - 1) : 0);
  return Array.from({ length: count }, (_, i) => Math.round(i * step));
}

// Vạch xám mờ cùng nhịp với dòng gần nó nhất. rows: [{ top, delay }]
export const barDelay = (top, rows) => rows.reduce(
  (best, r) => (!best || Math.abs(r.top - top) < Math.abs(best.top - top) ? r : best), null)?.delay ?? 0;

// Bấm một dòng: chỉ nhận khi dòng đã bắt đầu hiện, và tay đặt xuống sau lúc đó (không phải từ dòng cũ ở cùng chỗ).
// pressAt null = bàn phím hoặc trình đọc màn hình
export const tapAllowed = ({ pressAt, now, swappedAt, showAt }) => now >= showAt && (pressAt === null || pressAt >= Math.max(swappedAt, showAt));

// Home đang chờ dữ liệu: chưa biết chi nhánh nào, hoặc ngày + chi nhánh đang xem chưa tải xong
export const homeWaiting = ({ branchesReady, loadedKey, date, branch }) => !branchesReady || needsBars(loadedKey, dayKey(date, branch));

// Trong lúc chờ đăng nhập: hiện sẵn khung Home thay cho "Đang tải..."; người chưa đăng nhập không được thấy Home thoáng qua
export const bootAsHome = ({ phone, path, signedInBefore }) => phone && path === '/' && signedInBefore;

// Vạch xám chỉ hiện sau 150ms chờ. Khung mở app (BootHome) đã chờ rồi thì Home không bắt chờ lại từ đầu
const HIDE_MS = 150;
const PULSE_MS = 1400;
let bootAt = null;
export const markBoot = (now = performance.now()) => { bootAt ??= now; };
export const endBoot = () => { bootAt = null; };
export const barsDelay = (now = performance.now()) => Math.round(bootAt === null ? HIDE_MS : HIDE_MS - (now - bootAt));
export const pulseDelay = (now = performance.now()) => -Math.round(now % PULSE_MS);

// Chỉ nhớ có / không: lần trước máy này đã đăng nhập
const FLAG = 'yoi_signed_in';
export function rememberSignedIn(yes) {
  try { if (yes) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* không lưu được thì thôi */ }
}
export function wasSignedIn() {
  try { return localStorage.getItem(FLAG) === '1'; } catch { return false; }
}
