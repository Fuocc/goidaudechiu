// "Lịch mới" chọn nhiều dịch vụ (#40): dịch vụ đầu = service_id, gửi service_ids theo thứ tự,
// giờ kết thúc = giờ bắt đầu + tổng thời lượng.
import { summarize } from './serviceList.js';

const endOf = (start, minutes) => {
  if (!start || !/^\d{1,2}:\d{2}/.test(start)) return '';
  const [h, m] = start.split(':').map(Number);
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Các field của form "Lịch mới" sau khi chọn danh sách dịch vụ; danh sách rỗng = chưa chọn (lưu sẽ dùng Giữ chỗ). */
export function pickNewServices(ids, byId, startTime) {
  if (!ids.length) return { service_ids: [], service_id: '', service_search: '', end_time: '' };
  return {
    service_ids: [...ids],
    service_id: ids[0],
    service_search: ids.map(id => byId(id)?.name).filter(Boolean).join(', '),
    end_time: endOf(startTime, summarize(ids, byId).minutes)
  };
}

/** Thời lượng dùng khi đổi giờ bắt đầu: tổng danh sách đã chọn, nếu không có thì dịch vụ đang chọn. */
export function newBookingMinutes(form, byId, selectedService) {
  if (form?.service_ids?.length) return summarize(form.service_ids, byId).minutes;
  return Number(selectedService?.duration_minutes) || 0;
}
