// Gõ tắt ngay trên dòng tên của "Chỉnh lịch" ("Chị Huỳnh 0361 yvn yvv"), cùng một cách đọc với "Lịch mới" (home/quickTitle.js).
// Logic thuần, không đụng trang. Luật: docs/booking-rules.md › "Quick add codes in the name line"
import { clearCode, HONORIFIC, moveOff, readTitle, shareServices } from '../home/quickTitle.js';
import { isPhoneWord, isWalkIn, newPhone } from './phoneMatch.js';
import { initialServiceIds, isPlaceholder, normalize, sameList, serviceLookup, summarize } from './serviceList.js';

const NAME = { type: 'name' };
const wordsOf = text => [...text.matchAll(/\S+/g)].map(m => ({ word: m[0], start: m.index, end: m.index + m[0].length }));

// Các chữ của tên đang lưu còn nằm trong dòng: không bao giờ được đọc như gõ tắt (dãy chung dài nhất, ưu tiên chữ đứng trước)
export function savedWords(text, base) {
  const now = wordsOf(text), old = wordsOf(base);
  const len = now.map(() => []).concat([[]]);
  for (let i = now.length; i >= 0; i--) {
    for (let k = old.length; k >= 0; k--) len[i][k] = i === now.length || k === old.length ? 0 : now[i].word === old[k].word ? len[i + 1][k + 1] + 1 : Math.max(len[i + 1][k], len[i][k + 1]);
  }
  const out = [];
  for (let i = 0, k = 0; i < now.length && k < old.length;) {
    if (now[i].word === old[k].word) { out.push({ start: now[i].start, end: now[i].end, as: NAME }); i++; k++; }
    else if (len[i + 1][k] >= len[i][k + 1]) i++; else k++;
  }
  return out;
}

const blank = (text, spans) => spans.reduce((s, m) => s.slice(0, m.start) + ' '.repeat(m.end - m.start) + s.slice(m.end), text);
// Các chữ còn sót (rest = dòng đã xóa trắng phần đã hiểu). Chữ liền nhau là một cụm: "thứ 7"
function leftover(rest, text) {
  const words = wordsOf(rest).map(({ word, start }) => {
    const lead = /^[^\p{L}\p{N}]*/u.exec(word)[0].length, core = word.slice(lead).replace(/[^\p{L}\p{N}]+$/u, '');
    return { start: start + lead, end: start + lead + core.length, word: core };
  }).filter(x => x.word && !isPhoneWord(x.word));
  return words.reduce((list, x) => {
    const last = list.at(-1);
    return last && !text.slice(last.end, x.start).trim() ? [...list.slice(0, -1), { start: last.start, end: x.end, word: text.slice(last.start, x.end) }] : [...list, x];
  }, []);
}

// Bỏ các đoạn đã hiểu ra khỏi dòng, kèm dấu phẩy và khoảng trắng thừa quanh nó
function cut(text, spans) {
  if (!spans.length) return text.trim();
  let out = text;
  for (const m of [...spans].sort((a, b) => b.start - a.start)) out = `${out.slice(0, m.start).trimEnd()} ${out.slice(m.end).trimStart()}`;
  return out.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/\s+(?=[,;])/g, '').replace(/([,;])(?:\s*[,;])+/g, '$1').replace(/^[\s,;]+|[\s,;+\-–—/&]+$/g, '');
}

// Lịch chưa có tên khách: chữ gõ vào là tên
const nameless = name => !name.trim() || normalize(name).trim() === 'khach' || isWalkIn(name);

// Tên đang lưu còn nguyên ở đầu dòng, chữ mới chỉ gõ thêm phía sau → đoạn của tên, không thì null. "Huỳnh-Lan", "Huỳnhh" là sửa chính cái tên
const literal = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function nameAhead(text, saved) {
  const m = new RegExp(`^\\s*(${wordsOf(saved).map(w => literal(w.word)).join('\\s+')})(?=[\\s.,;(+])`, 'u').exec(text);
  return m && { start: m[0].length - m[1].length, end: m[0].length, as: NAME };
}

/**
 * linked = lịch đã gắn khách: chữ gõ thêm sau tên không tự đổi tên hồ sơ, và đọc như chữ sau khách đã chọn ở "Lịch mới".
 * saved = tên đang lưu. base = phần của dòng không đọc như gõ tắt, thường là tên đang lưu ('' khi đã xóa hết tên cũ rồi gõ lại); off = chữ đã bấm để tắt hoặc đã trả lời; caret = chỗ con trỏ khi đang gõ, bỏ trống khi đã gõ xong.
 * guests = số khách của Lịch nhóm: mã không kèm số là của mọi khách, "1ydc 1yvn" chia theo thứ tự khách như "Lịch mới" (chủ 31/12), nhân viên cũng theo thứ tự khách.
 * share = câu trả lời khi số phần không khớp số khách: 'all', 'order', hoặc số thứ tự của một khách.
 * → { ids, time, staffId: phần đã rõ, lit [{ start, end, vague }]: chữ sáng trong ô, rest: tên khách sẽ lưu (còn cả số điện thoại),
 *     extra [{ start, end, word }]: chữ không hiểu đứng cùng mã hoặc số: không lưu vào tên; changed: tên cũng bị sửa trong dòng đó; hold = tên giữ như đang lưu,
 *     typed: chữ còn thấy trong ô lúc đang lưu. Khác rest khi tên cũng bị sửa: tên vừa gõ đứng yên, không trở về tên cũ,
 *     phone { digits, name, start, end }: số để tìm khách,
 *     fills [{ type, value }]: từng mã đã rõ điền vào đâu, theo thứ tự trên dòng,
 *     each [{ ids, staffId, own }]: phần của từng khách, chỉ khi có guests; null = chưa rõ chia thế nào; own = phần riêng của khách đó, không phải ai cũng có,
 *     growing: đoạn cuối có thể là mã đang gõ dở, ask: chỗ phải hỏi (chỉ khi đã gõ xong), hoặc null }
 */
export function readCodes({ text, base = '', saved = base, linked = false, services = [], staff = [], off = [], caret, guests, share, ...clock }) {
  const ahead = linked && !nameless(saved) ? nameAhead(text, saved) : null;
  const kept = [...(ahead ? [ahead] : []), ...savedWords(text, base).filter(s => !off.some(o => o.start < s.end && s.start < o.end)), ...off];
  const r = readTitle(text, services, staff, { ...clock, off: kept, caret, ...(ahead ? { customer: text.slice(ahead.start, ahead.end) } : {}) });
  const typing = caret !== undefined;
  const codes = services.filter(s => s.is_active !== false && !isPlaceholder(s)).flatMap(s => (s.shortcodes || []).map(c => normalize(c).trim()));
  const longer = from => { const t = normalize(text.slice(from)); return codes.some(c => c !== t.trim() && c.startsWith(t)); };
  // Xong = đã có dấu cách hoặc chữ khác theo sau, và không thể gõ tiếp thành mã dài hơn
  const done = m => !typing || (m.end < text.length && !(m === r.marks.at(-1) && !text.slice(m.end).trim() && m.type === 'service' && longer(m.start)));
  const person = m => staff.filter(e => normalize(e.name) === normalize(text.slice(m.start, m.end)));
  const team = guests && r.team?.length <= guests ? null : r.team; // Lịch nhóm: đủ khách cho từng người thì khỏi hỏi
  const mine = r.marks.filter(m => (m.type === 'service' && (!m.count || guests)) || m.type === 'time' || m.type === 'staff' || m.type === 'dup' || (m.type === 'part' && r.time));

  // Chỗ chưa rõ: hỏi, theo thứ tự trên dòng
  const maybe = r.marks.filter(m => (m.type === 'date' && person(m).length === 1) || (m.type === 'unclear' && (r.unclear?.staffId || r.unclear?.team)) || (m.type === 'staff' && team));
  const people = m => (m.type === 'date' ? person(m).map(e => e.id) : m.type === 'unclear' ? r.unclear.team || [r.unclear.staffId] : team);
  // "Chị Huỳnh chị Nhung": hỏi cả cụm "chị Nhung", để chữ "chị" không sót lại
  const titled = (m) => { const t = ahead && /(\p{L}+)\s+$/u.exec(text.slice(ahead.end, m.start)); return t && HONORIFIC.has(normalize(t[1])) ? ahead.end + t.index : m.start; };
  const nameOf = id => staff.find(e => e.id === id)?.name || '';
  const hours = r.marks.filter(m => m.type === 'time' || m.type === 'part');
  const asks = typing ? [] : [
    ...(r.vague && mine.some(m => m.start <= r.vague.start && m.end >= r.vague.end) ? [{ kind: 'service', start: r.vague.start, end: r.vague.end, options: r.vague.options.map(id => ({ key: id, label: services.find(s => s.id === id)?.name || '' })) }] : []),
    ...(r.timeAsk && hours.length ? [{ kind: 'time', start: hours[0].start, end: hours.at(-1).end, spans: hours, options: r.timeAsk.options.map(o => ({ key: o.value, span: o.off[0] })) }] : []),
    ...maybe.map(m => ({ kind: 'staff', start: m.lead ?? titled(m), end: m.end, options: people(m).map(id => ({ key: id, label: nameOf(id) })) }))
  ].sort((a, b) => a.start - b.start);
  const sure = mine.filter(m => done(m) && !(m.type === 'staff' && team));
  const has = type => sure.some(m => m.type === type);
  // Lịch nhóm: phần của từng khách
  const served = sure.filter(m => m.type === 'service'), lots = guests ? served.filter(m => m.count) : [], loose = served.filter(m => !m.count).flatMap(m => m.value);
  const parts = lots.reduce((n, m) => n + m.count, 0), split = lots.length ? shareServices(lots, loose, guests) : null;
  const uneven = !!split && (parts > guests || (parts < guests && !loose.length)); // số phần không khớp số khách
  if (uneven && share === undefined && !typing) asks.push({ kind: 'share', start: lots[0].start, end: lots.at(-1).end, parts, options: [] });
  const crew = has('staff') ? r.team || [r.staffId] : [];
  const every = [...new Set(served.flatMap(m => m.value))];
  const partOf = i => (!split || share === 'all' ? every : uneven && typeof share === 'number' ? (i === share ? every : []) : (split.perGuest ? split.perGuest[i] : split.serviceIds) || []);
  const shared = !!split && share !== 'all' && (!!split.perGuest || (uneven && typeof share === 'number')); // chia cho từng khách, không phải ai cũng như ai
  const each = !guests || (uneven && share === undefined) ? null : Array.from({ length: guests }, (_, i) => ({ ids: partOf(i), staffId: crew[i] || null, ...(crew[i] || (shared && partOf(i).length) ? { own: true } : {}) }));
  const ask = asks[0] ? { ...asks[0], word: text.slice(asks[0].start, asks[0].end) } : null;

  const lit = [...mine, ...maybe.filter(m => !mine.includes(m))].map(m => ({ start: m.start, end: m.end, vague: !!m.vague || maybe.includes(m) })).sort((a, b) => a.start - b.start);
  const tail = typing && caret === text.length ? /\S+$/.exec(text) : null;
  const growing = tail && longer(tail.index) && !kept.some(k => k.end > tail.index) ? { start: tail.index, end: text.length } : null;
  const cuts = mine.filter(m => m.type !== 'staff' || !team).map(m => ({ start: m.lead ?? m.start, end: m.end }));

  // Có mã hoặc số trong dòng thì chữ thừa không đụng tới tên đang lưu: gõ sai một mã không được đổi tên khách
  const old = ahead ? [ahead] : savedWords(text, saved), changed = !ahead && old.length !== wordsOf(saved).length;
  const typed = newPhone(blank(text, [...lit, ...(growing ? [growing] : [])]), saved);
  const keepsName = (mine.length > 0 || !!typed || !!ahead) && !nameless(saved);
  const chosen = changed ? [] : off.filter(o => o.as?.type === 'name'); // tên bị sửa trong dòng này thì cả tên lẫn chữ thêm đều không lưu
  const extra = keepsName ? leftover(blank(text, [...lit, ...cuts, ...old, ...chosen, ...(typed ? [typed] : []), ...(tail ? [{ start: tail.index, end: text.length }] : [])]), text) : [];
  const rest = !keepsName ? cut(text, cuts)
    : changed || !(typed || chosen.length) ? [saved, ...(typed ? [text.slice(typed.start, typed.end)] : [])].join(' ')
      : cut(text, [...cuts, ...extra]);
  return {
    ids: [...new Set(sure.filter(m => m.type === 'service').flatMap(m => m.value))],
    time: has('time') && !r.timeAsk ? r.time : null,
    staffId: has('staff') ? r.staffId : null,
    lit, each,
    rest, extra, changed, growing,
    bare: cut(text, cuts), // cả dòng trừ các mã đã hiểu
    typed: changed && keepsName ? cut(text, cuts) || rest : rest,
    hold: keepsName && (extra.length > 0 || changed || (!!ahead && !typing && !typed && !chosen.length)), // chỉ thêm dấu câu ("Chị Huỳnh. ") cũng không đổi tên
    phone: typed && keepsName && !changed ? { ...typed, name: saved } : typed,
    fills: sure.filter(m => ['service', 'time', 'staff'].includes(m.type)).sort((a, b) => a.start - b.start).map(m => ({ type: m.type, value: m.type === 'service' ? [m.value].flat() : m.type === 'time' ? r.time : r.staffId })),
    ask
  };
}

/** Trả lời một câu hỏi → { text, off } để đọc lại. key: lựa chọn; 'drop' = bỏ chữ đó khỏi dòng; 'name' = là tên khách */
export function answerAsk({ text, off, ask, key, services }) {
  const put = (from, to, word) => { const next = text.slice(0, from) + word + text.slice(to); return { text: next, off: moveOff(off, text, next) }; };
  if (key === 'name') return { text, off: [...off, { start: ask.start, end: ask.end, as: NAME }] };
  if (key === 'drop' && ask.kind === 'service') { // "ydc+tbc" bỏ "tbc" thì bỏ luôn dấu cộng nối với nó
    const from = ask.start - (/\s*\+\s*$/.exec(text.slice(0, ask.start))?.[0].length || 0);
    return put(from, ask.end + (from === ask.start ? /^\s*\+\s*/.exec(text.slice(ask.end))?.[0].length || 0 : 0), '');
  }
  if (ask.kind === 'service') return put(ask.start, ask.end, clearCode(services, key));
  if (ask.kind === 'staff') return { text, off: [...off, { start: ask.start, end: ask.end, as: { type: 'staff', value: key } }] };
  // Giờ: giữ đúng giờ đã chọn ở chỗ của nó, các chữ giờ khác bỏ khỏi dòng
  const span = ask.options.find(o => o.key === key)?.span;
  let line = { text, off: span ? [...off, span] : off };
  for (const m of [...ask.spans].sort((a, b) => b.start - a.start)) {
    if (span && m.start < span.end && span.start < m.end) continue;
    const next = line.text.slice(0, m.start) + line.text.slice(m.end);
    line = { text: next, off: moveOff(line.off, line.text, next) };
  }
  return line;
}

const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const hhmm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; // như calculateEndTime
/** Phần đặt lịch đang sửa + mã đã đọc → phần đặt lịch mới; không đổi gì thì trả lại đúng edit */
export function applyCodes(edit, { ids, time, staffId }, { lookup, staff }) {
  const own = edit.service_ids || [];
  const real = own.filter(id => !isPlaceholder(lookup(id)));
  const all = ids.length ? [...real, ...ids.filter(id => !real.includes(id))] : own;
  const start = time || edit.start_time;
  const more = !sameList(all, own), moved = start !== edit.start_time, other = !!staffId && staffId !== edit.employee_id;
  if (!more && !moved && !other) return edit;
  const minutes = (more && summarize(all, lookup).minutes) || toMin(edit.end_time) - toMin(edit.start_time);
  return {
    ...edit,
    ...(more ? { service_ids: all, service_id: all[0], service_search: lookup(all[0])?.name || '' } : {}),
    ...(more || moved ? { start_time: start, end_time: hhmm(toMin(start) + minutes) } : {}),
    ...(other ? { employee_id: staffId, employee_search: staff.find(e => e.id === staffId)?.name || '' } : {})
  };
}

/** Một lịch + mã của khách đó → lịch như sau khi lưu (Lịch nhóm: hiện trước trong lúc gõ, và phần sẽ gửi đi); không đổi gì thì trả lại đúng lịch cũ */
export function withCodes(b, codes, { services, staff }) {
  const t = x => String(x || '').slice(0, 5);
  const was = { service_ids: initialServiceIds(b), start_time: t(b.start_time), end_time: t(b.end_time), employee_id: b.employee_id || b.employees?.id || '' };
  const now = applyCodes(was, codes, { lookup: serviceLookup(services, b), staff });
  if (now === was) return b;
  return {
    ...b, start_time: now.start_time, end_time: now.end_time,
    ...(now.service_ids === was.service_ids ? {} : { service_id: now.service_ids[0], service_list: now.service_ids.map(id => (b.service_list || []).find(s => s.service_id === id) || { service_id: id }) }),
    ...(now.employee_id === was.employee_id ? {} : { employee_id: now.employee_id, employees: staff.find(e => e.id === now.employee_id) || null })
  };
}
// Khách còn nhận mã gõ ở Lịch nhóm: đã hủy hay đã xong thì giữ nguyên
export const openGuests = (members = []) => members.filter(b => !['cancelled', 'completed'].includes(b.status));

// Câu báo cho các chữ không hiểu. Chỉ xóa bớt tên thì không có chữ nào để kể
export const extraText = ({ extra, changed }) => (extra.length ? `Không hiểu ${extra.map(x => `"${x.word}"`).join(', ')}` : changed ? 'Chưa đổi tên khách' : '');
