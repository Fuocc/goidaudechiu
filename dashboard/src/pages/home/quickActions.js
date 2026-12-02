// Khay thao tác nhanh khi chạm giữ một dòng chưa tới trên Home (#53, Figma B3 một khách / B5 nhóm).
// docs/booking-rules.md › "Quick actions on Home". Các dòng mở Chỉnh lịch / Lịch nhóm với đúng phần đó đang mở (intent).
export function quickActions(row) {
  const group = !!row.booking.group_booking_id;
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
    primary: group ? 'Cả nhóm đã tới' : 'Khách này đã tới',
    canCopyLink: false // shortcut: chưa có link lịch hẹn, bật khi spec Chat AI thêm "Sao chép link"
  };
}
