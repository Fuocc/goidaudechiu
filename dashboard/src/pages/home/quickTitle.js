// Dòng tiêu đề của "Lịch mới" trên điện thoại (#55): gõ tắt giờ, số khách, ngày, mã dịch vụ, tên nhân viên.
// Chữ đứng yên trong ô, chữ hiểu được thì tô sáng tại chỗ (marks: vị trí trong dòng). Phần chữ còn lại là tên khách. Logic thuần, không đụng trình duyệt.
import { normalize } from '../bookings/serviceList.js';
import { digitRun, isPhoneWord, nameWords } from '../bookings/phoneMatch.js';

export const MAX_GUESTS = 10; // như máy chủ (backend/routes/bookings.js)
export const HONORIFIC = new Set(['anh', 'chi', 'em', 'co', 'chu', 'bac', 'ba', 'ong', 'be', 'di', 'cau', 'a', 'c', 'e', 'ms', 'mr', 'mrs']);
const DAY_NAMES = { hai: 1, ba: 2, tu: 3, nam: 4, sau: 5, bay: 6, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6 };
const PART_KINDS = new Set(['am', 'noon', 'pm']);
const PARTS = { sang: 'am', trua: 'noon', chieu: 'pm', toi: 'pm' };

const lower = s => s.normalize('NFC').toLocaleLowerCase('vi');
const plain = s => lower(s) === normalize(s);
// Gõ không dấu thì khớp không dấu; đã gõ dấu thì phải đúng dấu ("Thao" = Thảo, nhưng "Thào" ≠ Thảo)
const same = (typed, word) => lower(typed) === lower(word) || (plain(typed) && normalize(typed) === normalize(word));
const isWord = (typed, ...words) => typed !== undefined && words.some(w => same(typed, w));
const pad = n => String(n).padStart(2, '0');
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };

// "sáng / trưa / chiều / tối" đứng trước giờ hoặc ngày. "Sang" không dấu là tên người
const PART_FROM = { sang: '06:00', trua: '11:00', chieu: '13:00', toi: '18:00' }; // màn chọn giờ mở ở đây
const partBefore = (typed) => (isWord(typed, 'trưa', 'chiều', 'tối') || lower(typed || '') === 'sáng' ? PARTS[normalize(typed)] : undefined);

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
const weekday = date => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const nextWeekday = (today, day) => addDays(today, (day - weekday(today) + 7) % 7);

// Giờ gõ tắt không nói sáng hay chiều → giờ nằm trong giờ mở cửa; cả hai đều được thì lấy giờ chưa qua ("3h20" → 15:20)
export function resolveTime({ h, m, part }, { isToday = false, now = 0, open = '08:00', close = '20:00' } = {}) {
  let hour = h;
  if (h <= 12) {
    const am = (h % 12) * 60 + m;
    const pm = am + 720;
    if (part === 'noon') hour = Math.floor((h === 10 || h === 11 ? am : pm) / 60); // "11h trưa" là 11 giờ
    else if (part) hour = part === 'pm' ? Math.floor(pm / 60) : Math.floor(am / 60);
    else {
      const fits = [am, pm].filter(t => t >= toMin(open) && t <= toMin(close));
      const pick = fits.find(t => !isToday || t >= now) ?? fits[0] ?? (h < 7 || h === 12 ? pm : am);
      hour = Math.floor(pick / 60);
    }
  }
  return `${pad(hour)}:${pad(m)}`;
}

function matchTime(w, i) {
  let k = i;
  const lead = partBefore(w[k]); // "tối 7h"
  if (lead) k++;
  if (isWord(w[k], 'lúc') && w[k + 1]) k++;
  const tight = lower(w[k - 1] || '') === 'lúc' && k > i && /^([1-9]|1\d|2[0-3])([0-5]\d)$/.exec(w[k]); // "lúc 930" = 9h30. Không có "lúc" thì có thể là số điện thoại
  const x = /^(\d{1,2})(?:(h|g|:)(\d{2})?)?(am|pm|p|ph|phút|phut|['’])?$/i.exec(tight ? `${tight[1]}h${tight[2]}` : w[k] || '');
  if (!x) return null;
  let [, h, sep, m, part] = x;
  if (part && !/^[ap]m$/i.test(part)) { if (!m) return null; part = undefined; } // "5h30p": p = phút
  let n = k + 1, loose = 0; // loose: phút gõ rời mà không có chữ "phút" → chữ đó ở đâu; có thể là số nhà ("5h 12 Lý Tự Trọng")
  // "5h 30", "5 giờ 30 phút"; "3h 10 khách" thì 10 là số khách
  const late = () => {
    const y = /^([0-5]\d)(p|ph|phút|phut)?$/i.exec(w[n] || '');
    if (!y || isWord(w[n + 1], 'ng', 'người', 'khách', 'kl') || (isWord(w[n + 1], 'tháng') && /^\d/.test(w[n + 2] || ''))) return;
    if (!y[2]) loose = n;
    m = y[1]; n++;
  };
  if (!sep && !part && isWord(w[n], 'rưỡi') && h >= 1 && h <= 12) { /* "6 rưỡi" = 6h30, đọc chữ "rưỡi" ở dưới */ }
  else if (!sep && !part) {
    if (!isWord(w[n], 'giờ')) return null;
    n++;
    late();
  } else if (/^[hg]$/i.test(sep || '') && !m && !part) late();
  if (sep === ':' && !m) return null;
  if (m && isWord(w[n], 'p', 'ph', 'phút')) { n++; loose = 0; }
  if (!m && isWord(w[n], 'rưỡi')) { m = '30'; n++; }
  // "5h kém 15" = 4:45
  if (!m && isWord(w[n], 'kém') && /^[1-5]?\d$/.test(w[n + 1] || '') && Number(w[n + 1]) > 0) { m = 60 - Number(w[n + 1]); h = Number(h) - 1 || 12; n += 2; }
  if (!part && w[n] && PARTS[normalize(w[n])] && isWord(w[n], 'sáng', 'trưa', 'chiều', 'tối') && !isWord(w[n + 1], 'mai', 'nay', 'mốt', 'qua', 'da')) { part = PARTS[normalize(w[n++])]; loose = 0; }
  if (lead) { if (part && part.toLowerCase() !== lead) return null; part = lead; }
  h = Number(h); m = Number(m || 0);
  if (h < 1 || h > 23 || m > 59) return null; // "0h": không đoán là 12 giờ trưa
  return { n: n - i, type: 'time', value: { h, m, part: part?.toLowerCase() }, ...(loose ? { loose: loose - i } : {}) };
}

const UNITS = ['ng', 'người', 'khách', 'kl'];
function matchGuests(w, i) {
  // "3-4 khách", "3 hay 4 ng": không đoán, phải hỏi (either)
  const joined = /^(\d{1,2})[-–~](\d{1,2})(.*)$/.exec(w[i]);
  const gap = isWord(w[i + 1], 'hay', 'hoặc', 'đến', 'tới', '-', '~') ? 2 : 1; // 1: "2 3 khách"
  const second = /^\d{1,2}$/.test(w[i]) ? /^(\d{1,2})(\D*)$/.exec(w[i + gap] || '') : null;
  const two = joined || (second && [null, w[i], second[1], second[2]]);
  if (two) {
    const [a, b] = [Number(two[1]), Number(two[2])];
    const at = i + (joined ? 1 : gap + 1);
    const word = two[3] || w[at], n = at - i + (two[3] ? 0 : 1);
    // Quá giới hạn của một lần lưu: vẫn là số khách, khay sẽ nói tối đa bao nhiêu
    if (a >= 1 && b > a && isWord(word, ...UNITS)) return { n, type: 'guests', value: b, ...(b <= MAX_GUESTS ? { either: [a, b] } : {}), ...(isWord(word, 'kl') ? { here: true } : {}) };
  }
  const x = /^(\d{1,3})(.*)$/.exec(w[i]);
  // "kl", "khách lạ": khách đang đứng ở quầy (here). Không kèm số (lone) thì không đè lên số đã gõ
  if (!x) {
    const n = isWord(w[i], 'kl') ? 1 : isWord(w[i], 'khách') && isWord(w[i + 1], 'lạ') ? 2 : 0;
    return n ? { n, type: 'guests', value: 1, here: true, lone: true } : null;
  }
  const count = Number(x[1]);
  let n = 1;
  let unit = x[2];
  if (!unit) unit = w[i + n++];
  if (!isWord(unit, ...UNITS) || count < 1) return null;
  let here = isWord(unit, 'kl');
  if (isWord(unit, 'khách') && isWord(w[i + n], 'lạ')) { n++; here = true; }
  return { n, type: 'guests', value: count, ...(here ? { here } : {}) };
}

const NEAR_DAYS = 60; // cuối năm gõ "5/1": năm sau tới ngay thì không cần hỏi (pm 26/12)
// Chữ chỉ ngày mà ô này không tự tính → hỏi. Số chữ của cụm, 0 = không phải
// Ngày đã qua ("hôm qua", "tối qua") không bao giờ là ngày đặt
const pastDay = (w, i) => (isWord(w[i], 'hôm') && isWord(w[i + 1], 'qua', 'kia', 'trước')) || (partBefore(w[i]) && isWord(w[i + 1], 'qua'));
const dayWords = (w, i) => {
  if (pastDay(w, i) || (isWord(w[i], 'tuần', 'tháng') && isWord(w[i + 1], 'sau', 'tới'))) return 2;
  if (!isWord(w[i], 'cuối', 'đầu', 'giữa') || !isWord(w[i + 1], 'tuần', 'tháng', 'năm')) return 0;
  return isWord(w[i + 2], 'này', 'sau', 'tới') ? 3 : 2;
};
// Chữ đang gõ có thể thành một gõ tắt không ("y" → "ydc", "th" → "thứ 7", "2 n" → "2 ng")? Có thì chữ đứng trước nó chưa đổi nghĩa
const SAYS = ['hom nay', 'bay gio', 'ngay bay gio', 'ngay mai', 'ngay mot', 'ngay kia', 'chu nhat', 'cn', 'mai', 'mot', 'kl', 'khach la', 'luc',
  ...Array.from({ length: 31 }, (_, d) => [`ngay ${d + 1}`, `mung ${d + 1}`]).flat(), ...['sang', 'trua', 'chieu', 'toi'].flatMap(x => [`${x} mai`, `${x} nay`]), ...Object.keys(DAY_NAMES).map(x => `thu ${x}`), ...['2', '3', '4', '5', '6', '7'].map(x => `t${x}`)];
const canBecome = (typed, codes) => {
  const t = normalize(typed).replace(/\s+/g, ' ');
  if (/^\d{1,2}([h:/.-]\d{0,2})?$/.test(t)) return true;
  const known = codes.map(c => c.code);
  const after = /^\d{1,2} ?(.*)$/.exec(t);
  return after ? [...known, ...UNITS.map(u => normalize(u)), 'gio', 'ruoi'].some(x => x.startsWith(after[1])) : [...known, ...SAYS].some(x => x.startsWith(t));
};

// "ngày 7", "mùng 7", "7 tháng 1", "ngày 7/1", "ngày 7 tháng sau": số đứng đó là ngày, không bao giờ là số khách.
// → { n, value } | { n, bad: true } ngày không có thật | null. Không nói tháng: ngày đó gần nhất, tính từ hôm nay
function matchDayNumber(w, i, today) {
  let k = i;
  if (isWord(w[k], 'ngày') && (!/^\d+$/.test(w[k - 1] || '') || isWord(w[k - 2], 'thứ'))) k++; // "đi 3 ngày 2 đêm" thì không
  if (isWord(w[k], 'mùng', 'mồng')) k++;
  const said = k > i, slash = said && /^\d{1,2}\/\d{1,2}(\/(20\d{2}|\d{2}))?$/.test(w[k] || '');
  if (slash) { const hit = matchDate(w, k, today); return hit ? { ...hit, n: hit.n + k - i } : { n: k + 1 - i, bad: true }; }
  const tight = said && /^(\d\d)(\d\d)$/.exec(w[k] || ''), day = tight && matchDate([`${Number(tight[1])}/${Number(tight[2])}`], 0, today); // "ngày 1712" = 17/12
  if (day) return { ...day, n: k + 1 - i };
  if (!/^\d{1,2}$/.test(w[k] || '') || lower(w[k + 1] || '') === 'lần') return null;
  const d = Number(w[k]), [year, month] = today.split('-').map(Number);
  const inMonth = isWord(w[k + 1], 'tháng') ? w[k + 2] : undefined;
  const near = said && (isWord(inMonth, 'này') ? 0 : isWord(inMonth, 'sau', 'tới') ? 1 : null);
  if (/^\d{1,2}$/.test(inMonth || '') && !isWord(w[k + 3], ...UNITS)) {
    const y = isWord(w[k + 3], 'năm') && /^20\d{2}$/.test(w[k + 4] || '') ? w[k + 4] : null;
    const hit = matchDate([`${d}/${Number(inMonth)}${y ? `/${y}` : ''}`], 0, today), n = k + (y ? 5 : 3) - i;
    return hit ? { ...hit, n } : { n, bad: true };
  }
  if (!said) return null;
  const at = (m) => { const v = `${year + Math.floor((month - 1 + m) / 12)}-${pad((month - 1 + m) % 12 + 1)}-${pad(d)}`; return d >= 1 && d <= 31 && addDays(v, 0) === v ? v : null; };
  if (typeof near === 'number') return at(near) ? { n: k + 3 - i, type: 'date', value: at(near) } : { n: k + 3 - i, bad: true };
  const value = at(0) && at(0) < today ? at(1) : at(0); // tháng này (hoặc tháng sau) không có ngày đó thì hỏi, không nhảy thêm một tháng
  return value ? { n: k + 1 - i, type: 'date', value } : { n: k + 1 - i, bad: true };
}

function matchDate(w, i, today) {
  const hit = dateAt(w, i, today);
  // "thứ 7 này", "cn tuần này", "ngày 7 này": thứ bảy tới đây
  if (hit?.weekday || hit?.exact) { const more = isWord(w[i + hit.n], 'này') ? 1 : isWord(w[i + hit.n], 'tuần') && isWord(w[i + hit.n + 1], 'này') ? 2 : 0; return more ? { ...hit, n: hit.n + more } : hit; }
  return hit;
}
function dateAt(w, i, today) {
  const a = w[i], b = w[i + 1];
  const number = matchDayNumber(w, i, today);
  if (number) return number.bad ? null : { ...number, exact: true };
  const day = (n, value, part) => ({ n, type: 'date', value, part, ...(/^\d/.test(a) ? { exact: true } : {}) });
  if (isWord(a, 'hôm') && isWord(b, 'nay')) return day(2, today);
  // "bây giờ" = hôm nay, chưa gõ giờ: khay tự lấy mốc 5 phút tới lúc bấm Tạo lịch
  if (isWord(a, 'bây') && isWord(b, 'giờ')) return day(2, today);
  if (isWord(a, 'ngay') && isWord(b, 'bây') && isWord(w[i + 2], 'giờ')) return day(3, today);
  if (isWord(b, 'nay') && isWord(a, 'sáng', 'trưa', 'chiều', 'tối')) return day(2, today, PARTS[normalize(a)]);
  if (isWord(a, 'ngày') && isWord(b, 'mai')) return day(2, addDays(today, 1));
  if (isWord(a, 'ngày') && isWord(b, 'mốt', 'kia')) return day(2, addDays(today, 2));
  if (isWord(b, 'mai') && isWord(a, 'sáng', 'trưa', 'chiều', 'tối')) return day(2, addDays(today, 1), PARTS[normalize(a)]);
  const lead = b !== undefined && partBefore(a), later = lead && matchDate(w, i + 1, today); // "tối thứ 7", "tối mốt"
  if (later && !later.part) return { ...later, n: later.n + 1, part: lead };
  if (lower(a) === 'mốt') return day(1, addDays(today, 2));
  if (isWord(a, 'chủ') && isWord(b, 'nhật')) return { ...day(2, nextWeekday(today, 0)), weekday: true };
  if (isWord(a, 'cn')) return { ...day(1, nextWeekday(today, 0)), weekday: true };
  // "Chị Thu 6 rưỡi", "Thu 2 người": Thu là tên, số đi với chữ sau
  if (lower(a) === 'thu' && /^\d$/.test(b || '') && isWord(w[i + 2], 'giờ', 'rưỡi', 'kém', ...UNITS)) return null;
  if (isWord(a, 'thứ') && b && DAY_NAMES[normalize(b)] !== undefined) return { ...day(2, nextWeekday(today, DAY_NAMES[normalize(b)])), weekday: true };
  if (/^t[2-7]$/i.test(a)) return { ...day(1, nextWeekday(today, Number(a[1]) - 1)), weekday: true };
  const x = /^(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}|\d{2}))?$/.exec(a);
  if (!x) return null;
  const [d, m] = [Number(x[1]), Number(x[2])];
  const make = y => `${y}-${pad(m)}-${pad(d)}`;
  const real = y => m >= 1 && m <= 12 && d >= 1 && addDays(make(y), 0) === make(y);
  const year = x[3] ? Number(x[3].padStart(4, '20')) : Number(today.slice(0, 4));
  if (!real(year)) return null;
  // Có gõ năm: đúng ngày đó, không tự đổi. Không gõ năm: năm nay; đã qua thì chắc là năm sau, nhưng phải hỏi lại trước khi lưu (chủ chốt 26/12) → was
  if (x[3] || make(year) >= today || !real(year + 1)) return day(1, make(year));
  const next = make(year + 1);
  return next <= addDays(today, NEAR_DAYS) ? day(1, next) : { ...day(1, next), was: make(year) };
}

const wordsAt = (w, i, name) => {
  const parts = String(name).trim().split(/\s+/);
  return parts.every((p, k) => w[i + k] !== undefined && same(w[i + k], p)) ? parts.length : 0;
};
const only = list => (list.length === 1 ? list[0] : null); // khớp nhiều người / nhiều dịch vụ → không đoán

// Mọi mã, dài trước: "tbc dau" phải được thử trước "tbc". owners > 1 = mã chung của nhiều dịch vụ
function codeList(services) {
  const map = new Map();
  for (const x of services) for (const c of x.shortcodes || []) { const k = normalize(c).trim(); if (k) map.set(k, [...new Set([...(map.get(k) || []), x.id])]); }
  // "cb17" không có trong mã nào thì là combo mang số 17
  for (const x of services) {
    const n = /\bcombo 0*(\d+)\b/.exec(normalize(x.name))?.[1];
    if (n) for (const k of [`cb${n}`, `cb ${n}`]) if (!map.has(k)) { const own = services.filter(y => new RegExp(`\\bcombo 0*${n}\\b`).test(normalize(y.name))); if (own.length === 1) map.set(k, [x.id]); }
  }
  return [...map].map(([code, ids]) => ({ code, ids })).sort((a, b) => b.code.length - a.code.length);
}
// Mã viết ra cho một dịch vụ: mã đầu tiên chỉ của riêng nó, không có thì tên
export const clearCode = (services, id) => {
  const x = services.find(y => y.id === id);
  return (x?.shortcodes || []).find(c => services.filter(y => (y.shortcodes || []).some(z => normalize(z) === normalize(c))).length === 1) || x?.name || '';
};

// Cụm dịch vụ bắt đầu ở chữ i: [số khách] mã [+ mã]…; mã có thể nhiều chữ ("cb 17", "ttbc da mat").
// value = các dịch vụ; count = số khách đứng trước ("2ydc"), không có thì undefined; vague = mã chung của nhiều dịch vụ, phải hỏi
// typing(k): con trỏ còn ở chữ k ('word') hoặc ngay sau dấu cách cuối dòng ('space') → mã sau dấu + gõ dở thì tạm đọc phần đã hiểu
function matchService(w, i, services, typing, codes = codeList(services)) {
  let end = i;
  while (w[end] !== undefined && w[end] !== '\u0000') end++;
  const words = w.slice(i, end).map(x => (/^\p{L}/u.test(x) ? normalize(x).replace(/\/(?=[a-z])/g, '+') : normalize(x))); // "ydc/yvv" = "ydc+yvv"
  const line = words.join(' ');
  const wordAt = pos => line.slice(0, pos).split(' ').length - 1; // chữ thứ mấy (tính từ i) chứa vị trí pos
  const codeAt = pos => codes.find(c => line.startsWith(c.code, pos) && /^(?:[ +]|$)/.test(line.slice(pos + c.code.length)));
  const read = (from, count) => {
    let pos = from, code = codeAt(pos);
    if (!code) return null;
    const ids = [], vague = [];
    for (;;) {
      if (code.ids.length === 1) ids.push(code.ids[0]);
      else { const k = wordAt(pos), base = line.split(' ').slice(0, k).join(' ').length + (k ? 1 : 0); vague.push({ options: code.ids, word: k, at: pos - base, code: code.code }); }
      pos += code.code.length;
      const plus = /^ ?\+ ?/.exec(line.slice(pos));
      if (!plus || /^ \+\d{2}/.test(line.slice(pos))) break; // "ydc +84 901…" là số điện thoại
      const next = codeAt(pos + plus[0].length);
      if (next) { pos += plus[0].length; code = next; continue; }
      const rest = line.slice(pos + plus[0].length);
      const k = words.findIndex((_, n) => n >= wordAt(pos) && typing(i + n));
      const tail = k < 0 ? null : words.slice(0, k + 1).join(' ').slice(pos + plus[0].length);
      if (tail !== null && ((typing(i + k) === 'word' && k === wordAt(pos + plus[0].length)) || codes.some(c => c.code.startsWith(typing(i + k) === 'word' ? tail : `${tail} `)))) pos = words.slice(0, k + 1).join(' ').length; // đang gõ dở mã sau dấu +
      else if (!rest || plus[0].endsWith(' ')) pos += plus[0].trimEnd().length;
      else return null; // "ydc+abc"
      break;
    }
    return { n: wordAt(pos) + 1, type: 'service', value: [...new Set(ids)], count, ...(vague.length ? { vague: vague[0] } : {}) };
  };
  const plain = read(0);
  if (plain) return plain;
  const num = /^(\d{3}(?=[^\d ])|\d{1,2})( ?)(?=\S)/.exec(line); // "386 ydc": ba số đứng rời là số điện thoại, không phải 386 khách
  // "5h 7 ydc": 7 là phút hay khách thì không đoán
  if (num && !(num[2] && /^(\d+[hg]|giờ)$/i.test(w[i - 1] || '')) && Number(num[1]) >= 1) {
    const hit = read(num[0].length, Number(num[1]));
    if (hit) return hit;
    if (num[2]) { const named = byName(w, i + 1, services); if (named) return { ...named, n: named.n + 1, count: Number(num[1]) }; }
  }
  return byName(w, i, services);
}
function byName(w, i, services) {
  const named = services.map(s => ({ s, n: wordsAt(w, i, s.name) })).filter(x => x.n);
  const n = Math.max(0, ...named.map(x => x.n));
  const hit = only(named.filter(x => x.n === n));
  return hit ? { n, type: 'service', value: [hit.s.id] } : null;
}

// Dịch vụ của từng khách. lots: các cụm có số ("1ydc+yvn 1yvv"); loose: dịch vụ gõ không kèm số; said: số khách đã gõ (null = không gõ).
// Thiếu người thì dịch vụ không kèm số là của các khách còn lại (không có thì để trống); đủ người thì ai cũng có thêm.
// each: từng khách; crowd: gõ nhiều phần dịch vụ hơn số khách → phải hỏi, không tự đoán
export function shareServices(lots, loose, said) {
  const each = lots.flatMap(l => Array.from({ length: l.count }, () => l.value));
  const rest = Math.max(0, (said ?? 0) - each.length);
  const all = rest ? [...each, ...Array.from({ length: rest }, () => loose)] : each.map(ids => [...new Set([...ids, ...loose])]);
  const same = all.every(ids => JSON.stringify(ids) === JSON.stringify(all[0]));
  const crowd = said !== null && each.length > said ? { said, picked: each.length } : null;
  return { guests: said ?? each.length, serviceIds: [...new Set(all.flat())], perGuest: same ? null : all, crowd };
}

// Cắt dòng thành từng chữ kèm vị trí. Gạch chéo cũng tách ("5h/2ng"), trừ ngày ("28/12") và tên ("Lan/Hoa")
// Ngoặc mở cũng tách ("Lan(ban công)")
// Gõ thiếu dấu cách trên điện thoại: "mai5h", "thứ7", "5hmai", "ngày7", "tối7h", "6rưỡi". Tên viết liền chữ và mã dịch vụ thì không đụng tới
const HOUR = '\\d{1,2}(?:[hg:]\\d{0,2}|(?=rưỡi|ruoi))', DAY = 'hôm nay|ngày mai|mai|mốt|nay|cn|t[2-7]|thứ ?[2-7]|sáng|trưa|chiều|tối|chieu|toi|trua';
const GLUED = [new RegExp(`^((?:mai|mốt|nay|cn|t[2-7]|sáng|trưa|chiều|tối|chieu|toi|trua|lúc|luc))(${HOUR}.*)$`, 'i'), new RegExp(`^(\\d{1,2}[hg]\\d{0,2})((?:${DAY}).*)$`, 'i'), /^(\d{1,2})(rưỡi|ruoi)$/i,
  /^(\p{L}{2,})(\d{1,2}(?:[hg]\d{0,2}|:\d{2})[.!?]*)$/iu, /^(\d{1,2}(?:ng|kl))(\d{1,2}(?:[hg]\d{0,2}|:\d{2})[.!?]*)$/i, /^(mai|mốt|nay)(\d{1,2}(?:ng|kl|người|khách))$/, /^(\d{1,2}h(?:[0-5]\d)?)(\d{1,2}(?:ng|kl))$/i, // "Lan5h", "ydc5h", "2ng5h"
  /^(\d{1,2}h[0-5]\d)(?!ph)(\p{L}{3,})$/iu, /^(\d{1,2}h)((?:\p{Lu}|[bcdđghklmnpqrstvx]|y[bcdđghklmnpqrstvx])\p{L}+)$/u, // "5h30ydc", "5hydc", "5hLan"; "2hộp" thì không
  /^(thứ|thu)([2-7]\D*)$/i, /^(ngày|ngay|mùng|mung|mồng)(\d{1,2}(?:\/\d.*)?\D?)$/i, /^(hôm|hom|sáng|sang|trưa|trua|chiều|chieu|tối|toi)(nay)$/i, /^(ngày|ngay|sáng|trưa|trua|chiều|chieu|tối|toi)(mai)$/i, /^(chủ|chu)(nhật|nhat)$/i];
const unglue = ({ word, index }) => {
  for (const x of GLUED) {
    const m = x.exec(word.normalize('NFC'));
    if (m && word === word.normalize('NFC')) return [{ word: m[1], index }, ...unglue({ word: m[2], index: index + m[1].length })];
  }
  return [{ word, index }];
};
// "mai/mốt", "t7-cn", "hôm nay/ngày mai": chỉ gồm chữ ngày thì tách, thành hai ngày như gõ có dấu cách
const DAY_WORDS = /^(hôm|nay|ngày|mai|mốt|cn|t[2-7]|chủ|thứ|sáng|trưa|chiều|tối)$/;
// known: các chữ của mã dịch vụ ("yn1g") thì không tách
const pieces = (line, known) => rawPieces(line).flatMap((p) => {
  if (known.has(normalize(p.word).replace(/[.!?]+$/, ''))) return [p];
  const cut = p.word.split(/[-–/]/);
  if (cut.length < 2 || !cut.every(x => DAY_WORDS.test(x.normalize('NFC')))) return unglue(p);
  return [...p.word.matchAll(/[^-–/]+|[-–/]/g)].map(m => ({ word: m[0], index: p.index + m.index }));
});
const rawPieces = line => [...line.matchAll(/[^\s,;(]+|\([^\s,;(]*|[,;]/g)].flatMap((m) => {
  const whole = [{ word: m[0], index: m.index }];
  const cut = /^\d{3,}(?=-\p{L})/u.exec(m[0]) || /^\p{L}+(?=-\d{3,}$)/u.exec(m[0]); // "1712-c", "Lan-1712"
  if (cut) return [{ word: cut[0], index: m.index }, { word: '-', index: m.index + cut[0].length }, { word: m[0].slice(cut[0].length + 1), index: m.index + cut[0].length + 1 }];
  // "Lan-mai", "Lan-5h", "mai-5h": tên, ngày, giờ dính nhau bằng gạch ngang thì tách. "t7-cn", "26-27/12" để nguyên: hai ngày, phải hỏi
  if (/[^-–][-–][^-–]/.test(m[0]) && !m[0].startsWith('(')) {
    const kind = x => (/^(mai|mốt|cn|t[2-7]|\d{1,2}\/\d{1,2})$/.test(x.normalize('NFC')) ? 'day' : /^\d{1,2}[hg]\d{0,2}$/i.test(x) ? 'hour' : /^\d*$/.test(x) ? '' : 'word');
    const kinds = new Set(m[0].split(/[-–]/).map(kind).filter(Boolean));
    if (kinds.size > 1 && (kinds.has('day') || kinds.has('hour')) && !(kinds.size === 2 && kinds.has('word') && /thứ|chủ/i.test(m[0]))) return [...m[0].matchAll(/[^-–]+|[-–]/g)].map(p => ({ word: p[0], index: m.index + p.index }));
  }
  if (!m[0].includes('/') || /^[("'“]*[\d/]+[)"”.!?…]*$/.test(m[0])) return whole;
  const parts = [...m[0].matchAll(/\d{1,2}\/\d{1,2}(?:\/(?:20\d{2}|\d{2}))?(?![^/)"”.!?…])|[^/]+|\//g)];
  if (!parts.some(p => /^[("'“]*\d{1,2}(h|g|:|ng|kl|khách|am|pm|\/)/i.test(p[0]))) return whole;
  return parts.map(p => ({ word: p[0], index: m.index + p.index }));
});

const oddTime = c => /^\d+(h|g|:)\d*\D?$/i.test(c) || /^\d{1,2}h(\d*[^\p{L}\d]|\d+\p{L})/iu.test(c) || (/^\d{1,2}\.[0-5]\d$/.test(c) && Number(c.split('.')[1]) > 12);

/**
 * opts: today 'YYYY-MM-DD'; now = phút trong ngày; open/close giờ mở cửa;
 *   off [{start,end}] = chữ người dùng đã bấm để tắt; có as { type, value, team } = câu trả lời đã chọn cho chữ đó (staff, date, name, note), giữ nguyên, không đọc lại; caret = chỗ con trỏ; customer = tên khách có hồ sơ đã chọn
 * → { name, extra, linked, guests, here, date, time, serviceIds, staffId, chips, marks, odd }. Không gõ mục nào thì mục đó null / rỗng.
 * dateWas: ngày gõ không kèm năm mà năm nay đã qua; date khi đó là ngày ấy của năm sau, phải hỏi lại trước khi lưu.
 * perGuest [[id…]…]: dịch vụ từng khách khi khác nhau (serviceIds = tất cả), giống nhau thì null; crowd: xem shareServices; counted: có cụm kèm số khách.
 * vague { options, start, end }: mã chung của nhiều dịch vụ ("tbc"), phải hỏi là dịch vụ nào.
 * phone { digits, start, end, name }: số điện thoại gõ kèm tên (phoneMatch.js), name = tên không kèm số. name / guest vẫn giữ số như đã gõ.
 * stray.number { times, dates }: "Lan 5 người 930": số điện thoại, giờ hay ngày thì phải hỏi. off as { type: 'phone' } = đã nói là số điện thoại.
 * stray { start, end, typing }: chữ lạ đứng sau giờ / số khách…, khi đã có tên khách ở trước: phải hỏi là tên hay ghi chú.
 * team [id…]: hai nhân viên trở lên nối nhau ("Chi - Lý"), mỗi khách một người theo thứ tự; staffId = người đầu. note: chữ trong ngoặc.
 * dup { start, end }: một nhân viên gõ lần thứ hai: phải hỏi.
 * unclear { options: ['both','staff'], team, alt, titled }: "chi ly na" ở chỗ của nhân viên = Chi, Lý, Na (team), hay chị Lý, Na (alt).
 * unclear { options: ['date','staff'], start, end, date, staffId }: chữ ngay sau tên kết thúc bằng Anh, Chị… mà vừa có thể là tên vừa là ngày mai / nhân viên: phải hỏi (chủ 26/12).
 *   opts.doubt = chữ đó, khi khách đã được chọn từ danh sách mà chữ vẫn chưa rõ.
 * either { options: [3, 4], start, end }: "3-4 khách", phải hỏi mấy khách.
 * oddDate { start, end, typing }: chữ giống ngày mà không có thật ("31/2"), khi chưa có ngày nào khác.
 * needTime: có nói buổi ("tối nay", "tối") mà không nói giờ: phải hỏi giờ. partFrom: buổi đó bắt đầu từ mấy giờ.
 * dayAsk { start, end, typed, word, typing, options: [{ value, off }], rest }: gõ hai ngày khác nhau (typed), hoặc chỉ có ngày trong lời dặn sau dịch vụ (word = cả lời dặn): phải hỏi.
 *   off = các câu trả lời (as) cần thêm khi chọn ngày đó, chữ còn lại thành ghi chú; rest = khi chọn một ngày khác. options rỗng khi không tính ra ngày ("tuần sau").
 * timeAsk { start, end, typing, options, rest }: hai giờ khác nhau, buổi đứng rời làm đổi giờ, hoặc "5h 12" còn chữ lạ phía sau. time khi đó là giờ gõ trước.
 * odd { start, end, typing }: chữ giống giờ mà không hiểu ("5h75"), khi chưa có giờ nào khác; guest = tên khách không kèm chữ đó; typing = có thể đang gõ dở ("3:").
 * marks [{ type, value, start, end, old }]: chữ đã hiểu, theo vị trí trong text; old = đã bị chữ gõ sau thay.
 */
const odds = list => list.length > 0; // đã có chữ giống giờ / ngày chưa rõ thì để câu hỏi đó lo
// "930", "1712" đứng rời: giờ và ngày có thể hiểu, trong giờ mở cửa và chưa qua. Không có cách nào khác thì là số điện thoại → null
function numberWays(digits, { time, date, today, at, opts }) {
  const t = time && /^([1-9]|1\d|2[0-3])([0-5]\d)$/.exec(digits), value = t && { h: Number(t[1]), m: Number(t[2]) }, clock = value && at(value);
  const times = clock && toMin(clock) >= toMin(opts.open || '08:00') && toMin(clock) <= toMin(opts.close || '20:00') ? [clock] : [];
  const cuts = digits.length === 4 ? [2] : digits.length === 3 ? [1, 2] : [];
  const dates = date ? cuts.map(k => matchDate([`${digits.slice(0, k)}/${digits.slice(k)}`], 0, today)).filter(d => d && !d.was).map(d => d.value) : [];
  return digits[0] !== '0' && (times.length || dates.length) ? { times, dates: [...new Set(dates)] } : null;
}
export function readTitle(text, services = [], staff = [], opts = {}) {
  const line = String(text || '');
  if (opts.customer && afterPicked(line, opts.customer) !== null) {
    const base = line.indexOf(opts.customer) + opts.customer.length;
    const move = d => ({ start, end, ...x }) => ({ ...x, start: start + d, end: end + d });
    const moveAsk = a => a && { ...move(base)(a), rest: a.rest.map(move(base)), options: a.options.map(o => ({ ...o, off: o.off.map(move(base)) })) };
    const r = readTitle(line.slice(base), services, staff, { ...opts, customer: null, hasName: true, title: HONORIFIC.has(normalize(opts.customer.trim().split(/\s+/).at(-1))), off: (opts.off || []).map(move(-base)), caret: opts.caret - base });
    return { ...r, name: opts.customer, guest: opts.customer, extra: r.name, linked: true, marks: r.marks.map(m => ({ ...move(base)(m), ...(m.lead === undefined ? {} : { lead: m.lead + base }) })), odd: r.odd && move(base)(r.odd), oddDate: r.oddDate && move(base)(r.oddDate), dayAsk: moveAsk(r.dayAsk), timeAsk: moveAsk(r.timeAsk), vague: r.vague && move(base)(r.vague), either: r.either && move(base)(r.either), unclear: r.unclear && move(base)(r.unclear), stray: null, dup: r.dup && move(base)(r.dup) }; // extra: chữ gõ thêm, không phải gõ tắt
  }
  const today = opts.today;
  // Dấu câu quanh chữ không đổi cách đọc và không vào tên. Dấu phẩy (hoặc gạch ngang đứng riêng) là vạch ngăn: không cụm nào nối qua nó
  const real = services.filter(s => s.is_active !== false && normalize(s.name) !== 'giu cho');
  const codes = codeList(real), known = new Set(codes.flatMap(c => c.code.split(' ')));
  const at = pieces(line, known).map(({ word, index }) => {
    const [lead] = /^[("'“.!?…–—-]*/.exec(word);
    const core = word.slice(lead.length).replace(/[)"”.!?…–—-]+$/, '');
    const start = index + lead.length;
    return { raw: word, start, end: start + core.length, core, name: word.replace(/^[.!?…–—-]+|[.!?…–—-]+$/g, ''), sep: !core || /^[,;/]$/.test(word) };
  });
  const typed = at.map(p => p.core);
  // Vạch ngăn và chữ đã tắt thì không khớp với gì. Đang gõ dở phút ("3h2") thì đọc như "3h" để nền không nháy
  const isOff = p => (opts.off || []).some(r => r.start < p.end && p.start < r.end);
  const dash = i => /^[-–—]$/.test(line.slice(at[i].start - 1, at[i].start)) && !at[i].core && /^\d{1,2}$/.test(typed[i - 1] || '') && /^\d{1,2}\D*$/.test(typed[i + 1] || ''); // "3 - 4 khách"
  const w = at.map((p, i) => (dash(i) ? '-' : p.sep || isOff(p) ? '\u0000' : p.end === opts.caret && /^\d{1,2}[hg][0-5]$/i.test(p.core) ? p.core.slice(0, -1)
    : p.end === opts.caret && /^\d{1,2}\/\d{1,2}\/(2|20|20\d)?$/.test(p.core) ? p.core.slice(0, p.core.lastIndexOf('/')) : p.core)); // đang gõ dở năm cũng vậy
  // "Chị Lily 2139 book nhung": "book" ngay trước tên nhân viên là lời đặt người đó, đọc như dấu phẩy: không vào tên khách hay ghi chú (chủ 28/12).
  // Chữ đứng sau không thành nhân viên thì đọc lại cả dòng như cũ (bên dưới)
  const booked = opts.plainBook ? [] : w.flatMap((x, i) => (lower(x) === 'book' && !at[i].sep && w[i + 1] && !at[i + 1].sep ? [i] : []));
  for (const i of booked) { at[i].sep = true; w[i] = '\u0000'; }
  const used = w.map(() => null);
  const take = (i, hit) => { for (let k = 0; k < hit.n; k++) used[i + k] = hit; hit.at = i; };
  const free = (i, n) => used.slice(i, i + n).every(u => !u);
  const named = i => !!at[i] && !used[i] && !at[i].sep; // chữ thuộc tên khách
  // Câu trả lời đã chọn: nghĩa giữ đúng như đã chọn
  const kept = w.map(() => false); // chữ đã được nói rõ là tên khách
  let told = -1; // số đã được nói rõ là số điện thoại
  const notes = [];
  for (const { start, end, as } of opts.off || []) {
    if (!as) continue;
    const a = at.findIndex(p => p.end > start && p.start < end), b = at.findLastIndex(p => p.end > start && p.start < end);
    if (a < 0) continue;
    if (as.type === 'phone') { told = a; continue; }
    if (as.type === 'name') { for (let k = a; k <= b; k++) kept[k] = true; continue; }
    take(a, { ...as, n: b - a + 1, as });
    if (as.type === 'note') notes.push(line.slice(start, end));
  }
  // Chữ trong ngoặc là ghi chú ("( ban công )"), trừ khi cả ngoặc là gõ tắt ("(5h 2ng)"). Chưa đóng ngoặc thì tới cuối dòng
  for (const m of line.matchAll(/\(([^()]*)(\)|$)/g)) {
    const inner = m[1].trim(), from = m.index, to = from + m[0].trimEnd().length;
    if (!inner || (opts.off || []).some(r => r.start < to && from < r.end)) continue;
    const own = readTitle(m[1], services, staff, { ...opts, customer: null, hasName: true, off: [], caret: undefined });
    if (!own.name && !own.odd && !own.oddDate && !own.dayAsk && !own.timeAsk) continue; // trong ngoặc không bao giờ hỏi (pm 26/12)
    const a = at.findIndex(p => p.end > from || (!p.core && p.start > from)), b = at.findLastIndex(p => p.start < to);
    if (a < 0 || b < a) continue;
    const hit = { n: b - a + 1, type: 'note', value: inner, span: [from, to] };
    take(a, hit);
    for (let k = a; k <= b; k++) w[k] = '\u0000';
    notes.push(inner);
  }
  const personAt = i => only(staff.map(e => ({ e, n: wordsAt(w, i, e.name) })).filter(x => x.n));
  const guestBefore = i => opts.hasName || used.some((u, k) => k < i && (u?.here || (named(k) && !HONORIFIC.has(normalize(typed[k])))));
  // Chỗ của nhân viên: đã có khách ở trước, và có gõ tắt hoặc dấu ngăn đứng ngay trước (chữ đã trả lời "là tên khách" thì bỏ qua)
  const placed = (i) => { let j = i - 1; while (j >= 0 && kept[j]) j--; return j >= 0 && !named(j) && guestBefore(i); };
  // "Lan 5h Chi": ở chỗ của nhân viên thì "Chi" là nhân viên tên Chi, không phải Chị. "Lan 5h chi trang" vẫn là chị Trang
  const isTitle = i => HONORIFIC.has(normalize(typed[i])) && !(i === 1 && HONORIFIC.has(normalize(typed[0])) && typed[2] === lower(typed[2] || '')) &&  /* "Chị Chi mai": Chi là tên */ !(staff.some(e => lower(e.name) === lower(typed[i])) && placed(i) && !personAt(i + 1));
  // Chữ đứng sau Anh / Chị… là tên, trừ khi bắt đầu bằng số ("Anh 5h30", "Chị 2ng")
  const afterTitle = i => named(i - 1) && !/^\d/.test(w[i]) && isTitle(i - 1);
  const capital = i => w[i] !== lower(w[i]);
  const joined = i => named(i - 1) && capital(i); // viết hoa nối vào tên đứng ngay trước: vẫn là tên ("Thanh Mai", "Thanh Kl")
  const otherName = (i, n) => w.some((_, k) => named(k) && (k < i || k >= i + n) && (!HONORIFIC.has(normalize(typed[k])) || (k === 1 && HONORIFIC.has(normalize(typed[0])))));

  // Chữ giờ / ngày / buổi nằm trong lời dặn sau dịch vụ ("phòng tối", "bay thứ 7"): là lời dặn, giữ nguyên chữ, không sáng, không đổi lịch
  const noted = w.map(() => false);
  const guestAt = k => !!opts.hasName || used.some(u => u?.here) || at.some((_, j) => j < k && named(j)); // đã có khách trước chữ k
  const afterHit = (i) => { const k = used.findIndex(Boolean); return k >= 0 && k < i && guestAt(k); };
  const afterService = (i) => { const k = used.findIndex(u => u?.type === 'service'); return k >= 0 && k < i && guestAt(k); };
  // "không ăn tối 10h": "tối" là bữa ăn hay 10 giờ tối thì không đoán. "An tối 7h" thì An là tên
  const meals = [];
  const meal = i => partBefore(w[i]) && (lower(w[i - 1] || '') === 'ăn' || (w[i - 1] === 'an' && plain(w[i]) && named(i - 2) && !HONORIFIC.has(normalize(typed[i - 2]))));
  // Ngày không có thật ("ngày 32", "31 tháng 2"): giữ cả cụm, phải hỏi ngày
  const badDay = w.map(() => 0), inBadDay = i => badDay.some((n, k) => n && i >= k && i < k + n);
  // Số nhà, số phòng, số điện thoại: không phải ngày
  const address = i => /^\d[\d/.-]*$/.test(w[i]) && !isWord(w[i + 1], ...UNITS, 'giờ', 'tháng') && (isWord(w[i - 1], 'số', 'phòng', 'nhà', 'ngõ', 'hẻm', 'kiệt', 'đường', 'lô', 'tầng', 'căn', 'sđt', 'đt') || (/^\d{1,3}\/\d{1,3}$/.test(w[i]) && /^\p{Lu}/u.test(w[i + 1] || '') && (Number(w[i].split('/')[0]) > 31 || Number(w[i].split('/')[1]) > 12)) || (/[/.-]/.test(w[i]) && /^0?\d{3,}$/.test(w[i - 1] || '')));
  const darkRoom = i => partBefore(w[i]) && (['phòng', 'buồng'].includes(lower(w[i - 1] || '')) || (['phong', 'buong'].includes(lower(w[i - 1] || '')) && afterService(i)) || (isWord(w[i], 'sáng', 'tối') && isWord(w[i + 1], 'da')));
  for (let i = 0; i < w.length; i++) {
    if (used[i] || at[i].sep) continue;
    if (darkRoom(i)) { noted[i] = true; continue; } // "phòng tối", "sáng da"
    if (meal(i)) { noted[i] = true; meals.push({ at: i, n: 1, part: partBefore(w[i]) }); continue; }
    if (address(i)) { noted[i] = true; continue; } // "số 12/5 Lý Tự Trọng", "phòng 3-4"
    const wrongDay = matchDayNumber(w, i, today);
    if (wrongDay?.bad && free(i, wrongDay.n)) { badDay[i] = wrongDay.n; i += wrongDay.n - 1; continue; }
    const hit = matchDate(w, i, today) || matchTime(w, i) || matchGuests(w, i) || matchService(w, i, real, k => (at[k]?.end === opts.caret ? 'word' : k === at.length - 1 && opts.caret === line.length ? 'space' : false), codes);
    // "Ms Lan": đầu dòng và ngay trước tên thì là cách gọi, dù cũng là một mã
    if (i === 0 && hit?.type === 'service' && hit.n === 1 && HONORIFIC.has(normalize(w[0])) && /^\p{L}/u.test(w[1] || '') && (lower(w[1]) === 'thu' || /^\p{Lu}\p{Ll}/u.test(w[1]) || !matchDate(w, 1, today)) && !matchGuests(w, 1) && !matchService(w, 1, real, () => false, codes)) continue;
    if (hit?.lone && joined(i)) continue;
    // "Chị Sáng 5h", "Văn Sáng 5h": Sáng là tên người, không phải buổi sáng
    const titled = i === 1 && named(0) && HONORIFIC.has(normalize(typed[0]));
    if (PARTS[normalize(w[i])] && ((titled && (partBefore(w[i]) || normalize(w[i]) === 'sang')) || (normalize(w[i]) === 'sang' && joined(i)))) continue;
    if (w[i] === 'nay' && i === 2 && named(1) && PARTS[normalize(w[1])] && HONORIFIC.has(normalize(typed[0]))) { take(i, { n: 1, type: 'date', value: today }); continue; } // "Chị Chiều nay 5h"
    if (hit?.type === 'date' && hit.n === 1 && isWord(w[i], 'mốt') && (afterTitle(i) || joined(i))) continue; // "Chị Mốt" là tên. Mã dịch vụ, "thứ 7", "kl" thì không bao giờ là tên
    if (hit && free(i, hit.n)) take(i, hit);
  }
  const dayInNote = [], hourInNote = []; // chữ ngày / giờ để lại trong tên hay lời dặn: { at, n, value, part }
  // "Chị Thu 5 6h", "Thu 5 6h": khách tên Thu hay thứ 5 → hỏi. "Chị Thu Ba" là tên. "Lan thu 5", "thứ 5" thì rõ là ngày
  for (let i = 0; i < w.length; i++) {
    const hit = used[i];
    if (hit?.type !== 'date' || hit.at !== i || hit.as || lower(w[i]) !== 'thu' || opts.hasName) continue;
    const title = i > 0 && named(i - 1) && HONORIFIC.has(normalize(typed[i - 1])), digit = /^\d$/.test(w[i + 1]);
    if (!title && !joined(i) && !(i === 0 && !otherName(0, hit.n) && !used.some(u => u?.here))) continue;
    for (let k = i; k < i + hit.n; k++) used[k] = null;
    if (!digit && (title || joined(i))) { noted[i] = true; noted[i + 1] = true; continue; }
    for (let k = i + 1; k < i + hit.n; k++) noted[k] = true;
    dayInNote.push({ ...hit, at: i + 1, n: hit.n - 1, show: i });
  }
  // "5 hoặc 6 ydc": số sau không tự là số khách. Đã có giờ thì hỏi mấy khách, chưa có thì hỏi giờ (bên dưới)
  for (const hit of new Set(used.filter(u => u?.type === 'service' && u.count && !u.as))) {
    const i = hit.at, a = w[i - 2];
    if (!/^\d{1,2}$/.test(w[i]) || !/^\d{1,2}$/.test(a || '') || !named(i - 2) || !/^(hoặc|hoac|hay)$/i.test(at[i - 1].raw)) continue;
    used[i] = null;
    if (hit.vague) hit.vague = { ...hit.vague, word: hit.vague.word - 1 };
    hit.at = i + 1; hit.n--; hit.count = undefined;
    const pair = [Number(a), Number(w[i])].sort((x, y) => x - y);
    if (used.some(u => u?.type === 'time') && pair[0] >= 1 && pair[1] <= MAX_GUESTS) take(i - 2, { n: 3, type: 'guests', value: pair[1], either: pair });
  }
  // Chữ thường đứng cạnh thì là lời dặn. Tên nhân viên, chữ buổi, và chữ còn đang gõ dở ("ydc mai tr") thì không tính
  const staffOver = k => [k - 2, k - 1, k].some(j => j >= 0 && staff.some(e => j + wordsAt(w, j, e.name) > k));
  const growing = k => at[k].end === opts.caret && opts.caret === line.length && (canBecome(typed[k], codes) || staff.some(e => normalize(e.name).startsWith(normalize(typed[k]))));
  const plainWord = k => !!at[k] && !at[k].sep && (noted[k] || (!used[k] && !staffOver(k) && !partBefore(w[k]) && !(HONORIFIC.has(normalize(typed[k])) && staffOver(k + 1)) && !growing(k)));
  const isWhen = u => u?.type === 'time' || u?.type === 'date';
  const loneMai = i => typed[i] === 'mai' && w[i] === 'mai' && !used[i] && !noted[i];
  const beside = (a, b) => isWhen(used[a - 1]) || isWhen(used[b]) || loneMai(a - 1) || used[a - 1]?.type === 'guests';
  const svc = used.findIndex(u => u?.type === 'service');
  const seenWhen = new Set(); // đã có giờ / ngày rõ ràng ở trước
  for (let i = 0; i < w.length; i++) {
    const hit = used[i], mai = loneMai(i), odd = !hit && !noted[i] && !at[i].sep && dayWords(w, i);
    if (!mai && !odd && !(isWhen(hit) && hit.at === i && !hit.as)) { if (isWhen(hit)) seenWhen.add(hit.type); continue; }
    if (odd && pastDay(w, i) && (afterHit(i) || isWord(w[i - 1], 'từ'))) { noted[i] = true; noted[i + 1] = true; continue; } // "đau từ hôm qua": ở lại lời dặn, không hỏi ngày
    const type = hit?.type || 'date', n = hit?.n || odd || 1;
    const inNote = !beside(i, i + n) && (plainWord(i - 1) || plainWord(i + n));
    // Ngày trong lời dặn sau dịch vụ không tự thành ngày của lịch (chưa gõ ngày nào thì hỏi, bên dưới). Giờ thì chỉ khi lịch đã có giờ rồi
    const tonight = hit?.part && hit.value === today && !used.some(u => u?.type === 'time'); // "ydc tối nay bay": còn phải hỏi giờ
    if (inNote && ((seenWhen.has(type) && afterHit(i)) || (type === 'date' && afterService(i) && !tonight))) {
      (type === 'date' ? dayInNote : hourInNote).push({ ...hit, at: i, n, value: mai ? addDays(today, 1) : hit?.value ?? null });
      for (let k = i; k < i + n; k++) { used[k] = null; noted[k] = true; }
    }
    else if (!odd) seenWhen.add(type);
  }
  // Chỉ nói buổi: là giờ của lịch khi đứng cạnh giờ / ngày đã gõ ("10h mai tối"), hoặc ngay sau tên / số khách ("Lan tối ydc"). Chỗ khác là lời dặn
  const besideOf = (a, b) => { const [x, y] = a.at < b.at ? [a, b] : [b, a]; return at.slice(x.at + x.n, y.at).every(p => p.sep); }; // chỉ có dấu ngăn ở giữa
  const buoiOf = clock => clock.value.part || used.find(u => u?.type === 'date' && u.part && besideOf(u, clock))?.part;
  const sureHour = [used.find(u => u?.type === 'time')].some(u => u && !u.as && buoiOf(u)); // "7h tối": đã rõ, chữ buổi khác là lời dặn
  const withHour = (i) => { const h = used.find(u => u?.type === 'time'), [a, b] = h.at < i ? [h.at + h.n, i] : [i + 1, h.at]; return at.slice(a, b).every((p, k) => p.sep || used[a + k] || staffOver(a + k) || loneMai(a + k)); };
  for (let i = 0; i < w.length; i++) {
    if (used[i] || at[i].sep || noted[i] || badDay[i] || !partBefore(w[i]) || capital(i) || dayWords(w, i)) continue;
    if (sureHour) { noted[i] = true; continue; }
    if (i === 1 && named(0) && HONORIFIC.has(normalize(typed[0]))) continue;
    const j = at[i - 1]?.sep ? i - 2 : i - 1, first = at.findIndex((_, k) => named(k));
    const afterName = j < 0 || (named(j) && !opts.hasName && !used.some(u => u?.here) && at.slice(first, j + 1).every((_, k) => named(first + k) && !loneMai(first + k)));
    const hour = used.some(u => u?.type === 'time');
    if (isWhen(used[i - 1]) || isWhen(used[i + 1]) || loneMai(i - 1) || (hour && !plainWord(i - 1) && !plainWord(i + 1) && withHour(i)) || (!hour && (afterName || used[j]?.type === 'guests')) || (afterName && used[i + 1])) take(i, { n: 1, type: 'part', value: partBefore(w[i]) });
    else noted[i] = true;
  }
  // "5h 75", "5h 7": số lẻ ngay sau giờ mà không phải phút → cả cụm là giờ không hiểu. Con trỏ còn ở đó thì là đang gõ dở ("5h 2" → "5h 20", "5h 2ng")
  let bad = null;
  for (const hit of new Set(used.filter(u => u?.type === 'time' && !u.as))) {
    const k = hit.at + hit.n;
    if (!/^(\d+[hg]|giờ)$/i.test(typed[k - 1]) || !named(k) || inBadDay(k) || isOff(at[k]) || !/^\d{1,2}$/.test(typed[k])) continue;
    if (at[k].end === opts.caret && typed[k].length === 1) { used[k] = hit; hit.n++; hit.half = true; continue; }
    used.forEach((u, i) => { if (u === hit) used[i] = null; });
    bad ??= { from: hit.at, to: k };
  }
  // "5h kém" mà không nói kém mấy: không hiểu. Đang gõ tới đó thì chữ vẫn sáng (half), nhưng lưu lúc này thì phải hỏi giờ. "3h2" cũng vậy
  for (const hit of new Set(used.filter(u => u?.type === 'time' && !u.as))) {
    const k = hit.at + hit.n;
    if (/^\d{1,2}[hg][0-5]$/i.test(typed[k - 1]) && at[k - 1].end === opts.caret) hit.half = true;
    if (!/^(\d+[hg]|giờ)$/i.test(typed[k - 1]) || !named(k) || isOff(at[k]) || !isWord(typed[k], 'kém')) continue;
    if (opts.caret === line.length && k === at.length - 1) { used[k] = hit; hit.n++; hit.half = true; continue; }
    used.forEach((u, i) => { if (u === hit) used[i] = null; });
    bad ??= { from: hit.at, to: named(k + 1) && /^\d+$/.test(typed[k + 1]) ? k + 1 : k };
  }
  const here = used.some(u => u?.here);
  // Chữ liền sau tên nhân viên là một phần của tên khác ("Trang Anh"), trừ khi đang gõ dở một gõ tắt ("trang y" → "trang ydc")
  const becoming = i => opts.caret === line.length && at.slice(i).every((_, k) => named(i + k)) && canBecome(line.slice(at[i].start), codes);
  const blocked = i => named(i) && !becoming(i);
  let unclear = null;
  const doubted = i => !!opts.doubt && wordsAt(typed, i, opts.doubt) > 0; // khách vừa chọn lại, chữ này vẫn chưa rõ
  // Ở chỗ của nhân viên: đọc cả dãy tên ("Chi - Lý", "Chi/Lý", "Trang và Na", "Mị Na"). Tên nào sáng thì phải lưu, không thì hỏi
  const link = i => !!at[i] && !used[i] && /^([-–—+&/,]|và)$/i.test(at[i].raw);
  for (let i = 1; i < w.length; i++) {
    if (used[i] || at[i].sep || kept[i] || noted[i] || !placed(i) || doubted(i)) continue;
    const tight = typed[i].split(/[-–+&/]/).map(x => only(staff.filter(e => same(x, e.name))));
    if (tight.length > 1 && tight.every(Boolean)) {
      const team = [...new Set(tight.map(e => e.id))];
      take(i, { n: 1, type: 'staff', value: team[0], ...(team.length > 1 ? { team } : {}) });
      continue;
    }
    // full: mọi tên gõ ra; less: khi "Chi" đứng ngay trước một tên là "chị"
    const full = [], less = [];
    let pos = i;
    for (;;) {
      if (pos >= w.length || used[pos] || at[pos].sep) break;
      const next = HONORIFIC.has(normalize(typed[pos])) && !used[pos + 1] ? personAt(pos + 1) : null;
      const own = staff.find(e => lower(e.name) === lower(typed[pos]));
      const p = personAt(pos);
      if (next && own) {
        full.push({ id: own.id, at: pos, n: 1 }, { id: next.e.id, at: pos + 1, n: next.n });
        less.push({ id: next.e.id, at: pos, n: next.n + 1, titled: true });
        pos += next.n + 1;
      } else if (next || p) {
        if (!next && typed[pos] === 'mai' && !link(pos + 1) && !(pos > i && link(pos - 1))) break; // "5h mai trang": mai là ngày
        const one = next ? { id: next.e.id, at: pos, n: next.n + 1 } : { id: p.e.id, at: pos, n: p.n };
        full.push(one); less.push(one);
        pos += one.n;
      } else break;
      if (link(pos) && pos + 1 < w.length && !used[pos + 1] && (personAt(pos + 1) || (HONORIFIC.has(normalize(typed[pos + 1])) && personAt(pos + 2)))) pos++;
    }
    const again = full.findIndex((x, k) => full.slice(0, k).some(y => y.id === x.id)); // cùng một người: cắt dãy ở đó, phần sau đọc tiếp
    const list = again < 0 ? full : full.slice(0, again);
    if (!list.length) continue;
    const end = list.at(-1).at + list.at(-1).n;
    const alt = less.filter(x => x.at + x.n <= end);
    const ids = list.map(x => x.id);
    if (list.length > 1 && alt.length < list.length && !unclear) {
      unclear = { from: i, options: ['both', 'staff'], date: null, staffId: null, team: ids, alt: alt.map(x => x.id), titled: alt.filter(x => x.titled).map(x => x.id) };
      take(i, { n: end - i, type: 'unclear', vague: null });
    } else take(i, { n: end - i, type: 'staff', value: ids[0], ...(ids.length > 1 ? { team: ids } : {}) });
  }
  // "Lan Anh mai 5h", "Lan Anh trang 5h": Mai, Trang có thể là tên. "Lan Anh 5h mai" thì rõ, "Chị Mai 5h" cũng rõ (là tên khách)
  const wasSaid = type => used.some(u => u?.type === type);
  // "Lan mot 5h": "mốt" gõ không dấu, cũng có thể là tên
  const bareMot = i => (w[i] === 'mot' || (lower(w[i]) === 'mốt' && joined(i))) && i > 0 && !afterTitle(i) && guestAt(i) && !(afterService(i) && (plainWord(i - 1) || plainWord(i + 1))) && !isWord(w[i + 1], ...UNITS);
  for (let i = 0; i < w.length && !unclear; i++) {
    if (used[i] || at[i].sep || noted[i] || isOff(at[i])) continue;
    // "Mai 3h": viết hoa đầu dòng có khi là máy tự làm, nên có thể là ngày mai
    const alone = i === 0 && !opts.hasName && typed[0] === 'Mai' && !named(1) && !otherName(0, 1);
    const spot = alone || bareMot(i) || (doubted(i) && (i === 0 || !opts.hasName)) || (i === 0 ? opts.hasName && opts.title : afterTitle(i) && (named(i - 2) || (i === 1 && opts.hasName)));
    if (!spot) continue;
    const person = personAt(i);
    const day = isWord(w[i], 'mai') ? 1 : lower(w[i]) === 'mốt' || lower(w[i]) === 'mot' ? 2 : 0;
    const staffOk = person && free(i, person.n) && !blocked(i + person.n);
    const dayOk = day && !wasSaid('date');
    if (!staffOk && !dayOk) continue;
    const n = staffOk && !dayOk ? person.n : 1;
    unclear = { from: i, options: [...(dayOk ? ['date'] : []), ...(staffOk ? ['staff'] : [])], date: dayOk ? addDays(today, day) : null, staffId: staffOk ? person.e.id : null };
    take(i, { n, type: 'unclear', vague: null });
  }
  // "mai" cũng có thể là tên: chỉ là ngày mai khi còn tên khác (hoặc khách lạ), không viết hoa liền với tên ("Mai Linh"),
  // và không viết hoa khi có nhân viên tên Mai. Xét từ cuối lên: tên khách thường gõ trước
  for (let i = w.length - 1; i >= 0; i--) {
    if (used[i] || noted[i] || !isWord(w[i], 'mai') || afterTitle(i) || (capital(i) && (personAt(i) || named(i - 1) || (named(i + 1) && capital(i + 1))))) continue;
    if (otherName(i, 1) || here || opts.hasName || (typed[i] === 'mai' && !named(i - 1) && !named(i + 1))) take(i, { n: 1, type: 'date', value: addDays(today, 1) });
  }
  // Tên nhân viên: chỉ khi có chữ đã hiểu hoặc dấu phẩy ngăn với tên khách ("Lan 3h Trang", "Lan, Trang"), không đứng liền ("Lan Trang").
  // Cả dòng chỉ có một tên thì phải có gì đó đứng trước ("3h Trang"); "Trang 5h" là tên khách
  // "Chị Lan 3h chị Trang": Anh / Chị + nhân viên cũng tính, khi tên khách đã đứng trước và có gì đó ngăn
  for (let i = w.length - 1; i >= 0; i--) {
    if (used[i] || at[i].sep || noted[i]) continue;
    const person = personAt(i);
    if (afterTitle(i)) {
      if (person && free(i, person.n) && i > 1 && !named(i - 2) && !blocked(i + person.n) && (guestBefore(i - 1) || booked.includes(i - 2))) take(i - 1, { n: person.n + 1, type: 'staff', value: person.e.id });
      continue;
    }
    if (!person || !free(i, person.n) || named(i - 1) || blocked(i + person.n)) continue;
    if (i > 0 || otherName(i, person.n) || opts.hasName) take(i, { n: person.n, type: 'staff', value: person.e.id });
  }

  const asPerson = u => u?.type === 'staff' || (u?.type === 'unclear' && (!!unclear.team || !!unclear.staffId));
  if (booked.some(i => !asPerson(used[i + 1]))) return readTitle(text, services, staff, { ...opts, plainBook: true });

  // Một người không làm hai khách cùng lúc: lần gõ thứ hai phải hỏi
  let dup = null;
  const seenStaff = new Set(unclear?.team || []);
  for (const hit of [...new Set(used.filter(u => u?.type === 'staff'))].sort((a, b) => a.at - b.at)) {
    const ids = hit.team || [hit.value];
    if (!hit.as && ids.every(id => seenStaff.has(id))) { hit.type = 'dup'; dup ??= { from: hit.at, to: hit.at + hit.n - 1 }; }
    ids.forEach(id => seenStaff.add(id));
  }
  // Lần xét cuối trên dòng chữ gốc (code-review 26/12): chữ nào trông như ngày / giờ mà chưa hiểu thì phải hỏi, không lặng lẽ thành tên hay ghi chú.
  // Chữ dính nhau ("mai/mốt", "t7-cn", "26-27/12", "8-9h"), chữ sai ("31/2", "6h75"), số trống nối với ngày / giờ ("26 hoặc 27/12")
  const strange = []; // { at, n, type, values }
  const inBad = i => !!bad && i >= bad.from && i <= bad.to;
  const joiner = i => !!at[i] && !used[i] && /^(hoặc|hoac|hay|đến|den|tới|toi|và|va|[-–~,&+/])$/i.test(at[i].raw);
  const readParts = (words) => {
    const days = [], hours = [];
    for (let k = 0; k < words.length; k++) {
      const x = words[k], day = x === 'mai' ? { n: 1, value: addDays(today, 1) } : x === 'mot' ? { n: 1, value: addDays(today, 2) } : matchDate(words, k, today), hour = day ? null : matchTime(words, k);
      const next = /^\d{1,2}$/.test(x) && words[k + 1];
      if (day) { days.push(day); k += day.n - 1; } else if (hour) { hours.push(hour); k += hour.n - 1; }
      else if (/^\d{1,2}$/.test(x) && days.at(-1)?.exact) { const d = matchDate([`${x}/${Number(days.at(-1).value.slice(5, 7))}`], 0, today); if (d) days.push(d); }
      else if (next && /^\d{1,2}\/\d{1,2}$/.test(next)) { const d = matchDate([`${x}/${next.split('/')[1]}`], 0, today); if (d) days.push(d); }
      else if (next && /^\d{1,2}[hg]\d{0,2}$/i.test(next)) { const h = matchTime([`${x}h`], 0); if (h) hours.push(h); }
    }
    return { days, hours };
  };
  for (let i = 0; i < w.length; i++) {
    if (at[i]?.sep || !named(i) || noted[i] || kept[i] || inBadDay(i) || inBad(i) || isOff(at[i]) || strange.some(x => i >= x.at && i < x.at + x.n)) continue;
    const c = w[i], add = (type, values, from = i, to = i) => strange.push({ at: from, n: to - from + 1, type, values });
    const cut = /[-–~+&]/.test(c) ? c.split(/[-–~+&]/) : c.split('/');
    const measured = isWord(w[i + 1], ...UNITS, ...(/^\d/.test(w[i + 2] || '') ? [] : ['ngày']), 'tuần', 'tháng', 'năm', 'lần', 'tuổi', 'phút', 'tiếng', 'kg', 'cm');
    if (/^\d{1,2}([-.])(0?[1-9]|1[0-2])(\1(\d{2}|\d{4}))?$/.test(c)) { if (!measured) { const d = matchDate([c.replace(/[-.]/g, '/')], 0, today); add('date', d ? [{ ...d, bare: true }] : []); } continue; } // "28-12"
    if (cut.length > 1 && cut.every(Boolean)) {
      const head = isWord(w[i - 1], 'thứ', 'ngày', 'mùng', 'mồng') && named(i - 1) ? 1 : 0, tail = isWord(cut.at(-1), 'chủ', 'thứ', 'ngày', 'mùng') && named(i + 1) ? 1 : 0;
      const { days, hours } = readParts([...(head ? [w[i - 1]] : []), ...cut, ...(tail ? [w[i + 1]] : [])]);
      if (days.length) add('date', days, i - head, i + tail);
      if (hours.length) add('time', hours, i - (days.length ? 0 : head), i + tail);
      if (days.length || hours.length) continue;
    }
    // Còn sót chữ nào mang giờ ("cb17x5h", "x5:30") hoặc "mai3x" thì hỏi. "2hộp", "5gam", "Linh 2k3", "phòng7" thì không
    if (oddTime(c) || /\d{1,2}(h(?!([aeiou]|y(?![bcdghklmnpqrstvx]))[a-z]*$)|g(?![a-z])|:\d{2})/.test(normalize(c))) { add('time', []); continue; }
    if (/^(mai|mốt)\d/.test(c)) { add('date', [{ value: addDays(today, c.startsWith('mai') ? 1 : 2) }]); continue; }
    if (/^\d{1,2}\/\d{1,4}(\/\d{1,4})?$/.test(c) && !isWord(w[i + 1], ...UNITS)) { add('date', []); continue; } // "31/2"
    const link = k => joiner(k) && !/^(,|và|va)$/i.test(at[k].raw);
    if (c === 'nay') { if ((link(i + 1) && used[i + 2]?.type === 'date') || (link(i - 1) && used[i - 2]?.type === 'date')) add('date', [{ value: today }]); continue; } // "nay hoặc mai"
    if (!/^\d{1,2}$/.test(c)) continue;
    // "28 hoặc 29": hai số trống, sau đó không còn chữ thường ("2 hoặc 3 ly nước"). Chưa có giờ mà cả hai tới 12 thì có thể là giờ
    if (/^(hoặc|hoac|hay|-|–|~)$/i.test(at[i + 1]?.raw || '') && named(i + 2) && /^\d{1,2}$/.test(w[i + 2]) && !named(i + 3)) {
      const both = [c, w[i + 2]], hours = !used.some(u => u?.type === 'time') && both.every(x => Number(x) <= 12);
      both.forEach((x, k) => { const v = hours ? matchTime([`${x}h`], 0) : matchDate(['ngày', x], 0, today); add(hours ? 'time' : 'date', v ? [v] : [], i + k * 2, i + k * 2); });
      continue;
    }
    // "26 hoặc 27/12", "8 hay 9h", "5h hoặc 6"
    const near = joiner(i + 1) ? used[i + 2] : null, before = joiner(i - 1) && !/^(,|và|va)$/i.test(at[i - 1].raw) ? used[i - 2] : null;
    const mate = [near, before].find(u => isWhen(u) && !u.as && (u.type === 'time' || u.exact));
    if (!mate) continue;
    if (mate.type === 'time') { const h = matchTime([`${c}h`], 0); add('time', h ? [h] : []); }
    else { const d = matchDate([`${c}/${Number(mate.value.slice(5, 7))}`], 0, today); add('date', d ? [d] : []); }
  }
  const answered = type => used.some(u => u?.type === type && u.as);
  const isStrange = i => strange.some(x => i >= x.at && i < x.at + x.n);

  // Mỗi dòng một ngày, một giờ. Hai ngày hoặc hai giờ khác nhau, hay buổi đứng rời làm đổi giờ: hỏi, không tự chọn (chủ 26/12).
  // Đã gõ trước dịch vụ thì chữ trong lời dặn sau dịch vụ không cần hỏi ("Lan 5h mai ydc thứ 7 về quê")
  const inOrder = list => [...new Set(list)].sort((a, b) => a.at - b.at);
  for (const x of strange) if (x.type === 'date' && x.values.length === 1 && used.some(u => u?.type === 'date' && u.value === x.values[0].value) && at.slice(x.at, x.at + x.n).every((_, k) => named(x.at + k))) take(x.at, { ...x.values[0], n: x.n, type: 'date' }); // "mai 26-12": cùng ngày
  const open = type => (answered(type) ? [] : strange.filter(x => x.type === type && !used[x.at]).flatMap(x => (x.values.length ? x.values : [{ value: null }]).map(v => ({ ...v, at: x.at, n: x.n, must: true }))));
  const typedHours = inOrder(used.filter(u => u?.type === 'time'));
  const theHour = typedHours.find(h => h.as) || typedHours[0] || null;
  const spanOf = (from, to) => ({ start: at[from].start, end: at[to].end });
  const firstName = at.findIndex((_, i) => named(i) && !HONORIFIC.has(normalize(typed[i])));
  // Chữ không được chọn thì ở lại lời dặn cùng các chữ thường liền nó; tên khách thì không đụng tới
  const leave = (list, keep = []) => {
    const out = [], done = new Set(), stop = i => keep.some(x => i >= x.at && i < x.at + x.n);
    for (const x of list) {
      if (done.has(x.at)) continue;
      let from = x.at, to = x.at + x.n - 1;
      const part = i => used[i]?.type === 'part' && !(theHour && besideOf(used[i], theHour)); // buổi đi theo ngày không được chọn
      const more = i => at[i] && !done.has(i) && !stop(i) && ((named(i) && !kept[i] && !inBadDay(i)) || part(i) || list.some(y => i >= y.at && i < y.at + y.n));
      if (opts.hasName || (firstName >= 0 && firstName < from) || (here && svc >= 0 && svc < from)) while (more(to + 1)) to++;
      let k = from; while (more(k - 1)) k--;
      if (opts.hasName || (here && svc >= 0 && svc < k) || (firstName >= 0 && firstName < k && !at.slice(firstName, k).every((_, j) => named(firstName + j) && !isStrange(firstName + j)))) from = k;
      for (let i = from; i <= to; i++) done.add(i);
      out.push({ ...spanOf(from, to), as: { type: 'note' } });
    }
    return out;
  };
  const quiet = (list, x) => list.includes(x) && svc >= 0 && x.at > svc;
  // Ngày
  const typedDays = inOrder(used.filter(u => u?.type === 'date'));
  let theDay = typedDays.find(d => d.as) || typedDays[0] || null;
  // "thứ 7 ngày 2/1": cùng một ngày, nói hai cách
  const pair = theDay && typedDays.find(d => d !== theDay && theDay.weekday && d.exact && besideOf(theDay, d) && weekday(d.value) === weekday(theDay.value));
  const sameDay = pair ? theDay : null;
  if (pair) theDay = pair;
  const settledDay = theDay && svc >= 0 && Math.min(theDay.at, sameDay?.at ?? theDay.at) < svc;
  const oddDays = open('date'), manyDays = theDay ? oddDays : oddDays.filter(d => d.value && !d.bare); // chưa có ngày nào mà chỉ có "31/2", "28-12": oddDate mở lịch
  const days = inOrder([...typedDays, ...dayInNote, ...manyDays]).filter(d => d !== sameDay && !kept[d.at] && !(theDay && !d.value && !d.must) && !(settledDay && quiet(dayInNote, d)));
  const dayValues = [...new Set(days.map(d => d.value))];
  let dayAsk = null;
  if (!answered('date') && (theDay ? dayValues.length > 1 : days.length)) {
    const doubt = theDay ? days.find(d => d.value !== theDay.value) : days[0], last = days.at(-1);
    dayAsk = { ...spanOf(doubt.show ?? doubt.at, doubt.at + doubt.n - 1), typed: !!theDay || manyDays.length > 0, word: '', typing: last.at + last.n === at.length && at.at(-1).end === opts.caret,
      rest: leave(days.filter(d => d !== theDay)),
      options: dayValues.filter(Boolean).slice(0, 3).map((value) => {
        const d = days.find(x => x.value === value);
        return { value, off: [{ ...spanOf(d.at, d.at + d.n - 1), as: { type: 'date', value, ...(d.part ? { part: d.part } : {}), ...(d.was ? { was: d.was } : {}) } }, ...leave(days.filter(x => x.value !== value && x.at !== d.at), [d])] };
      }) };
    const own = dayAsk.rest.find(r => r.start <= dayAsk.start && r.end >= dayAsk.end) || dayAsk;
    dayAsk.word = line.slice(Math.min(own.start, dayAsk.start), own.end);
  }
  // Giờ
  const parts = inOrder([...used.filter(u => u?.type === 'part' || (u?.type === 'date' && u.part && u.value === theDay?.value)), ...meals]);
  // "tối mai ydc 10h", "10h mai tối": giữa giờ và buổi chỉ có chữ đã hiểu → đọc chung, 10 giờ tối. Buổi còn đi tiếp thành lời dặn ("tối về sớm") thì hỏi
  const clean = (a, b) => { const [x, y] = a.at < b.at ? [a, b] : [b, a]; return at.slice(x.at + x.n, y.at).every((p, k) => p.sep || (used[x.at + x.n + k] && !['note', 'unclear'].includes(used[x.at + x.n + k].type))); };
  const together = (p, h) => p.type !== undefined && (besideOf(p, h) || (clean(p, h) && (p.type === 'date' || !plainWord(p.at + p.n))));
  const ownPart = h => h.value.part || parts.filter(p => together(p, h)).map(p => p.part || p.value)[0];
  const hourPart = theHour && ownPart(theHour); // tính lúc này, trước khi chữ lạ được đánh dấu bên dưới
  // "sáng mai chiều mai 3h", "tối mai 10h sáng": hai buổi khác nhau cho một giờ cũng hỏi
  const away = theHour && !theHour.as ? parts.filter(p => !hourPart || (p.type === 'date' && p.part !== hourPart)) : [];
  const ownHour = theHour && !theHour.as && parts.length > 0; // buổi nào đi với giờ thì đã tính ở ownPart, buổi khác không đổi giờ
  let timeAsk = null;
  // Chưa có giờ nào mà gõ "5 hoặc 6": cả hai là lựa chọn. Một chữ không hiểu ("8-9h", "6h75") thì mở màn chọn giờ (odd)
  const pairHours = theHour ? [] : open('time').filter(x => x.value), manyHours = new Set(pairHours.map(x => x.at)).size > 1 ? pairHours : [];
  const oddHours = theHour ? open('time') : manyHours, mainHour = theHour || manyHours[0];
  if (mainHour && !answered('time') && !mainHour.half) {
    const onDay = theDay?.value ?? opts.viewDate ?? today;
    const clockAt = value => resolveTime(value, { ...opts, isToday: onDay === today });
    const hours = [...typedHours, ...oddHours, ...hourInNote.filter(x => !(svc >= 0 && mainHour.at < svc && x.at > svc))].sort((a, b) => a.at - b.at);
    const lonely = away.filter(p => p.type === 'part'); // chữ trong "ăn tối" thì ở nguyên chỗ
    const ways = [];
    for (const h of hours) {
      if (!h.value) continue;
      const part = ownPart(h);
      const say = typeof part === 'string' && PART_KINDS.has(part) ? part : undefined;
      const add = (value, n, used2 = []) => { const time = clockAt(value); if (!ways.some(x => x.value === time)) ways.push({ value: time, off: [{ ...spanOf(h.at, h.at + n - 1), as: { type: 'time', value: exactTime(time) } }, ...leave([...hours.filter(x => x.at !== h.at), ...lonely.filter(p => !used2.includes(p)), ...(n < h.n ? [{ at: h.at + n, n: h.n - n }] : [])], [{ at: h.at, n }])] }); };
      add({ ...h.value, part: say }, h.n);
      if (h === theHour) for (const p of away) add({ ...h.value, part: p.part || p.value }, h.n, [p]);
      if (h.loose && at.some((p, k) => k >= h.at + h.n && named(k) && !isOff(p))) add({ ...h.value, m: 0, part: say }, h.loose);
    }
    const mark = oddHours.find(x => !x.value) || mainHour;
    if (ways.length > 1 || oddHours.some(x => !x.value)) timeAsk = { ...spanOf(mark.at, mark.at + mark.n - 1), word: line.slice(at[mark.at].start, at[mark.at + mark.n - 1].end), typing: at.at(-1).end === opts.caret, options: ways.slice(0, 4), rest: leave([...hours.filter(x => x !== theHour), ...lonely], theHour ? [theHour] : []) };
  }
  const partsLeft = ownHour ? away.filter(p => p.type === 'part') : [];
  // Chữ lạ sau giờ / số khách: tên khách là cụm chữ đầu tiên, cụm sau nó mà bị gõ tắt ngăn ra thì chưa biết là gì
  let stray = null;
  const later = []; // cụm chữ lạ sau cụm đang hỏi: đổi khách cũng không được làm mất
  const phone = opts.hasName ? null : digitRun(at.map(p => ({ text: p.core, sep: p.sep })), i => !used[i] && (!isOff(at[i]) || i === told) && !kept[i] && !inBadDay(i) && !isStrange(i) && (!noted[i] || isPhoneWord(typed[i]) || (isPhoneWord(typed[i - 1]) && !afterService(i))));
  let number = null; // số chưa rõ là số điện thoại, giờ hay ngày: phải hỏi
  if (!opts.hasName) {
    const inPhone = i => !!phone && i >= phone.from && i <= phone.to;
    const lost = i => named(i) && !kept[i] && !(bad && i >= bad.from && i <= bad.to) && !inBadDay(i) && !isStrange(i) && (noted[i] || (!dayWords(w, i) && !dayWords(w, i - 1) && !(dayWords(w, i - 2) === 3)));
    let seen = false, cut = false;
    for (let i = 0; i < w.length; i++) {
      if (used[i]) { if (used[i].type !== 'note' && used[i].type !== 'unclear') cut = true; continue; }
      if (!named(i)) continue;
      // "1712 5h Lan": số đứng đầu chưa phải là tên, tên có thể ở sau giờ
      if (!seen && inPhone(i)) { const next = w.findIndex((_, k) => k > phone.to && named(k)); cut = false; seen = next > phone.to + 1 && !HONORIFIC.has(normalize(typed[next])) && !/^\p{Lu}/u.test(typed[next]); continue; }
      if (!seen && here && afterService(i) && !HONORIFIC.has(normalize(typed[i])) && !afterTitle(i)) { seen = true; cut = true; } // "kl ydc phòng tối": khách lạ, chữ sau dịch vụ phải hỏi
      if (!seen) { cut = false; seen = !HONORIFIC.has(normalize(typed[i])); continue; }
      if (!cut) continue;
      if (!lost(i)) continue;
      let to = i; while (lost(to + 1)) to++;
      if (stray) { later.push(spanOf(i, to)); i = to; continue; }
      // Đang gõ dở: con trỏ ngay sau chữ, hoặc sau dấu cách của một mã nhiều chữ ("ttbc da mat")
      const part = [0, 1, 2, 3].some(k => i - k >= 0 && canBecome(line.slice(at[i - k].start).split('+').at(-1).trimStart(), codes));
      stray = { from: i, to, typing: at[to].end === opts.caret || (opts.caret === line.length && part) };
      i = to;
    }
    if (phone && told !== phone.from) {
      const word = k => (k >= 0 && named(k) && isPhoneWord(typed[k]) ? k : k + 1), first = word(phone.from - 1);
      const inStray = stray && stray.from <= phone.to && stray.to >= phone.from, only = inStray && stray.from >= first && stray.to === phone.to;
      const near = (k, step) => { while (at[k] && !used[k] && at[k].sep) k += step; return at[k] && named(k) && /^\p{L}/u.test(typed[k]); };
      const dashed = !at.slice(0, first).some(p => !p.sep) && /^\s*[-–—]\s*\S/.test(line.slice(at[phone.to].end));
      const nameBefore = at.some((_, k) => k < first && named(k) && !HONORIFIC.has(normalize(typed[k])));
      const sure = first <= phone.from - 1 || dashed || (!inStray && (near(first - 1, -1) || (near(phone.to + 1, 1) && !nameBefore)));
      const ways = sure || (inStray && !only) ? null : numberWays(phone.digits, { time: !theHour && !odds(open('time')), date: !theDay && !odds(oddDays), today, at: value => resolveTime(value, { ...opts, isToday: (theDay?.value ?? opts.viewDate ?? today) === today }), opts });
      if (ways) { number = ways; stray = { from: first, to: phone.to, typing: at[phone.to].end === opts.caret }; } else if (only) stray = null;
      if (inStray && !only) phone.lost = true; // "Lan 5h 386 phòng 2": hỏi cả cụm như trước
    } else if (phone && stray && stray.from >= phone.from - 1 && stray.to <= phone.to) stray = null;
    if (stray && !stray.typing) take(stray.from, { n: stray.to - stray.from + 1, type: 'stray' });
  }
  const hits = [...new Set(used.filter(Boolean))].sort((a, b) => a.at - b.at);
  const counted = hits.some(h => h.type === 'guests' && !h.lone);
  // Một dòng một ngày, một giờ: chữ gõ trước. Chữ gõ sau không tự thay (chủ 26/12), chỗ khác nhau thì đã hỏi ở dayAsk / timeAsk
  const said = hits.filter(h => !(h.lone && counted) && !(h.type === 'date' && h !== theDay) && !(h.type === 'time' && h !== theHour) && !(h.type === 'part' && partsLeft.includes(h)));
  const chips = mergeChips([], said.filter(h => !['unclear', 'note', 'stray', 'dup', 'part'].includes(h.type)).flatMap(h => (h.type === 'service' ? h.value.map(value => ({ ...h, value })) : [h])).map(({ n, at: i, type, value, part, was }) => ({ type, value: type === 'time' && !value.part && ownHour ? { ...value, part: hourPart, own: true } : value, ...(part ? { part } : {}), ...(was ? { was } : {}), text: typed.slice(i, i + n).join(' ') })));
  const marks = hits.map(h => ({ type: h.type, value: h.value, start: h.span ? h.span[0] : at[h.at].start, end: h.span ? h.span[1] : at[h.at + h.n - 1].end, ...(booked.includes(h.at - 1) ? { lead: at[h.at - 1].start } : {}), ...(h.type === 'service' && h.count ? { count: h.count } : {}),
    ...(h.vague || h.either || (h.type === 'date' && dayAsk) || (['time', 'part'].includes(h.type) && timeAsk) || ['unclear', 'stray', 'dup'].includes(h.type) ? { vague: true } : {}), ...(h.as || (h.type === 'date' && !dayAsk) || h.type === 'staff' ? { as: h.as || { type: h.type, value: h.value, ...(h.part ? { part: h.part } : {}), ...(h.was ? { was: h.was } : {}), ...(h.team ? { team: h.team } : {}) } } : {}), old: h.type === 'guests' && said.includes(h) && said.findLast(x => x.type === h.type) !== h }));
  const looks = at.findIndex((p, i) => named(i) && !noted[i] && !isOff(p) && (bad?.from === i || strange.some(x => x.at === i && x.type === 'time') || (/^\d+$/.test(p.core) && isWord(w[i + 1], 'giờ'))));
  const wrong = bad && bad.from <= looks ? bad : { from: looks, to: /^\d+$/.test(typed[looks]) ? looks + 1 : looks };
  const clock = theHour;
  const odd = clock?.half ? { start: at[clock.at].start, end: at[clock.at + clock.n - 1].end, typing: true } : looks < 0 || clock || timeAsk ? null
    : { start: at[wrong.from].start, end: at[wrong.to].end, typing: at[looks].end === opts.caret && /^\d{1,2}(:\d?|h\d\d\p{L}+)$/iu.test(typed[looks]) };
  // Giống ngày mà không có thật ("31/2"), khi chưa có ngày nào khác: cũng báo ra để hỏi
  // "tuần sau" thì hỏi cả khi đã có "thứ 7": không tự tính là thứ 7 nào
  const phrase = at.findIndex((_, i) => named(i) && !noted[i] && !(dayAsk && isStrange(i)) && named(i + 1) && (dayWords(w, i) || badDay[i]));
  const day = phrase >= 0 ? phrase : said.some(h => h.type === 'date') || dayAsk?.typed ? -1 : at.findIndex((_, i) => named(i) && strange.some(x => x.at === i && x.type === 'date'));
  const dayEnd = phrase >= 0 ? day + (badDay[day] || dayWords(w, day)) - 1 : day < 0 ? day : day + strange.find(x => x.at === day).n - 1;
  const oddDate = day < 0 ? null : { start: at[day].start, end: at[dayEnd].end, typing: (at[day].end === opts.caret && /(\/(0|\d{3})|[-.]\d+)$/.test(typed[day])) || (phrase < 0 && named(day + 1) && becoming(day)) };
  const mixed = said.find(h => h.vague);
  const vague = mixed ? (({ options, word, at: from, code }) => { const start = at[mixed.at + word].start + from; const last = mixed.at + word + code.split(' ').length - 1; const own = code.split(' ').at(-1).length; return { options, start, end: code.includes(' ') ? at[last].start + own : start + own }; })(mixed.vague) : null;
  const crowd = said.findLast(h => h.type === 'guests' && !h.lone);
  const either = crowd?.either ? { options: crowd.either, start: at[crowd.at].start, end: at[crowd.at + crowd.n - 1].end } : null;
  const crew = [...new Set(said.filter(h => h.type === 'staff').flatMap(h => h.team || [h.value]))]; // nhân viên nào sáng thì lưu người đó
  const lots = said.filter(h => h.type === 'service' && h.count);
  const partHit = said.findLast(h => h.type === 'part' || (h.type === 'date' && h.part)), buoi = said.findLast(h => h.type === 'part')?.value;
  const values = quickValues(chips, { ...opts, part: buoi });
  const needTime = !values.time && (!!buoi || said.some(h => h.type === 'date' && h.part)); // nói buổi mà không nói giờ: phải hỏi, không tự lấy "bây giờ"
  const people = crowd?.value ?? null;
  const shared = lots.length ? shareServices(lots, said.filter(h => h.type === 'service' && !h.count).flatMap(h => h.value), people) : { perGuest: null, crowd: null };
  const inName = i => (!odd || i < wrong.from || i > wrong.to) && (i < day || i > dayEnd) && used[i]?.type !== 'unclear' && !isStrange(i) && !(stray && i >= stray.from && i <= stray.to);
  const nameOf = keep => at.filter((_, i) => (named(i) || used[i]?.type === 'unclear' || used[i]?.type === 'stray') && keep(i)).map(p => p.name).join(' ');
  return { name: nameOf(() => true), guest: nameOf(inName),
    phone: phone && !number && !phone.lost ? { digits: phone.digits, start: at[phone.from].start, end: at[phone.to].end, name: nameWords(at.map(p => p.name), i => named(i) && inName(i) && (i < phone.from || i > phone.to)) } : null,
    stray: stray && { start: at[stray.from].start, end: at[stray.to].end, typing: stray.typing, ...(number ? { number } : {}) }, later, dup: dup && { start: at[dup.from].start, end: at[dup.to].end }, odd, oddDate, vague, either, unclear: unclear && { options: unclear.options, date: unclear.date, staffId: unclear.staffId, ...(unclear.team ? { team: unclear.team, alt: unclear.alt, titled: unclear.titled } : {}), start: at[unclear.from].start, end: at[unclear.from + used[unclear.from].n - 1].end }, counted: lots.length > 0, team: crew.length > 1 ? crew : null, note: notes.join(', '), extra: '', linked: false, here, dayAsk, timeAsk, needTime, partFrom: (needTime && PART_FROM[normalize(typed[partHit.at])]) || null, ...values, ...shared, ...(crew.length ? { staffId: crew[0] } : {}), chips, marks, lists: { today, services: real, staff } };
}

// "C Thuỷ" → "Chị Thuỷ", "A. Bảo" → "Anh Bảo" (chủ 26/12): chỉ một chữ C / A đầu tên, có tên theo sau. Phần còn lại giữ như đã gõ
// Số điện thoại gõ trước tên thì giữ nguyên ở trước: "1712 c Liên" → "1712 Chị Liên"
export const fullTitle = name => name.replace(/^((?:\+?\d[\d.-]*\s+)*)([ca])(?:\.\s*|\s+)(?=\p{L})/iu, (_, digits, x) => digits + (x.toLowerCase() === 'c' ? 'Chị ' : 'Anh '));
// Tìm khách có hồ sơ: cả hai cách ghi, để không tạo một người hai lần
export const bothTitles = (name) => {
  const full = fullTitle(name), rest = /^(chị|chi|anh)\s+(?=\p{L})/iu.exec(full);
  return rest ? [full, `${/^a/i.test(full) ? 'A' : 'C'} ${full.slice(rest[0].length)}`] : [full];
};

export function parseQuickTitle(text, services, staff, opts) {
  const { name, guests, date, time, serviceIds, staffId, chips } = readTitle(text, services, staff, opts);
  return { name, guests, date, time, serviceIds, staffId, chips };
}

// Ngày và giờ đứng cạnh nhau: vẽ thành một viên, bên dưới vẫn là hai thứ riêng
export const pillsOf = (marks, text) => marks.reduce((list, m) => {
  const last = list.at(-1);
  const pair = last && [last.marks.at(-1).type, m.type].sort().join() === 'date,time' && !text.slice(last.end, m.start).trim() && !!last.marks.at(-1).old === !!m.old;
  return pair ? [...list.slice(0, -1), { start: last.start, end: m.end, marks: [...last.marks, m] }] : [...list, { start: m.start, end: m.end, marks: [m] }];
}, []);

// Câu mẫu lần lượt hiện trong ô trống (chủ chọn 25/12, sửa 28/12)
export const EXAMPLES = ['Tạo lịch mới', 'Anh Thành 2ng 5h30', 'Chị Linda mai 3h', '2kl cb17'];

// "Bây giờ" = mốc 5 phút tới, tính theo phút (14:45:59 vẫn là 14:45), không qua nửa đêm
export const nowMark = minutes => Math.min(Math.ceil(minutes / 5) * 5, 23 * 60 + 55);

// Số khách sẽ lưu là "Đã tới": khách lạ (kl) cho lúc này, đã có dịch vụ và nhân viên. Nhân viên đã chọn chỉ làm cho khách đầu
export const arrivedGuests = ({ here, date, today, time, now, serviceIds = [], staffId }) => (
  here && date === today && (!time || toMin(time) <= nowMark(now)) && serviceIds.length > 0 && staffId ? 1 : 0);

// ---- Sửa chữ trong ô khi chọn ở các dòng bên dưới ----
// Thay chữ đầu tiên của loại đó, bỏ các chữ cùng loại còn lại; chưa có thì thêm vào cuối. word rỗng = bỏ
export function withWord(text, marks, type, word) {
  const own = marks.filter(m => m.type === type);
  let out = text;
  for (const m of [...own].reverse()) {
    const put = m === own[0] ? word : '', from = m.lead ?? m.start; // bỏ nhân viên thì bỏ cả chữ "book" đứng trước
    out = put ? out.slice(0, m.start) + put + out.slice(m.end) : (out.slice(0, from).trimEnd() + ' ' + out.slice(m.end).trimStart()).trim().replace(/(\S) ([,;.])/g, (s, a, b, i) => (i + 1 === out.slice(0, from).trimEnd().length ? a + b : s));
  }
  return own.length || !word ? out : `${out.trimEnd()} ${word}`.trimStart();
}

// Giờ đã chọn 'HH:MM' → { h, m, part } đọc lại vẫn đúng giờ đó
export const exactTime = (time) => { const [h, m] = time.split(':').map(Number); return { h: h || 12, m, ...(h === 0 ? { part: 'am' } : h === 12 ? { part: 'noon' } : h < 12 ? { part: 'am' } : {}) }; };
export const shortDate = (value, today) => `${Number(value.slice(8))}/${Number(value.slice(5, 7))}${value.slice(0, 4) === today.slice(0, 4) ? '' : `/${value.slice(0, 4)}`}`;
export const shortTime = (value) => { const [h, m] = value.split(':').map(Number); return `${h % 12 || 12}h${m ? pad(m) : ''}`; };
// Các chữ còn giữ khi đổi khách: chữ đã hiểu (trừ chữ bị thay), và cả chữ giống ngày / giờ mà chưa hiểu, để vẫn hỏi chứ không mất
// off: nghĩa đã hiểu của ngày và nhân viên đi theo, để đứng sau tên khác vẫn hiểu như cũ
export function keptParts(text, r, skip = []) {
  const list = [...r.marks.filter(m => !m.old && !skip.includes(m.type) && m.type !== 'stray'), r.odd, r.oddDate, r.stray, ...(r.later || [])].filter((m, i, all) => m && !all.slice(0, i).some(x => x && x.start < m.end && m.start < x.end)).sort((a, b) => a.start - b.start);
  let out = '';
  const off = [];
  for (const m of list) {
    if (out) out += ' ';
    if (m.as) off.push({ start: out.length, end: out.length + m.end - m.start, as: m.as });
    out += text.slice(m.start, m.end);
  }
  return { text: out, off };
}
export const keptWords = (text, r, skip) => keptParts(text, r, skip).text;
const DAY_PARTS = ['sáng', 'trưa', 'chiều', 'tối'];
function wordsFor(type, value, { today, services, staff }) {
  if (type === 'time') {
    const [h, m] = value.split(':').map(Number);
    const mm = m ? pad(m) : '';
    const short = shortTime(value);
    return [short, `${h}h${mm}`, ...DAY_PARTS.map(x => `${short} ${x}`)];
  }
  if (type === 'date') {
    const near = [['hôm nay'], ['mai', 'ngày mai'], ['ngày mốt']].find((_, i) => addDays(today, i) === value) || [];
    const short = `${Number(value.slice(8))}/${Number(value.slice(5, 7))}`;
    return [...near, short, `${short}/${value.slice(0, 4)}`];
  }
  if (type === 'staff') { const name = staff.find(e => e.id === value)?.name; return name ? [name, lower(name)] : []; }
  const list = value.map(id => services.find(s => s.id === id)).filter(Boolean);
  return [list.map(s => clearCode(services, s.id)).join(' '), list.map(s => s.name).join(' ')];
}
const FIELD = { time: 'time', date: 'date', staff: 'staffId', service: 'serviceIds' };
/** Dòng chữ mới sau khi chọn value, đã đọc lại ra đúng value và không đụng tới tên khách; null = không viết được bằng chữ. read(text) → readTitle */
export function pickWord(text, type, value, read) {
  const was = read(text);
  const words = wordsFor(type, value, was.lists);
  if (type === 'service' && was.counted) words.push(...words.map(x => `${was.guests}ng ${x}`)); // "2ydc" → "2ng yvn": giữ số khách
  for (const word of words) {
    const next = withWord(text, was.marks, type, word);
    const r = read(next);
    if (JSON.stringify(r[FIELD[type]]) === JSON.stringify(value) && !r.perGuest && !r.vague && r.name === was.name && r.extra === was.extra && r.guests === was.guests) return next;
  }
  // Ngay sau tên khách thì ngăn bằng dấu phẩy, không thì đọc thành tên khách
  if (type === 'staff' && was.name && !/,\s*$/.test(text)) return pickWord(`${withWord(text, was.marks, type, '').trimEnd()},`, type, value, read);
  return null;
}

// Vị trí hai dòng chữ khác nhau: số ký tự (hoặc phần tử) giống nhau ở đầu và ở cuối
function sameEnds(a, b) {
  const max = Math.min(a.length, b.length);
  let head = 0, tail = 0;
  while (head < max && a[head] === b[head]) head++;
  while (tail < max - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { head, tail };
}
// Chữ đã tắt đi theo dòng chữ khi gõ ở chỗ khác; sửa chính nó thì nó được đọc lại như thường
export function moveOff(off, before, after) {
  if (!off.length || before === after) return off;
  const { head, tail } = sameEnds(before, after);
  const d = after.length - before.length;
  const word = /[\p{L}\p{N}:]/u, stuck = (was, now) => word.test(now || ' ') && !word.test(was || ' '); // chữ mới gõ dính vào nó. "mai5h" vốn dính sẵn thì không sao
  return off.map(r => [r, r.end <= head ? r : r.start >= before.length - tail ? { ...r, start: r.start + d, end: r.end + d } : null])
    .filter(([was, r]) => r && !stuck(before[was.start - 1], after[r.start - 1]) && !stuck(before[was.end], after[r.end])).map(([, r]) => r); // dấu câu sát bên thì không sao
}
export const tokens = text => text.match(/\s+|\S+/g) || [];
// Mỗi mảnh chữ giữ mã riêng qua các lần gõ, để hiệu ứng nền chạy đúng chữ của nó
export function keepIds({ list, ids, next }, text) {
  const now = tokens(text);
  const { head, tail } = sameEnds(list, now);
  const middle = ids.slice(head, ids.length - tail);
  let n = next;
  return { list: now, ids: now.map((_, i) => (i < head ? ids[i] : i >= now.length - tail ? ids[i - now.length + ids.length] : middle[i - head] ?? n++)), next: n };
}

// Ô tiêu đề khi đã chọn khách có hồ sơ (name): phần gõ thêm sau tên; null = chính tên đó đã bị sửa (kể cả chữ dính vào đuôi) → không còn là khách đã chọn
export const afterPicked = (text, name) => {
  const rest = text.trimStart().startsWith(name) ? text.trimStart().slice(name.length) : null;
  return rest === null || /^\p{L}/u.test(rest) ? null : rest.trim();
};

// Gõ lại cùng loại → thay cái cũ; dịch vụ thì cộng thêm, không trùng
export const mergeChips = (old, added) => added.reduce((list, c) => [
  ...list.filter(x => x.type !== c.type || (c.type === 'service' && x.value !== c.value)), c
], old);

export function quickValues(chips, opts = {}) {
  const get = type => chips.find(c => c.type === type);
  const date = get('date')?.value ?? null;
  const t = get('time')?.value;
  const onDay = date ?? opts.viewDate ?? opts.today;
  return {
    guests: get('guests')?.value ?? null,
    date,
    dateWas: get('date')?.was ?? null,
    time: t ? resolveTime({ ...t, part: t.own ? t.part : t.part || get('date')?.part || opts.part }, { ...opts, isToday: onDay === opts.today }) : null,
    serviceIds: chips.filter(c => c.type === 'service').map(c => c.value),
    staffId: get('staff')?.value ?? null
  };
}
