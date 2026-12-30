// Một lịch mang hai tên: tên riêng của lịch (đang hiện) và tên hồ sơ khách mà lịch vẫn gắn (chủ 30/12).
// Chat tìm và đối chiếu theo cả hai, vì người dùng có thể nói tên nào cũng đúng.
const bare = (s) => String(s || '').normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ').replace(/^(chị|anh|c\.|a\.)\s+/, '').trim();
const namesOf = (b) => [b?.temporary_name, b?.customers?.name].map(bare).filter(Boolean);

/** Lịch khớp tên: có lịch khớp đúng (tên nào cũng được) thì chỉ lấy những lịch đó, không thì lấy lịch chứa tên → { rows, exact } */
function findByName(rows, name) {
  const wanted = bare(name);
  const same = rows.filter(b => namesOf(b).includes(wanted));
  return same.length ? { rows: same, exact: true } : { rows: rows.filter(b => namesOf(b).some(n => n.includes(wanted))), exact: false };
}

/** Tránh sửa / check-in / hủy nhầm khách: tên trong lệnh gốc không phải của lịch này → { error }, null = được. shown = tên để đối chiếu; saved = tên hồ sơ, khớp cũng được */
function nameMismatch(hintRaw, shown, verb, saved) {
  const hint = bare(hintRaw), actual = bare(shown), profile = bare(saved);
  const fits = (n) => n.includes(hint) || hint.includes(n);
  if (!hint || !actual || fits(actual) || (profile && fits(profile))) return null;
  return {
    error: `Tên khách không khớp: lịch hẹn này thuộc về "${shown}", không phải "${hintRaw}". Vui lòng gọi lại search_bookings để xác nhận đúng lịch trước khi ${verb}.`
  };
}

module.exports = { findByName, nameMismatch };
