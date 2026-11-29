// Chạy: npm test (node --test). Dashboard chỉ dùng 1 bộ icon: Phosphor (@phosphor-icons/react), xem issue #43.
// Chặn: import react-icons, vẽ icon bằng <svg> trong JSX, import file icon .svg trong assets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

// File chưa chuyển sang Phosphor. Mỗi ticket (#45 đến #48) xoá các file của mình khỏi đây; #49 làm danh sách rỗng.
const CHUA_CHUYEN = [
  // #45 khung app: sidebar, thanh điều hướng mobile, chọn chi nhánh, sáng/tối, tài khoản
  'components/sidebar/SidebarIcons.jsx',
  'components/sidebar/MobileBottomNav.jsx',
  'components/BranchDropdown.jsx',
  'components/ui/color-mode.jsx',
  'pages/UserSettings.jsx',
  // #46 các trang quản lý
  'pages/Services.jsx',
  'pages/Customers.jsx',
  'pages/Employees.jsx',
  'pages/EmployeeSchedules.jsx',
  'pages/Branches.jsx',
  'pages/Settings.jsx',
  'pages/ShareLink.jsx',
  // #47 màn hình lịch hẹn
  'pages/bookings/BookingToolbar.jsx',
  'pages/bookings/CalendarView.jsx',
  'pages/bookings/BookingListView.jsx',
  'pages/bookings/BookingDetailModal.jsx',
  'pages/bookings/CreateBookingModal.jsx',
  'pages/bookings/DragConfirmDialog.jsx',
  // #48 trợ lí AI và thông báo
  'components/AIChatPanel.jsx',
  'components/sidebar/NotificationPanel.jsx',
];

// Không phải icon, được giữ lại: logo và hình minh hoạ (số <svg> tối đa trong file).
const SVG_GIU_LAI = { 'components/sidebar/NotificationPanel.jsx': 1 }; // hình chuông khi không có thông báo
const ANH_SVG_GIU_LAI = ['logo.svg', 'gemini-logo.svg'];

function danhSachFile(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return danhSachFile(p);
    return /\.(jsx?|tsx?)$/.test(e.name) && !/\.test\.js$/.test(e.name) ? [p] : [];
  });
}

const tenFile = (p) => path.relative(SRC, p).split(path.sep).join('/');

function viPham(rel, code) {
  const loi = [];
  if (/from\s+['"]react-icons(\/[^'"]*)?['"]/.test(code)) loi.push('import react-icons');
  const soSvg = (code.match(/<svg[\s>]/g) || []).length;
  if (soSvg > (SVG_GIU_LAI[rel] || 0)) loi.push(`${soSvg} <svg> vẽ tay`);
  for (const m of code.matchAll(/import\s+\w+\s+from\s+['"][^'"]*assets\/([\w-]+\.svg)['"]/g)) {
    if (!ANH_SVG_GIU_LAI.includes(m[1])) loi.push(`import ảnh icon ${m[1]}`);
  }
  return loi;
}

const files = danhSachFile(SRC).map((p) => [tenFile(p), fs.readFileSync(p, 'utf8')]);

test('mọi icon đến từ Phosphor (trừ các file chưa chuyển)', () => {
  const sai = files
    .filter(([rel]) => !CHUA_CHUYEN.includes(rel))
    .map(([rel, code]) => [rel, viPham(rel, code)])
    .filter(([, loi]) => loi.length)
    .map(([rel, loi]) => `${rel}: ${loi.join(', ')}`);
  assert.deepEqual(sai, [], 'Dùng icon từ @phosphor-icons/react thay cho:\n' + sai.join('\n'));
});

test('danh sách chưa chuyển chỉ giữ file còn icon cũ (xoá file đã chuyển xong)', () => {
  const theoTen = new Map(files);
  const thua = CHUA_CHUYEN.filter((rel) => !theoTen.has(rel) || viPham(rel, theoTen.get(rel)).length === 0);
  assert.deepEqual(thua, [], 'Xoá khỏi CHUA_CHUYEN:\n' + thua.join('\n'));
});
