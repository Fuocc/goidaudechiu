import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropService, dropSpot, canDrag } from './groupDrag.js';

const menu = {
  gc: { id: 'gc', name: 'Giữ chỗ', duration_minutes: 75 },
  y2: { id: 'y2', name: 'Ý dễ chịu', duration_minutes: 60 },
  m2: { id: 'm2', name: 'Tẩy tế bào chết', duration_minutes: 15 },
  k3: { id: 'k3', name: 'Gội đầu', duration_minutes: 30 }
};
const byId = id => menu[id];

// --- Thả dịch vụ vào lịch của khách khác (#39, Figma G1 58841:7245 / 58841:7455) ---

test('thả xuống dưới danh sách → thêm bản sao vào cuối danh sách của khách đó', () => {
  assert.deepEqual(dropService(['y2'], 'm2', null, byId), { kind: 'save', ids: ['y2', 'm2'] });
});

test('thả lên một dịch vụ → đổi đúng dịch vụ đó, giữ chỗ trong danh sách', () => {
  assert.deepEqual(dropService(['y2', 'k3'], 'm2', 0, byId), { kind: 'save', ids: ['m2', 'k3'] });
  assert.deepEqual(dropService(['y2', 'k3'], 'm2', 1, byId), { kind: 'save', ids: ['y2', 'm2'] });
});

test('khách chỉ có Giữ chỗ → dịch vụ thả vào thay Giữ chỗ (thêm hay đổi đều vậy)', () => {
  assert.deepEqual(dropService(['gc'], 'y2', null, byId), { kind: 'save', ids: ['y2'] });
  assert.deepEqual(dropService(['gc'], 'y2', 0, byId), { kind: 'save', ids: ['y2'] });
});

test('khách đã có dịch vụ đó → không đổi gì, báo đã có (cả thêm lẫn đổi)', () => {
  assert.deepEqual(dropService(['y2', 'm2'], 'm2', null, byId), { kind: 'has' });
  assert.deepEqual(dropService(['y2', 'm2'], 'm2', 0, byId), { kind: 'has' });
  // Thả đúng lên chính dịch vụ đó → không có gì để đổi
  assert.deepEqual(dropService(['y2', 'm2'], 'm2', 1, byId), { kind: 'none' });
});

test('Giữ chỗ không kéo được; dịch vụ thật kéo được', () => {
  assert.equal(canDrag(menu.gc), false);
  assert.equal(canDrag(menu.y2), true);
});

// --- Ngón tay đang ở đâu khi kéo: khách nào, thêm hay đổi dịch vụ nào ---

// Hai khối khách xếp dọc: mỗi khối có vùng [top, bottom] và các dòng dịch vụ [top, bottom]
const sections = [
  { id: 'a', top: 100, bottom: 300, rows: [{ top: 150, bottom: 226 }, { top: 230, bottom: 306 }], drop: true },
  { id: 'b', top: 320, bottom: 520, rows: [{ top: 370, bottom: 446 }], drop: true },
  { id: 'c', top: 540, bottom: 700, rows: [{ top: 590, bottom: 666 }], drop: false } // đã hủy
];

test('ngón tay trên một dòng dịch vụ của khách khác → đổi dịch vụ đó', () => {
  assert.deepEqual(dropSpot(400, sections, 'a'), { id: 'b', at: 0 });
});

test('ngón tay ở chỗ khác trong khối khách khác (tiêu đề, nhân viên, khoảng trống) → thêm vào cuối', () => {
  assert.deepEqual(dropSpot(330, sections, 'a'), { id: 'b', at: null });
  assert.deepEqual(dropSpot(500, sections, 'a'), { id: 'b', at: null });
});

test('khối của chính khách đang kéo (ngoài các dòng dịch vụ), khách đã hủy, hoặc ngoài mọi khối → không thả được', () => {
  assert.equal(dropSpot(120, sections, 'a'), null);
  assert.equal(dropSpot(600, sections, 'a'), null);
  assert.equal(dropSpot(50, sections, 'a'), null);
});

test('trong khối của chính khách đang kéo, trên một dòng dịch vụ → đổi thứ tự tới vị trí đó', () => {
  assert.deepEqual(dropSpot(240, sections, 'a'), { id: 'a', at: 1, move: true });
});
