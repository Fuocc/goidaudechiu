// Vài số điện thoại gõ kèm tên ("1712 - c Dương Liên") → khách đã lưu có số đó (chủ 27/12).
// Dùng chung cho dòng "Lịch mới" và ô tên trong Chỉnh lịch. Logic thuần, không đụng trang. Luật: docs/booking-rules.md
import { WALK_IN_CUSTOMER_NAME } from '../../config/business.js';
import { normalize } from './serviceList.js';
import { phoneQuery, samePhone, savedPhone } from './customerForm.js';

const plainName = s => normalize(s).trim().replace(/\s+/g, ' ');
// Hồ sơ chung "Khách lạ", viết hoa hay thừa khoảng trắng cũng là nó: không phải số của ai
export const isWalkIn = name => plainName(name) === plainName(WALK_IN_CUSTOMER_NAME);

// ---- Đọc số trong chữ đã gõ ----
const bare = s => String(s ?? '').replace(/[\s().-]/g, '');
const full = s => { const d = bare(s); return d.replace(/\D/g, '').length >= 9 ? savedPhone('84', d) : null; };
// Chữ đứng ngay trước / sau làm cho số không phải là số điện thoại. So đúng dấu: "Dương 386", "Phong 386" là tên, "đường 386", "phòng 386" thì không
const low = s => String(s ?? '').normalize('NFC').toLocaleLowerCase('vi').replace(/[:.]$/, '');
const OTHER = new Set(['lúc', 'giờ', 'ngày', 'tháng', 'phòng', 'buồng', 'giường', 'ghế', 'tầng', 'nhà', 'ngõ', 'hẻm', 'kiệt', 'đường', 'lô', 'căn', 'thẻ', 'bill', 'voucher']);
const UNIT = new Set(['k', 'đ', 'vnd', 'đồng', 'nghìn', 'ngàn', 'phút', 'p', 'giờ', 'h', 'tuổi', 'ng', 'người', 'nguoi', 'khách', 'khach', 'kl', 'ngày', 'tháng', 'lần']);
const PHONE_WORD = new Set(['sđt', 'sdt', 'đt', 'dt', 'số', 'đuôi', 'tel']); // "sđt 1712", "đuôi 386"
export const isPhoneWord = s => PHONE_WORD.has(low(s));

/**
 * Cụm số điện thoại đầu tiên. words: [{ text, sep }]; ok(i) = chữ này còn được đọc. → { digits, from, to } (chữ thứ mấy) hoặc null.
 * Từ 3 chữ số. "0900 171 245" gõ cách ra là một số, "171 245" cũng vậy; "12", "9.30", "17/12" thì không.
 */
export function digitRun(words, ok = () => true) {
  const at = i => (words[i] && !words[i].sep && ok(i) ? words[i].text : '');
  for (let i = 0; i < words.length; i++) {
    let text = '', digits = null, to = i - 1;
    for (let k = i; /^\d[\d.-]*$/.test(at(k)) || (k === i && /^\+\d[\d.-]*$/.test(at(k))); k++) { text += at(k); if (full(text)) { digits = bare(text); to = k; } }
    if (!digits) { digits = ''; while (/^\d{3,}$/.test(at(to + 1))) digits += at(++to); }
    if (!digits) continue;
    if (!OTHER.has(low(at(i - 1))) && !UNIT.has(low(at(to + 1)))) return { digits, from: i, to };
    i = to;
  }
  return null;
}

/** Ô tên trong Chỉnh lịch: "1712 c Dương Liên" → { digits, name, start, end }. Không có số thì null */
export function phoneInName(text) {
  const words = [...String(text ?? '').matchAll(/[^\s,;–—]+|[,;–—]/g)].flatMap((m) => {
    const cut = /^(\d{3,})-(?=\p{L})|(?<=\p{L})-(\d{3,})$/u.exec(m[0]); // "1712-c", "Lan-1712"
    const parts = cut ? (cut[1] ? [[cut[1], 0], [m[0].slice(cut[0].length), cut[0].length]] : [[m[0].slice(0, cut.index), 0], [cut[2], cut.index + 1]]) : [[m[0], 0]];
    return parts.map(([word, k]) => {
      const lead = /^[("'“]*/.exec(word)[0].length, core = word.slice(lead).replace(/[)"”.!?…:]+$/, '');
      return { text: core, start: m.index + k + lead, end: m.index + k + lead + core.length, sep: !/[\p{L}\d]/u.test(core) };
    });
  });
  const run = digitRun(words);
  return run && { digits: run.digits, name: nameWords(words.map(x => x.text), i => !words[i].sep && (i < run.from || i > run.to)), start: words[run.from].start, end: words[run.to].end };
}
/** "+ Khách mới" sau khi gõ tên kèm số → { name, phone } để điền sẵn form "Thêm khách hàng mới" */
export const newGuest = typed => ({ name: isWalkIn(typed.name) || typed.name === 'Khách' ? '' : typed.name, phone: typed.digits });
// Gõ đủ cả số mà không ai có: cũng đưa ra "+ Khách mới", để số vào hồ sơ khách chứ không nằm trong tên (pm 29/12)
export const offersNew = (c, digits) => c.kind === 'none' && !!full(digits);
/** Số mới gõ thêm so với tên đang lưu. Số đã có sẵn trong tên thì bỏ qua, xem tiếp số đứng sau nó */
export function newPhone(text, saved) {
  const x = phoneInName(text), known = phoneInName(saved)?.digits;
  return x && x.digits === known ? phoneInName(text.slice(0, x.start) + ' '.repeat(x.end - x.start) + text.slice(x.end)) : x;
}
// Tên để so với hồ sơ: bỏ chữ "sđt" và các số còn lại
export const nameWords = (texts, keep) => texts.filter((x, i) => x && keep(i) && !isPhoneWord(x) && !/^[\d.-]+$/.test(x)).join(' ');

// ---- Số đã gõ nằm ở đâu trong số của khách ----
// So với số đúng như app đang hiện, chỉ bỏ dấu cách và dấu chấm: "0900" không khớp "+84 900…" vì người dùng không thấy như vậy.
// Gõ đủ cả số thì so cả số (0… và +84… là một). Trùng ở đuôi trước, rồi tới chỗ đầu tiên. → [đầu, cuối] trong shown hoặc null
export function digitsIn(shown, digits) {
  const text = String(shown ?? ''), spots = [...text].flatMap((c, i) => (/[\s().-]/.test(c) ? [] : [i])), line = spots.map(i => text[i]).join('');
  const whole = full(digits);
  const own = whole ? (samePhone(text, whole) ? line.slice(-9) : null) : bare(digits);
  if (!own || !line) return null;
  const at = line.endsWith(own) ? line.length - own.length : line.indexOf(own);
  return at < 0 ? null : [spots[at], spots[at + own.length - 1] + 1];
}
// Số của khách, tách ba phần để tô chỗ trùng
export const phoneParts = (shown, digits) => { const x = digitsIn(shown, digits), s = String(shown ?? ''); return x ? [s.slice(0, x[0]), s.slice(...x), s.slice(x[1])] : [s, '', '']; };

// ---- Tên đã gõ có phải tên trong hồ sơ ----
const SHE = new Set(['chi', 'c', 'co', 'ba', 'di', 'ms', 'mrs']), HE = new Set(['anh', 'a', 'chu', 'ong', 'cau', 'mr']);
const TITLES = new Set([...SHE, ...HE, 'em', 'e', 'bac', 'be']);
const split = (name) => {
  const words = plainName(String(name ?? '').replace(/\([^)]*(\)|$)/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ')).split(' ').filter(Boolean);
  const title = TITLES.has(words[0]) ? words[0] : ''; // "Chi 1712": chỉ có cách gọi, chưa phải tên
  return { title, own: title ? words.slice(1) : words };
};
/** 2 = đúng tên; 1 = một bên là phần cuối của bên kia ("Liên" và "Dương Liên"), hoặc chưa gõ tên; 0 = khác. Không kể dấu, hoa thường, C / Chị */
export function nameFit(typed, saved) {
  const a = split(typed), b = split(saved);
  if ((SHE.has(a.title) && HE.has(b.title)) || (HE.has(a.title) && SHE.has(b.title))) return 0;
  if (!a.own.length) return a.title && b.own.length === 0 && a.title === b.title ? 2 : 1;
  if (!b.own.length) return 0;
  const x = a.own.join(' '), y = b.own.join(' ');
  return x === y ? 2 : ` ${x}`.endsWith(` ${y}`) || ` ${y}`.endsWith(` ${x}`) ? 1 : 0;
}

// ---- Chọn ----
export const SHOW = 5; // danh sách hỏi lại dài nhất
// Dòng khách khi chưa rõ là ai
export const manyText = (ask, digits) => (ask.why === 'crowd' ? `Nhiều khách có số ${digits}` : `${ask.count}${ask.more ? '+' : ''} khách có số ${digits}`);
/**
 * typed { digits, name }; found { rows, more } từ lookUp. more = máy chủ còn khách khác chưa trả về.
 * → { kind: 'pick', customer } đúng một khách, tên khớp hoặc chưa gõ tên
 *   { kind: 'ask', why: 'many' | 'other', rows, count, more } nhiều khách, hoặc số khớp mà tên khác hẳn: không tự chọn
 *   { kind: 'ask', why: 'crowd', rows: [] } rất nhiều khách có số đó mà không ai mang tên đã gõ: nói để gõ thêm số
 *   { kind: 'none' } không ai có số đó
 */
export function choose({ digits, name }, { rows = [], more = false } = {}) {
  const hits = rows.map(c => ({ c, spot: isWalkIn(c.name) ? null : digitsIn(c.phone, digits), fit: nameFit(name, c.name) })).filter(x => x.spot);
  const crowd = { kind: 'ask', why: 'crowd', rows: [], count: hits.length, more: true };
  if (!hits.length) return more ? { ...crowd, count: 0 } : { kind: 'none' };
  const last = x => (x.spot[1] === String(x.c.phone).trimEnd().length ? 0 : 1);
  hits.sort((a, b) => last(a) - last(b) || b.fit - a.fit || String(a.c.name).localeCompare(String(b.c.name), 'vi'));
  const fits = hits.filter(x => x.fit), same = hits.filter(x => x.fit === 2);
  const ask = (list, why) => ({ kind: 'ask', why, rows: list.slice(0, SHOW).map(x => x.c), count: list.length, more: more || list.length > SHOW });
  if (!more && fits.length === 1) return { kind: 'pick', customer: fits[0].c };
  if (!more && same.length === 1) return { kind: 'pick', customer: same[0].c };
  if (fits.length) return ask(fits, 'many');
  if (more || hits.length > SHOW) return { ...crowd, more }; // không bắt đọc cả danh sách
  return ask(hits, hits.length > 1 ? 'many' : 'other');
}

/** Tìm trên máy chủ. search(chữ) → { rows, more, byName }. Vài số thì có thể quá nhiều khách, khi đó tìm thêm theo tên (byName) */
export async function lookUp({ digits, name }, search) {
  const whole = full(digits);
  const byPhone = await search(whole ? phoneQuery(whole) : digits.replace(/\D/g, ''));
  const own = String(name ?? '').trim().split(/\s+/), first = TITLES.has(normalize(own[0] || '')) ? own.slice(1).join(' ') : own.join(' ');
  if (!byPhone.more || !first) return { ...byPhone, byName: byPhone.more };
  const byName = await search(first);
  return { rows: [...new Map([...byPhone.rows, ...byName.rows].map(c => [c.id, c])).values()], more: byName.more, byName: true }; // đủ mọi người mang tên đó là đủ để chọn
}

// ---- Ô tìm của "Chọn khách hàng" ----
// Chỉ để liệt kê, người dùng tự bấm: ở đầu số thì 0, +84 và 84 là một (chủ 2/1). Tự chọn khách vẫn theo digitsIn
const nums = s => String(s ?? '').replace(/\D/g, '');
const home = d => d.replace(/^(?:00)?84(?=\d{9})0?/, '0');
export function hasDigits(phone, typed) {
  const own = nums(phone), d = nums(typed), rest = /^(?:00)?840?([1-9]\d{2,})$/.exec(d)?.[1];
  return !!d && (own.includes(d) || home(own).includes(d) || (!!rest && home(own).startsWith(`0${rest}`)));
}
/**
 * Khách cho chữ đang tìm. page(chữ) → { rows, more }; forms = các cách viết của chữ đó ("Chị Yến", "C Yến").
 * Có cả tên lẫn số ("Yến 3456") → thêm những khách có số đó, tên khớp đứng trước. Tên đầy đủ có sẵn số ("Huỳnh 0361") thì đứng đầu.
 */
export async function findGuests(text, page, forms = [text]) {
  const typed = phoneInName(text);
  const [plain, near] = await Promise.all([Promise.all(forms.map(page)), typed?.name ? lookUp(typed, page) : null]);
  const fit = c => (nameFit(typed.name, c.name) || (plainName(c.name).includes(split(typed.name).own.join(' ')) ? 0.5 : 0));
  const same = (near?.rows || []).filter(c => hasDigits(c.phone, typed.digits)).map(c => [fit(c), c]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  return [...new Map([...plain.flatMap(r => r.rows), ...same].map(c => [c.id, c])).values()];
}
