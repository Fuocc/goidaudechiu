import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Thẻ mèo (trống lịch, tải lỗi) có sẵn chiều cao trước khi ảnh tải xong, nếu không "Nhân viên" bị đẩy xuống một phát.
const read = (f, enc) => fs.readFileSync(new URL(f, import.meta.url), enc);
const rule = read('./phoneHome.css', 'utf8').split('\n.ph-card-art {')[1].split('}')[0];
const [, w, h] = rule.match(/aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/) ?? [];

for (const name of ['empty-state', 'error-state']) {
  test(`chỗ chừa cho ảnh ${name} đúng tỉ lệ của chính ảnh đó`, () => {
    const png = read(`../../assets/home/${name}.png`);
    assert.equal(`${w}/${h}`, `${png.readUInt32BE(16)}/${png.readUInt32BE(20)}`);
  });
}
