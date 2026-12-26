import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headerBranchName } from './branchName.js';

test('tên chi nhánh ở đầu Home: bỏ phần "CN 1 -" như Figma, để chữ giữ được cỡ 20', () => {
  assert.equal(headerBranchName('CN 1 - Lê Văn Huân'), 'Lê Văn Huân');
  assert.equal(headerBranchName('Ý Ơi CN 2 - Hoàng Hoa Thám'), 'Hoàng Hoa Thám');
  assert.equal(headerBranchName('Chi nhánh 3 – Quận 7'), 'Quận 7');
});

test('tên không có phần đó, hoặc bỏ đi thì hết chữ → giữ nguyên', () => {
  assert.equal(headerBranchName('Lê Văn Huân'), 'Lê Văn Huân');
  assert.equal(headerBranchName('CN 1'), 'CN 1');
  assert.equal(headerBranchName('CN 1 - '), 'CN 1 - ');
  assert.equal(headerBranchName('Spa A - B'), 'Spa A - B');
  assert.equal(headerBranchName(undefined), '');
});
