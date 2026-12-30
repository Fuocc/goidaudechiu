// Form "Thêm khách hàng mới" (Figma C1, #56): phần tính toán, không đụng trang.
import { normalizeName } from '../../utils/format.js';
import { WALK_IN_CUSTOMER_NAME } from '../../config/business.js';

// Mã quốc gia hay gặp, hiện trong khay chọn. Mã khác thì gõ kèm số ("+7 912…")
export const COUNTRY_CODES = [
  ['Việt Nam', '84'], ['Hàn Quốc', '82'], ['Nhật Bản', '81'], ['Trung Quốc', '86'], ['Đài Loan', '886'], ['Singapore', '65'],
  ['Thái Lan', '66'], ['Mỹ / Canada', '1'], ['Úc', '61'], ['Anh', '44'], ['Pháp', '33'], ['Đức', '49']
].map(([name, code]) => ({ name, code }));

// Mã quốc gia có thật (ITU): 1 và 7, các mã 2 số, còn lại 3 số
const CALLING_CODE = new RegExp('^(?:1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]'
  + '|2[1-69]\\d|3[578]\\d|42\\d|5[09]\\d|6[7-9]\\d|8[0578]\\d|9[67]\\d|99[2-8])');

const bare = text => String(text ?? '').replace(/[\s().-]/g, '');

// Chữ đang tìm ở S1 → điền sẵn vào form: toàn số thì là điện thoại; "Lan 0968111222" thì tách ra; còn lại là tên
export function splitSearch(text) {
  const t = String(text ?? '').trim();
  const phone = /^\+?\d{3,}$/.test(bare(t));
  if (phone) return { name: '', phone: t };
  const number = String.raw`\+?\d[\d\s().-]{6,}\d`; // từ 8 số trở lên
  const m = t.match(new RegExp(`^(.*[^\\d\\s+(]) +(${number})$`)) || t.match(new RegExp(`^(${number}) +([^\\d\\s+(].*)$`));
  if (!m) return { name: t, phone: '' };
  return /^[+\d]/.test(m[1]) ? { name: m[2], phone: m[1] } : { name: m[1], phone: m[2] };
}

// Form mở ra với gì: chữ đang tìm, hoặc { name, phone } đã tách sẵn ("+ Khách mới" trong Chỉnh lịch)
export const formStart = query => (query && typeof query === 'object' ? { name: query.name, phone: query.phone } : splitSearch(query));

// Chữ điền sẵn ở ô tìm của màn chọn khách: khách đang gắn thì tên hồ sơ (tên riêng của lịch tìm không ra ai, 30/12)
export const searchStart = ({ shownName, savedName }) => savedName || (shownName === 'Khách' ? '' : shownName);

// Tên mang từ màn chọn khách sang form. Ô tìm điền sẵn tên đang có: khách lạ đã có tên riêng (ownName) thì giữ tên đó,
// còn tên của một hồ sơ khác hoặc "Khách lạ" thì bỏ trống.
// Lịch có tên riêng mà vẫn gắn khách: ô tìm điền sẵn tên hồ sơ (savedName), để nguyên mà tạo khách mới thì dùng tên riêng của lịch.
export function carryName(query, { shownName, ownName, savedName }) {
  if (ownName && savedName && query === savedName) return ownName;
  const kept = query !== shownName || (ownName && ownName !== WALK_IN_CUSTOMER_NAME);
  return kept ? query : '';
}

// "+82 10…" hoặc "0082 10…" → { code, rest }. Số không kèm mã, hoặc mã không có thật → null
export function splitCode(text) {
  const t = bare(text);
  if (!/^(\+|00)/.test(t)) return null;
  const digits = t.replace(/^(\+|00)/, '');
  const code = digits.match(CALLING_CODE)?.[0];
  return code ? { code, rest: digits.slice(code.length) } : null;
}

// Gõ lặp mã nước mà quên dấu + ("82 10 1234 5678"): bỏ mã nếu phần còn lại vẫn đủ dài là một số.
// Các nước này có số trong nước dài, có thể tự bắt đầu bằng đúng mã nước (VD di động Ấn Độ 91234 56789)
const LONG_NUMBER = { 1: 10, 7: 10, 55: 10, 91: 10 };
const dropRepeatedCode = (cc, digits) => (
  digits.startsWith(cc) && digits.length - cc.length >= (LONG_NUMBER[cc] || 8) ? digits.slice(cc.length) : digits
);

// Số để lưu: di động Việt Nam "0968683368" (như lịch đặt trên web), nước khác "+821012345678". Sai → null
export function savedPhone(code, text) {
  const own = splitCode(text);
  const cc = own ? own.code : code;
  const digits = own ? own.rest : bare(text);
  if (!/^\d+$/.test(digits)) return null;
  if (cc === '84') {
    const m = digits.match(/^(?:84|0)?([35789]\d{8})$/);
    return m ? `0${m[1]}` : null;
  }
  const n = (own ? digits : dropRepeatedCode(cc, digits)).replace(/^0/, '');
  return n.length >= 6 && n.length <= 12 ? `+${cc}${n}` : null;
}

// Dò khách trùng số: đuôi số để tìm (khớp cả số lưu kiểu 0… lẫn +84…), rồi so lại cho đúng
export const phoneQuery = saved => saved.replace(/\D/g, '').slice(saved.startsWith('+') ? -8 : -9);
export const samePhone = (stored, saved) => !!stored && (savedPhone('84', stored) || bare(stored)) === saved;

// Lỗi đầu tiên của form → { field, text }, đủ và đúng → null
export function formError({ name, code, phone, email }) {
  if (!name.trim()) return { field: 'name', text: 'Nhập họ tên khách' };
  if (!phone.trim()) return { field: 'phone', text: 'Nhập số điện thoại' };
  if (!savedPhone(code, phone)) return { field: 'phone', text: 'Số điện thoại chưa đúng' };
  if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return { field: 'email', text: 'Email chưa đúng' };
  return null;
}

export const customerPayload = ({ name, code, phone, email, note }) => ({
  name: normalizeName(name), phone: savedPhone(code, phone), email: email.trim() || null, habits: note.trim() || null
});

// Đã gõ gì khác so với lúc mở form chưa
export const isTyped = (start, now) => Object.keys(start).some(k => start[k].trim() !== now[k].trim());
