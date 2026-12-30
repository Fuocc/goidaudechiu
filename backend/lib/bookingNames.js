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

// Giờ người dùng nói ("3h", "15:30", "3 giờ 15") → [{ h: 0..11, m }]; không phân biệt sáng / chiều
const timesIn = (text) => [...text.matchAll(/(?<![\d])(\d{1,2})\s*(?:giờ|h|g|:)\s*(\d{2})?(?!\d)/g)].map(m => ({ h: m[1] % 12, m: Number(m[2] || 0) }));
const sameTime = (b, t) => { const [h, m] = String(b.start_time || '').split(':').map(Number); return h % 12 === t.h && m === t.m; };
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const says = (text, word) => !!word && new RegExp(`(?<!\\p{L})${escaped(word)}(?!\\p{L})`, 'u').test(text);

/**
 * Còn lịch khác cùng ngày cũng khớp tên trong lệnh, và lời người dùng (giờ, nhân viên) không chỉ rõ là lịch này → danh sách để hỏi.
 * @param rows    các lịch cùng ngày + chi nhánh, kèm tên khách / nhân viên
 * @param text    câu lệnh của người dùng
 * @param newTime giờ mới trong lệnh dời lịch: không phải giờ để nhận ra lịch
 */
function otherFits({ booking, rows, hint, text, newTime }) {
  if (!bare(hint)) return null;
  const found = findByName(rows, hint).rows;
  if (!found.some(b => b.id === booking.id)) return null;
  let left = targetsOf(found).map(t => found.filter(b => targetOf(b) === t));
  if (left.length < 2) return null;
  const said = String(text || '').normalize('NFC').toLowerCase().replace(bare(hint), ' ');
  const times = timesIn(said).filter(t => !newTime || !sameTime({ start_time: newTime }, t));
  const narrow = (test) => { const some = left.filter(g => g.some(test)); if (some.length) left = some; };
  if (times.length) narrow(b => times.some(t => sameTime(b, t)));
  narrow(b => says(said, bare(b.employees?.name)));
  if (left.length === 1 && targetOf(left[0][0]) === targetOf(booking)) return null;
  return targetsOf(found).map(t => found.find(b => targetOf(b) === t)).map(b => ({
    booking_id: b.id, name: bothNames(b), therapist: b.employees?.name || 'Chưa xếp NV',
    start_time: String(b.start_time).slice(0, 5), service: b.services?.name || null
  }));
}

module.exports = { findByName, nameMismatch, bothNames, otherFits };
