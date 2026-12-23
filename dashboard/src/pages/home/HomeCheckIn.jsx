import { Warning } from '@phosphor-icons/react';
import EditSheet, { SheetLine } from '../bookings/EditSheet';
import ServicePickerSheet from '../bookings/ServicePickerSheet';
import StaffPickerScreen from '../bookings/StaffPickerScreen';
import { applyPicks, initialServiceIds, serviceLookup } from '../bookings/serviceList.js';

// Các khay / màn chọn của check-in từ Home (#52, docs/booking-rules.md › "Check-in from Home").
// step = { kind: 'scope' | 'service' | 'staff' | 'conflict', open, booking, ... }; mỗi bước trả lời qua onAnswer:
//   scope → 'group' | 'booking' (mở Lịch nhóm) | null (đóng khay, không làm gì)
//   service → danh sách id mới | null (đóng, không chọn);  staff → id | null
//   conflict → true (Vẫn lưu) | null
// Giữ step khi open = false để khay / màn trượt xuống xong mới gỡ.
export default function HomeCheckIn({ step, services = [], staffRows = [], onAnswer }) {
  const kind = step?.kind;
  const open = !!step?.open;
  const b = step?.booking;
  return (
    <>
      {/* Lịch nhóm: hỏi trước khi chọn gì (khay Action bar, không biểu tượng — chủ chốt 2/12) */}
      <EditSheet open={open && kind === 'scope'} onClose={() => onAnswer(null)}
        title={kind === 'scope' ? `Check-in cho cả nhóm của ${step.name}?` : ''}
        actions={kind === 'scope' ? [
          { key: 'group', label: `Check-in cả nhóm (${step.groupSize} người)`, primary: true },
          { key: 'booking', label: 'Không, mở lịch nhóm' }
        ] : []}
        onAction={onAnswer} />

      {/* Chọn dịch vụ (S3 / S4) cho khách được chạm; đóng = vẫn check-in với "Giữ chỗ" */}
      {b && (
        <ServicePickerSheet open={open && kind === 'service'} services={services} initial={initialServiceIds(b)}
          onClose={picked => {
            const own = initialServiceIds(b);
            onAnswer(picked ? applyPicks(own, picked, serviceLookup(services, b)) : null);
          }}
          onPlaceholder={() => onAnswer(null)} />
      )}

      {/* Chọn nhân viên (S2); người đang xếp có dấu tích, bấm lại là xác nhận; đóng = vẫn check-in với người đang xếp (nếu có) */}
      <StaffPickerScreen open={open && kind === 'staff'} rows={staffRows} current={b?.employee_id || ''} confirm
        onClose={chosen => onAnswer(chosen || null)} />

      {/* Khách trễ / chồng lịch kế tiếp / NV bận → "Vẫn lưu?" như hiện nay (khay Figma D3) */}
      <EditSheet open={open && kind === 'conflict'} onClose={() => onAnswer(null)}
        icon={<Warning size={24} color="#E6A02A" />}
        title={kind === 'conflict' ? step.sheet.title : ''}
        subtitle={kind === 'conflict' && step.sheet.subtitle ? <span className="ebs-bullet">• {step.sheet.subtitle}</span> : null}
        actions={kind === 'conflict' ? [{ key: 'save', label: 'Vẫn lưu', primary: true }, { key: 'cancel', label: 'Không lưu' }] : []}
        onAction={key => onAnswer(key === 'save' ? true : null)}>
        {kind === 'conflict' && step.sheet.lines?.length > 0 && (
          <div className="ebs-body ebs-text"><ul>{step.sheet.lines.map((l, i) => <SheetLine key={i} {...l} />)}</ul></div>
        )}
        {kind === 'conflict' && step.sheet.groups?.length > 0 && (
          <div className="ebs-body ebs-text">
            {step.sheet.groups.map(g => (
              <div key={g.guest} className="ebs-guest">
                <p className="ebs-guest-h">{g.guest}</p>
                <ul>{g.lines.map((l, i) => <SheetLine key={i} {...l} />)}</ul>
              </div>
            ))}
          </div>
        )}
      </EditSheet>
    </>
  );
}
