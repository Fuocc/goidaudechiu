// Chạy: npm test (node --test). #63: trên điện thoại, thông báo kiểu cũ ở góc dưới nằm sau thanh nổi + / Chat của Home.
// Các màn hiện cùng thanh nổi phải lấy toast từ components/appToast.js (điện thoại: thông báo B2 ở trên; máy tính: như cũ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
// Nơi có thể báo tin khi đang ở trang Lịch hẹn hoặc Chat
const MAN_HINH = ['pages/Bookings.jsx', 'pages/bookings', 'pages/home', 'components', 'hooks', 'utils'];
// Chính hai file bọc react-toastify
const FILE_BOC = ['components/appToast.js', 'components/phoneToast.jsx'];

const danhSach = (p) => (fs.statSync(p).isDirectory()
  ? fs.readdirSync(p).flatMap(f => danhSach(path.join(p, f)))
  : /\.jsx?$/.test(p) && !/\.test\.js$/.test(p) ? [p] : []);

test('màn Lịch hẹn và Chat không gọi thẳng react-toastify', () => {
  const sai = MAN_HINH.flatMap(m => danhSach(path.join(SRC, m)))
    .map(p => [path.relative(SRC, p).split(path.sep).join('/'), fs.readFileSync(p, 'utf8')])
    .filter(([rel, code]) => !FILE_BOC.includes(rel) && /from\s+['"]react-toastify['"]/.test(code))
    .map(([rel]) => rel);
  assert.deepEqual(sai, [], 'Import { toast } từ components/appToast thay cho react-toastify:\n' + sai.join('\n'));
});
