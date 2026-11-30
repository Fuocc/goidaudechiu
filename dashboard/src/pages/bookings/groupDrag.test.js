import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropSpot, canDrag } from './groupDrag.js';

const menu = {
  gc: { id: 'gc', name: 'Giữ chỗ', duration_minutes: 75 },
  y2: { id: 'y2', name: 'Ý dễ chịu', duration_minutes: 60 }
};

// --- Kéo đổi thứ tự dịch vụ của một khách trong "Lịch nhóm" (#39). Không kéo sang khách khác (bỏ 30/11). ---

test('Giữ chỗ không kéo được; dịch vụ thật kéo được', () => {
  assert.equal(canDrag(menu.gc), false);
  assert.equal(canDrag(menu.y2), true);
});

// Hai khối khách xếp dọc: mỗi khối có vùng [top, bottom] và các dòng dịch vụ [top, bottom]
const sections = [
  { id: 'a', top: 100, bottom: 300, rows: [{ top: 150, bottom: 226 }, { top: 230, bottom: 306 }], drop: true },
  { id: 'b', top: 320, bottom: 520, rows: [{ top: 370, bottom: 446 }], drop: true }
];

test('trong khối của chính khách đang kéo, trên một dòng dịch vụ → đổi thứ tự tới vị trí đó', () => {
  assert.deepEqual(dropSpot(240, sections, 'a'), { id: 'a', at: 1, move: true });
  assert.deepEqual(dropSpot(160, sections, 'a'), { id: 'a', at: 0, move: true });
});

test('khối của khách khác (cả trên dòng dịch vụ của họ) → không thả được', () => {
  assert.equal(dropSpot(400, sections, 'a'), null);
  assert.equal(dropSpot(330, sections, 'a'), null);
});

test('ngoài các dòng dịch vụ của chính khách, hoặc ngoài mọi khối → không thả được', () => {
  assert.equal(dropSpot(120, sections, 'a'), null);
  assert.equal(dropSpot(50, sections, 'a'), null);
});
