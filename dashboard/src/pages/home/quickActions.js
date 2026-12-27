import { primaryAction } from '../bookings/editBooking.js';
import { initialServiceIds, serviceLookup, summarize } from '../bookings/serviceList.js';
import { needsWork } from './checkInSteps.js';

// Nút chính. Khách đã tới thì không còn "đã tới": hết giờ dịch vụ → nút của Chỉnh lịch ("Thanh toán …"); chưa hết giờ (chủ chốt 27/12)
// hoặc chưa sắp xếp → không có nút
function primaryOf(b, group, services, ended) {
  if (b.status !== 'arrived') return { primary: group ? 'Cả nhóm đã tới' : 'Khách này đã tới', primaryIntent: 'checkin' };
  if (needsWork(b) || !ended) return { primary: null, primaryIntent: null };
  const a = primaryAction('arrived', summarize(initialServiceIds(b), serviceLookup(services, b)).price);
  return { primary: a.label, primaryIntent: `status:${a.to}` };
}

// Khay thao tác nhanh khi chạm giữ một dòng trên Home (#53, Figma B3 một khách / B5 nhóm).
// Khách đã tới: mỗi dòng là một khách, kể cả trong nhóm → luôn là B3 (chủ chốt 25/12).
// docs/booking-rules.md › "Quick actions on Home". Các dòng mở Chỉnh lịch / Lịch nhóm với đúng phần đó đang mở (intent).
export function quickActions(row, services = [], { ended = true } = {}) {
  const group = !!row.booking.group_booking_id && row.booking.status !== 'arrived';
  return {
    group,
    rows: [
      { intent: 'time', label: 'Thay đổi thời gian' },
      { intent: 'note', label: 'Thêm ghi chú' },
      { intent: 'service', label: group ? 'Chọn dịch vụ chung' : 'Chọn dịch vụ' },
      // Nhóm: mỗi khách một nhân viên → chọn trong Lịch nhóm, không có dòng chung
      ...(group ? [] : [{ intent: 'staff', label: 'Chọn nhân viên' }])
    ],
    // Nút đã nói rõ hủy ai → không hỏi phạm vi
    cancel: group ? { label: 'Hủy lịch nhóm', scope: 'group' } : { label: 'Hủy lịch', scope: 'booking' },
    ...primaryOf(row.booking, group, services, ended),
    canCopyLink: false // shortcut: chưa có link lịch hẹn, bật khi spec Chat AI thêm "Sao chép link"
  };
}
