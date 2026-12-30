// Một lịch mang hai tên: tên đang hiện (tên riêng, không có thì tên hồ sơ) và tên hồ sơ khách mà lịch vẫn gắn (chủ 30/12).
// Chat tìm theo cả hai, nhưng không bao giờ tự sửa / hủy / check-in một lịch khi còn lịch khác cũng khớp: phải hỏi.
const bare = (s) => String(s || '').normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ').replace(/^(chị|anh|c\.|a\.)\s+/, '').trim();
const shown = (b) => b?.temporary_name || b?.customers?.name || '';
const profile = (b) => b?.customers?.name || '';
const targetOf = (b) => b.group_booking_id || b.id; // cả nhóm là một chỗ để chọn
const targetsOf = (rows) => [...new Set(rows.map(targetOf))];

/** "Lan (khách Chị Mai)": hai tên khác nhau thì nêu cả hai để phân biệt */
const bothNames = (b) => (b.temporary_name && profile(b) && bare(b.temporary_name) !== bare(profile(b)) ? `${b.temporary_name} (khách ${profile(b)})` : shown(b));

/**
 * → { rows, exact }. exact = false: model phải liệt kê và hỏi lại.
 * Có lịch HIỆN đúng tên đó: lấy các lịch đó, thêm lịch chỉ khớp tên hồ sơ (trừ khách cùng nhóm với người hiện đúng tên).
 * Không lịch nào hiện đúng: mọi lịch có tên nào chứa chữ đó.
 */
function findByName(rows, name) {
  const wanted = bare(name);
  const shows = rows.filter(b => bare(shown(b)) === wanted);
  if (shows.length) {
    const groups = new Set(shows.map(b => b.group_booking_id).filter(Boolean));
    const found = rows.filter(b => shows.includes(b) || (bare(profile(b)) === wanted && !groups.has(b.group_booking_id)));
    return { rows: found, exact: found.length === shows.length };
  }
  const found = rows.filter(b => [shown(b), profile(b)].some(n => bare(n).includes(wanted)));
  return { rows: found, exact: targetsOf(found).length === 1 && found.every(b => bare(profile(b)) === wanted) };
}

const fits = (hint, name) => { const n = bare(name); return !!n && (n.includes(hint) || hint.includes(n)); };

/**
 * Tên trong lệnh gốc không phải của lịch này → { error }, null = được.
 * Khớp tên hồ sơ cũng được, trừ khi trong nhóm có khách khác đang hiện đúng tên đó (group = các khách cùng nhóm).
 */
function nameMismatch(hintRaw, booking, verb, { group = [], own = booking?.temporary_name } = {}) {
  const hint = bare(hintRaw);
  if (!hint || !bare(own) || fits(hint, own)) return null;
  if (fits(hint, profile(booking)) && !group.some(g => g.id !== booking.id && fits(hint, shown(g)))) return null;
  return {
    error: `Tên khách không khớp: lịch hẹn này thuộc về "${own}", không phải "${hintRaw}". Vui lòng gọi lại search_bookings để xác nhận đúng lịch trước khi ${verb}.`
  };
}

// Giờ người dùng nói ("3h", "15:30", "3h rưỡi") → [{ h: 0..11, m }]; không phân biệt sáng / chiều.
// Số sau các chữ này là giờ mới, độ dài hay độ trễ ("tới 4h", "trễ 1 giờ", "gói 2 giờ"), không phải giờ của lịch.
const NOT_ITS_TIME = 'trễ|muộn|sớm|thêm|bớt|gói|trong|tới|đến|sang|qua|về|thành|lùi|dời|chuyển|đổi|kéo dài|còn';
const TIME = new RegExp(`(?<!\\d)(?<!(?<!\\p{L})(?:${NOT_ITS_TIME})(?:\\s+(?:lúc|khoảng|lại))?\\s*)(\\d{1,2})\\s*(?:giờ|h|g|:)\\s*(\\d{2}|rưỡi)?(?![\\d\\p{L}])`, 'gu');
const timesIn = (text) => [...text.matchAll(TIME)].map(m => ({ h: m[1] % 12, m: m[2] === 'rưỡi' ? 30 : Number(m[2] || 0) }));
const sameTime = (b, t) => { const [h, m] = String(b.start_time || '').split(':').map(Number); return h % 12 === t.h && m === t.m; };
const wordOf = (word, flags) => new RegExp(`(?<!\\p{L})${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, flags);

// Tên nhân viên chỉ tính khi nói rõ là nhân viên ("của Nhung", "nv Nhung"): tên người còn trùng tên khách, và "mai" còn là ngày mai
const saysStaff = (text, staff) => !!staff && new RegExp(`(?<!\\p{L})(?:của|nhân viên|nv|ktv|thợ)\\s+(?:(?:nhân viên|nv|ktv|thợ|bạn|em|chị|anh)\\s+)?${wordOf(staff, 'u').source.replace('(?<!\\p{L})', '')}`, 'u').test(text);

/**
 * Model quên gửi tên khách: lấy từ chính câu lệnh, khi trong đó có đủ tên của một khách trong ngày. Có tên của lịch đang chọn thì lấy tên đó
 * ("hủy Lan và Trang"). Không có tên ai → ''. except = tên mới khách sẽ mang, không phải tên để tìm.
 */
function nameInCommand({ booking, rows, text, except }) {
  const said = String(text || '').normalize('NFC').toLowerCase().replace(/(?<!\p{L})(ngày|sáng|trưa|chiều|tối|đêm|hôm)\s+mai(?!\p{L})/gu, ' ');
  const heard = (b) => [shown(b), profile(b)].map(bare).filter(n => n && n !== bare(except) && wordOf(n, 'u').test(said));
  const all = [...new Set(rows.flatMap(heard))].sort((a, b) => b.length - a.length);
  const names = all.filter((n, i) => !all.slice(0, i).some(longer => wordOf(n, 'u').test(longer))); // "Mai Anh" thì không tính thêm "Mai"
  return heard(booking).find(n => names.includes(n)) || names[0] || '';
}

/**
 * Lịch model chọn có chắc là lịch người dùng nói không: có lịch khác cùng ngày cũng khớp tên (hoặc chỉ lịch khác khớp),
 * mà lời người dùng (giờ, nhân viên) không chỉ rõ là lịch này → danh sách để hỏi. Chắc, hay không lịch nào khớp tên → null.
 * @param rows     các lịch cùng ngày + chi nhánh, kèm tên khách / nhân viên
 * @param text     câu lệnh của người dùng
 * @param newTimes giờ mới trong lệnh dời lịch; newStaff = lệnh có đổi nhân viên: không phải thứ để nhận ra lịch
 */
function otherFits({ booking, rows, hint, text, newTimes = [], newStaff = false }) {
  if (!bare(hint)) return null;
  const found = findByName(rows, hint).rows;
  if (!found.length) return null;
  const mine = found.some(b => b.id === booking.id);
  let left = targetsOf(found).map(t => found.filter(b => targetOf(b) === t));
  if (mine && left.length < 2) return null;
  const said = String(text || '').normalize('NFC').toLowerCase().replace(wordOf(bare(hint), 'gu'), ' ');
  const times = timesIn(said).filter(t => !newTimes.some(n => n && sameTime({ start_time: n }, t)));
  const narrow = (test) => { const some = left.filter(g => g.some(test)); if (some.length) left = some; };
  if (times.length) narrow(b => times.some(t => sameTime(b, t)));
  if (!newStaff) narrow(b => saysStaff(said, bare(b.employees?.name)));
  if (mine && left.length === 1 && targetOf(left[0][0]) === targetOf(booking)) return null;
  return targetsOf(found).map(t => found.filter(b => targetOf(b) === t)).map(([b, ...rest]) => ({
    booking_id: b.id, ids: [b, ...rest].map(r => r.id), name: bothNames(b), therapist: b.employees?.name || 'Chưa xếp NV',
    start_time: String(b.start_time).slice(0, 5), service: b.services?.name || null
  }));
}

module.exports = { findByName, nameMismatch, bothNames, otherFits, nameInCommand, plainName: bare };
