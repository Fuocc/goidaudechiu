// Tự lưu trên màn Chỉnh lịch (điện thoại): câu thông báo sau khi lưu và dữ liệu cho nút "Hoàn tác".
import { savedPayload } from './contactSave.js';
import { initialServiceIds, sameList, changeLines } from './serviceList.js';
import { editChangeLines, dateLabel, hm12, range12 } from './editBooking.js';

const hhmm = t => String(t || '').slice(0, 5);
const serviceIds = b => (b.service_ids?.length ? b.service_ids : initialServiceIds(b));
const employeeOf = b => b.employee_id || b.employees?.id || null;
const customerOf = b => b.customer_id || b.customers?.id || null;

// Phần đặt lịch (dịch vụ, chi nhánh, ngày giờ, nhân viên) có khác nhau không
export function placementDiffers(a, b) {
  return !sameList(serviceIds(a), serviceIds(b)) ||
    (a.branch_id || a.branches?.id) !== (b.branch_id || b.branches?.id) ||
    a.booking_date !== b.booking_date ||
    hhmm(a.start_time) !== hhmm(b.start_time) ||
    hhmm(a.end_time) !== hhmm(b.end_time) ||
    employeeOf(a) !== employeeOf(b);
}

// "Hoàn tác" một lần tự lưu: before = lịch trước khi lưu, after = sau khi lưu, current = lịch đang lưu bây giờ.
// Chỉ trả lại những phần lần lưu đó đã đổi; phần lưu sau đó (VD ghi chú) giữ theo current.
// scope: phạm vi đã dùng khi lưu (cả nhóm / chỉ khách này). Trả null khi không có gì để hoàn tác.
export function undoPayload(before, after, current, { scope } = {}) {
  // Chỉ hoàn tác ghi chú / khách đặt → không gửi giờ, dịch vụ, nhân viên (như lúc lưu, contactSave)
  const moved = placementDiffers(before, after);
  const p = moved ? savedPayload(current) : {};
  let changed = false;

  if (moved) {
    const old = savedPayload(before);
    const ids = initialServiceIds(before);
    p.service_id = ids[0] || old.service_id;
    // Lần lưu đó đổi dịch vụ thì luôn gửi danh sách cũ: màn có thể chưa tải lại nên current còn đúng danh sách cũ,
    // chỉ so với current thì giờ kết thúc về cũ mà dịch vụ ở lại
    if (!sameList(ids, serviceIds(after)) || !sameList(ids, serviceIds(current))) p.service_ids = ids;
    Object.assign(p, {
      branch_id: old.branch_id, booking_date: old.booking_date,
      start_time: old.start_time, end_time: old.end_time,
      // Lần lưu đó không đổi nhân viên → không gửi: máy khác vừa đổi thì giữ. App tự xếp thì hoàn tác xong vẫn là tự xếp (#52)
      ...(employeeOf(before) !== employeeOf(after) ? { employee_id: employeeOf(before), employee_picked: before.employee_picked === true } : {})
    });
    changed = true;
  }

  if ((before.notes || '') !== (after.notes || '')) {
    p.notes = before.notes || '';
    changed = true;
  }

  const relinked = customerOf(before) !== customerOf(after);
  // Chỉ đổi tên, mà lịch đã sang khách khác từ lúc đó: tên cũ không phải của người kia, không trả lại
  const renamed = (before.temporary_name || null) !== (after.temporary_name || null) && customerOf(current) === customerOf(after);
  if (relinked || renamed) {
    p.customer_id = customerOf(before);
    p.temporary_name = before.temporary_name || null;
    changed = true;
  }

  if (!changed) return null;
  return scope ? { ...p, scope } : p;
}

// Phần đặt lịch máy chủ vừa lưu (trả lời của PUT) chép lên lịch đang có trên máy; ghi chú và khách tự lưu riêng nên giữ bản trên máy
const PLACEMENT = ['status', 'booking_date', 'start_time', 'end_time', 'branch_id', 'branches', 'employee_id', 'employees', 'employee_picked',
  'service_id', 'services', 'service_list', 'bed_id', 'beds', 'total_price'];
export function placementOnto(booking, saved) {
  if (saved?.id !== booking.id || !saved.start_time) return booking;
  return { ...booking, ...Object.fromEntries(PLACEMENT.filter(k => k in saved).map(k => [k, saved[k]])) };
}

// Nhân viên trước và sau lần lưu này theo máy chủ (saved = trả lời của PUT, có oldBooking), không theo bản trên màn:
// máy khác đã đổi trước đó thì không phải là phần lần lưu này đổi (không kể trong thông báo, không hoàn tác)
export function savedChange(before, after, saved) {
  const was = saved?.oldBooking;
  if (!was || !('employee_id' in was)) return { before, after };
  const old = was.employee_id || null;
  return {
    before: { ...before, employee_id: old, employees: null, employee_picked: was.employee_picked === true },
    after: { ...after, employee_id: saved.employee_id || null, employees: null }
  };
}

// Một dòng gõ "0361 yvn yvv" thành hai lần lưu (phần đặt lịch, rồi khách) → một thông báo, một "Hoàn tác" trả lại cả hai.
// placed = { before, after, scope, text, already }; contact = { before, fields, scope, rows, text, already }. Chỉ một bên lưu được, hoặc một bên đã lưu từ trước → null
const contactOf = ({ customer_id, customers, temporary_name }) => ({ customer_id: customer_id || customers?.id || null, customers: customers || null, temporary_name: temporary_name || null });
export const joinText = (placed, contact) => `${contact.text}, ${placed.text.charAt(0).toLowerCase()}${placed.text.slice(1)}`;
// Mã gõ ở Lịch nhóm: texts = câu báo của từng khách đã lưu, total = số khách của nhóm, kể cả đã xong và đã hủy.
// refused = tên khách đã chọn không lưu; stuck = các khách này chưa trả lại được sau "Chọn giờ khác"; missed = câu nói các khách vừa xong hay vừa hủy
export const guestsToast = (texts, names, total, { refused = [], stuck = false, missed = '' } = {}) => {
  const text = texts.length === 1 && (total > 1 || missed) ? `${texts[0]} cho ${names[0]}`
    : texts.every(t => t === texts[0]) ? `${texts[0]} cho ${texts.length === total && !missed ? 'cả nhóm' : `${texts.length} khách`}` : `Đã lưu thay đổi cho ${texts.length} khách`;
  const all = stuck ? `Chưa trả lại được ${names.join(', ')}: ${text}` : refused.length ? `${text}, trừ ${refused.join(', ')}` : text;
  return missed ? `${all}. ${missed}` : all;
};
// Gửi lại dòng vừa đứt giữa chừng: first, next = kết quả hai lần lưu ({ done, total, refused }) → một câu báo, một "Hoàn tác" cho cả hai
export const againGuests = (first, next) => {
  const now = next?.done || [], refused = next?.refused || [], missed = next?.missed || '', { total } = first;
  const done = [...first.done.filter(x => !now.some(y => y.before.id === x.before.id)), ...now];
  return { done, total, refused, missed, guests: done.filter(x => !x.already), text: guestsToast(done.map(x => x.text), done.map(x => x.name), total, { refused, missed }) };
};
export function joinSaves(placed, contact) {
  if (!placed || !contact || placed.already || contact.already) return null;
  return {
    text: joinText(placed, contact),
    before: { ...placed.before, ...contactOf(contact.before) },
    after: { ...placed.after, ...contact.fields },
    scope: placed.scope || contact.scope,
    was: { kind: 'contact', rows: contact.rows }
  };
}
// Bản lần lưu dịch vụ để lại (seenBase) chưa có khách vừa gắn sau đó: ghi khách đó vào, để máy chủ không tưởng là máy khác đổi
export const undoBase = (left, after) => { const { customer_id, temporary_name } = contactOf(after); return { ...left, customer_id, temporary_name }; };

// Câu thông báo sau khi tự lưu phần đặt lịch. before = lịch đã lưu; after = lịch (hoặc ô đang sửa) vừa lưu.
export function placementToast(before, after, { lookup = () => null, employeeName = () => '' } = {}) {
  const svc = changeLines(initialServiceIds(before), serviceIds(after), lookup);
  // Bỏ hết dịch vụ → Giữ chỗ: chỉ báo một câu, không kể từng dịch vụ đã bỏ
  const serviceLines = svc.some(l => l.kind === 'placeholder') ? svc.filter(l => l.kind === 'placeholder') : svc;
  const lines = editChangeLines(
    { booking_date: before.booking_date, start_time: before.start_time, employee_id: employeeOf(before) || '' },
    { booking_date: after.booking_date, start_time: after.start_time, employee_id: employeeOf(after) || '' },
    { serviceLines, employeeName }
  );
  const moved = before.booking_date !== after.booking_date;
  // Đổi ngày: gộp ngày và giờ thành một câu
  const timeLead = `Đổi ${hm12(before.start_time)} sang`;
  const rest = moved ? lines.filter(l => l.lead !== 'Đổi ngày sang' && l.lead !== timeLead) : lines;
  const all = moved ? [{ lead: 'Dời lịch sang', value: dateLabel(after.booking_date, after.start_time) }, ...rest] : rest;
  if (all.length === 0) return 'Đã lưu thay đổi';
  if (all.length > 1) return `Đã lưu ${all.length} thay đổi`;
  // Đổi thứ tự: dịch vụ chạy từ trên xuống, nên chỉ báo thành công, không kể lại danh sách
  if (all[0].lead.startsWith('Đổi thứ tự dịch vụ')) return 'Đổi thứ tự dịch vụ thành công';
  const { lead, value } = all[0];
  return `Đã ${lead.charAt(0).toLowerCase()}${lead.slice(1)} ${value}`.trim();
}
// Câu báo sau khi hoàn tác một lần lưu cả nhóm. result = trả lời của POST /bookings/undo: skipped = các khách đã được sửa
// sau lần lưu nên giữ nguyên; clashes = về giờ cũ nhưng nhân viên đã có khách khác lúc đó;
// names = Map(id → tên khách như trên Lịch nhóm)
export function undoneToast(result, names = new Map()) {
  const skipped = result?.skipped || [];
  const kept = [...(result?.customer_skipped ? ['hồ sơ khách'] : [])];
  const clash = clashText(result?.clashes || []);
  if (!skipped.length && !kept.length) return clash ? `Đã hoàn tác, nhưng ${clash}` : 'Đã hoàn tác';
  const tail = clash ? `. ${clash.charAt(0).toUpperCase()}${clash.slice(1)}` : '';
  if (skipped.length > 2 || skipped.some(id => !names.get(id))) return `Đã hoàn tác, trừ ${skipped.length} khách đã được sửa sau đó${tail}`;
  return `Đã hoàn tác, trừ ${[...skipped.map(id => names.get(id)), ...kept].join(' và ')} vì đã được sửa sau đó${tail}`;
}
function clashText(clashes) {
  if (!clashes.length) return '';
  const at = c => `với ${c.customer_name} lúc ${range12(c.start_time, c.end_time)}`;
  if (clashes.length === 1) return `${clashes[0].employee_name} bị trùng lịch ${at(clashes[0])}`;
  const more = clashes.length > 2 ? ` và ${clashes.length - 2} chỗ khác` : '';
  return `bị trùng lịch: ${clashes.slice(0, 2).map(c => `${c.employee_name} ${at(c)}`).join(', ')}${more}`;
}
// Thời gian hiện thông báo (Figma B2): chữ ngắn (vừa một dòng) 2s, dài hơn 3.5s, có nút (VD Hoàn tác) 5s
export function toastDuration(text, { action = false } = {}) {
  if (action) return 5000;
  return String(text || '').length <= 34 ? 2000 : 3500;
}
// Câu thông báo sau khi đổi trạng thái. change = statusChange(...), prev = trạng thái lịch trước khi đổi,
// count = số lịch đã đổi (cả nhóm > 1)
export function statusToast(change, prev, count = 1) {
  const many = count > 1;
  if (change.kind === 'check_in') return many ? `Đã báo cả nhóm ${count} khách tới` : 'Đã báo khách tới';
  if (change.kind === 'cancel') return many ? `Đã hủy cả nhóm ${count} khách` : 'Đã hủy lịch hẹn';
  const tail = many ? ` cho cả nhóm ${count} khách` : '';
  if (change.status === 'completed') return `Đã hoàn thành lịch hẹn${tail}`;
  if (prev === 'cancelled') return `Đã khôi phục lịch hẹn${tail}`;
  return `Đã chuyển về Đã đặt${tail}`;
}
