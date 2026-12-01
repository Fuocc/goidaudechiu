import { CaretDown, CaretRight, Plus, Star } from '@phosphor-icons/react';

// Biểu tượng nhỏ theo đúng cỡ trong Figma (Edit Booking / Select), dựng từ Phosphor.
// Mỗi icon nằm trong ô đúng kích thước Figma để chữ bên cạnh không bị lệch.

// "›" cạnh tiêu đề phần (Dịch vụ ›, Nhân viên ›): ô 5×10
export const OpenCaret = () => (
  <span className="fi-cell" style={{ width: 5, height: 10 }} aria-hidden="true">
    <CaretRight size={14.5} color="#78716C" />
  </span>
);

// Mũi tên thu gọn / mở phần: ô 14×8 (quay lên khi mở theo quy tắc của chủ)
export const ActionsChevron = () => (
  <span className="fi-cell" style={{ width: 14, height: 8 }} aria-hidden="true">
    <CaretDown size={20} weight="light" color="#78716C" />
  </span>
);

// Dấu cộng trong nút "Chọn / Thêm …": Phosphor Plus, cỡ 24, nét thường (theo ghi chú 30/11)
export const AddPlus = () => (
  <span className="fi-cell" style={{ width: 24, height: 24 }} aria-hidden="true">
    <Plus size={24} color="#292524" />
  </span>
);

// Ô ngôi sao "Nhân viên trống": 20×20
export const StaffStar = () => (
  <span className="eb-star" aria-hidden="true"><Star size={14} weight="fill" color="#fff" /></span>
);

// Mũi tên mở chọn ngày (S5): ô 24, nét 2px
export const DownChevron = () => (
  <span className="fi-cell" style={{ width: 24, height: 24 }} aria-hidden="true">
    <CaretDown size={18} weight="bold" color="#292524" />
  </span>
);
