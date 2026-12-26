// Nhân bản lịch khách đặt online: lịch gắn hồ sơ nhưng mang tên khách gõ. Tạo lịch thì tên trong form được lưu
// vào hồ sơ, nên chép tên hồ sơ, trừ khi nhân viên vừa tự sửa tên.
export function copyName(booking, edit) {
  const cust = booking?.customers;
  const untouched = !!booking?.temporary_name && edit.customer_name === booking.temporary_name;
  return untouched && cust?.name && edit.customer_id === cust.id ? cust.name : edit.customer_name;
}
