// Mọi phần đóng / mở phải qua bài này (docs/ui-motion.md › Open and close). Thêm phần mới thì không phải viết gì:
// bài quét mã nguồn tự tìm mọi aria-expanded. Vị trí thật trên trình duyệt: checkToggles() trong toggleCheck.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLAPSE_MS, setCollapsed } from './collapseMotion.js';
import { animationClock, appCurve as ease, judge } from './toggleCheck.js';

// Khung giả: cao FULL khi mở, chạy animate theo đồng hồ của bài test
const FULL = 300;
const makeBox = (open) => {
  const box = { hidden: !open, style: { overflow: '' }, now: 0, reads: 0, anim: null,
    animate(frames, { duration, easing }) {
      assert.equal(easing, 'cubic-bezier(.3,.75,.1,1)');
      const [a, b] = frames.map(f => ({ height: parseFloat(f.height), opacity: f.opacity })), start = box.now;
      const anim = { cancel() { if (box.anim === anim) box.anim = null; },
        at: () => { const p = ease(Math.min(1, (box.now - start) / duration)); return { height: a.height + (b.height - a.height) * p, opacity: a.opacity + (b.opacity - a.opacity) * p }; },
        over: () => box.now - start >= duration };
      return (box.anim = anim);
    },
    look: () => (box.hidden ? { height: 0, opacity: 0 } : box.anim ? box.anim.at() : { height: FULL, opacity: 1 }) };
  return box;
};
const withBrowser = (fn, { calm = false } = {}) => {
  const old = [globalThis.window, globalThis.getComputedStyle];
  globalThis.window = { matchMedia: () => ({ matches: calm }) };
  globalThis.getComputedStyle = (box) => { box.reads++; const s = box.look(); return { height: `${s.height}px`, opacity: String(s.opacity) }; };
  try { return fn(); } finally { [globalThis.window, globalThis.getComputedStyle] = old; }
};
// taps: [[ms, đóng?]]; ghi chiều cao mỗi khung hình, step = độ dài một khung (16 = máy nhanh, 64 = máy chậm 4 lần)
const record = (box, taps, step = 16) => {
  const frames = [{ t: 0, y: box.look().height }], left = [...taps];
  for (let t = 0; t <= taps.at(-1)[0] + COLLAPSE_MS + 3 * step; t += step) {
    box.now = t;
    if (left.length && t >= left[0][0]) setCollapsed(box, left.shift()[1]);
    if (box.anim?.over()) { const a = box.anim; box.anim = null; a.onfinish(); }
    if (t) frames.push({ t, y: box.look().height });
  }
  return frames;
};

for (const step of [16, 64]) {
  test(`mở và đóng: một mạch, một chiều, không bước nhảy (khung hình ${step}ms)`, () => withBrowser(() => {
    const opening = makeBox(false), closing = makeBox(true);
    assert.deepEqual(judge(record(opening, [[0, false]], step)), []);
    assert.deepEqual([opening.hidden, opening.style.overflow, opening.look().height], [false, '', FULL]);
    assert.deepEqual(judge(record(closing, [[0, true]], step)), []);
    assert.equal(closing.hidden, true);
  }));

  test(`bấm lại giữa chừng: đi tiếp từ chỗ đang đứng (khung hình ${step}ms)`, () => withBrowser(() => {
    const box = makeBox(false);
    const frames = record(box, [[0, false], [128, true], [256, false]], step);
    const most = Math.max(...frames.slice(1).map((f, i) => Math.abs(f.y - frames[i].y)));
    assert.ok(most <= FULL * Math.min(0.75, (step / COLLAPSE_MS) * 3.5) + 1, `một khung nhảy ${most}px`); // 3.5 = lúc nhanh nhất của đường cong
    assert.deepEqual([box.hidden, box.look().height], [false, FULL]);
    assert.ok(box.reads <= 6, 'chỉ đo lúc bấm, không đo trong lúc chạy');
  }));
}

test('đóng rồi mở lại ngay: phần đó không bị ẩn mất khi lần đóng cũ hết giờ', () => withBrowser(() => {
  const box = makeBox(true); let closed = 0;
  setCollapsed(box, true, { onClosed: () => closed++ });
  record(box, [[96, false]]);
  assert.deepEqual([box.hidden, closed, box.look().height], [false, 0, FULL]);
}));

test('giảm chuyển động: đổi ngay, không chạy', () => withBrowser(() => {
  const box = makeBox(true); let closed = 0;
  setCollapsed(box, true, { onClosed: () => closed++ });
  assert.deepEqual([box.hidden, box.anim, closed], [true, null, 1]);
  setCollapsed(box, false);
  assert.deepEqual([box.hidden, box.anim], [false, null]);
}, { calm: true }));

// Nội dung đổi trong lúc đang mở (vạch xám thành dòng thật): chiều cao đi theo ngay, không dồn thành một cú nhảy lúc xong
test('nội dung cao thêm hoặc thấp đi giữa chừng: khung đi theo, lúc xong không nhảy', () => withBrowser(() => {
  for (const grown of [FULL + 120, FULL - 120]) {
    const box = makeBox(false);
    let size = null, watching = 0, sets = 0;
    box.firstElementChild = {};
    globalThis.ResizeObserver = class { constructor(fn) { size = h => fn([{ contentRect: { height: h } }]); } observe() { watching++; } disconnect() { watching--; } };
    try {
      setCollapsed(box, false);
      box.anim.effect = { setKeyframes(f) { sets++; box.frames = f; } };
      size(FULL - 16); // lần báo đầu của trình duyệt: cỡ lúc bắt đầu (đệm không tính)
      assert.equal(sets, 0);
      size(grown - 16);
      assert.deepEqual(box.frames, [{ height: '0px', opacity: 0 }, { height: `${grown}px`, opacity: 1 }]);
      box.anim.onfinish();
      assert.equal(watching, 0);
      setCollapsed(box, false); setCollapsed(box, true); // bấm lại giữa chừng cũng thôi theo dõi
      assert.equal(watching, 0);
    } finally { delete globalThis.ResizeObserver; }
  }
}));

test('không có hai file chỉ khác nhau chữ hoa / thường (máy Mac, Windows nhầm file)', () => {
  const seen = new Map();
  for (const f of files(SRC, /./)) {
    const name = f.toLowerCase().replace(/\.jsx?$/, '');
    assert.ok(!seen.has(name) || seen.get(name) === f.replace(/\.jsx?$/, ''), `${f} và ${seen.get(name)}`);
    seen.set(name, f.replace(/\.jsx?$/, ''));
  }
});

// Trình duyệt bắt đầu chạy trễ một khung hình sau lúc bấm: đo theo giờ của chính chuyển động thì không báo nhầm
test('công cụ đo theo đồng hồ của chuyển động: bắt đầu trễ 13ms, hay phát chậm 10 lần, vẫn là mượt', () => {
  for (const [late, rate] of [[13, 1], [13, 0.1], [0, 1]]) {
    let real = 0;
    const anim = { effect: { getTiming: () => ({ duration: 340 }), getKeyframes: () => [{ height: '0px' }, { height: '300px' }] },
      get currentTime() { return real < late ? null : (real - late) * rate; } };
    const other = { effect: { getTiming: () => ({ duration: 900 }), getKeyframes: () => [{ transform: 'none' }] }, currentTime: 5 };
    const box = { getAnimations: () => (real > 0 && (real - late) * rate < 340 ? [other, anim] : [other]) };
    const clock = animationClock(box), frames = [{ t: 0, y: 0 }];
    for (real = 8; real < late + 340 / rate + 60; real += 16) {
      const p = Math.max(0, (real - late) * rate);
      frames.push({ ...clock(), y: 300 * ease(Math.min(1, p / 340)) });
    }
    assert.deepEqual(judge(frames), []);
    assert.equal(frames.at(-1).done, true);
    // vẫn bắt được cú nhảy thật
    assert.notDeepEqual(judge(frames.map((f, i) => (i === 6 ? { ...f, y: f.y + 40 } : f))), []);
  }
});

// Bố cục cũ của "Nhân viên" (tính theo luật flex: vạch .ph-sep cao 34 bị ép còn 2 khi khung thiếu chỗ), để chắc judge() bắt được lỗi chủ đã thấy
test('judge bắt được lỗi cũ ở "Nhân viên": vạch bị ép dẹp, và gap 8 + đệm 16 bật tắt một bước', () => {
  const above = 120, sep = 34, below = 146, full = above + sep + below, frames = [];
  for (let t = 0; t <= COLLAPSE_MS + 32; t += 16) frames.push({ t, h: full * ease(Math.min(1, t / COLLAPSE_MS)) });
  const underSep = frames.map(({ t, h }) => ({ t, y: 56 + above + Math.max(2, sep - (full - h)) }));
  assert.notDeepEqual(judge(underSep), [], 'các dòng dưới vạch chấm');
  const bottom = frames.map(({ t, h }) => ({ t, y: t ? 48 + 8 + h + 32 : 48 + 16 }));
  assert.notDeepEqual(judge(bottom), [], 'mục nằm dưới "Nhân viên"');
  assert.deepEqual(judge(frames.map(({ t, h }) => ({ t, y: 48 + h }))), [], 'bản mới');
});

// ---- Quét mã nguồn: phần đóng / mở nào cũng phải dùng Collapse ----
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const files = (dir, re) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(path.join(dir, f.name), re) : re.test(f.name) ? [path.join(dir, f.name)] : []));
const code = files(SRC, /\.jsx?$/).filter(f => !f.includes('.test.')).map(f => [path.relative(SRC, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')]);
const css = files(SRC, /\.css$/).map(f => fs.readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

test('mọi tiêu đề đóng / mở (aria-expanded) dùng Collapse và chỉ tới phần của nó', () => {
  const heads = code.filter(([, c]) => /aria-expanded=/.test(c));
  assert.ok(heads.length >= 4);
  const bad = heads.filter(([, c]) => !/<Collapse\b/.test(c) || (c.match(/aria-expanded=/g).length !== (c.match(/aria-controls=/g) || []).length)).map(([f]) => f);
  assert.deepEqual(bad, []);
});

test('không file nào tự làm hiệu ứng chiều cao riêng', () => {
  const own = ['components/motion/collapseMotion.js', 'pages/home/homeReveal.js']; // homeReveal: bản sao vạch xám trong lớp phủ, không phải đóng / mở
  assert.deepEqual(code.filter(([f, c]) => !own.includes(f) && /animate\([\s\S]{0,200}?height:/.test(c)).map(([f]) => f), []);
  assert.deepEqual(code.filter(([f, c]) => f !== 'components/motion/Collapse.jsx' && /from '[^']*\/collapseMotion(\.js)?'/.test(c)).map(([f]) => f), []);
});

test('khung ngoài của Collapse không có khoảng cách riêng; khoảng cách không đổi theo trạng thái đóng / mở', () => {
  const outer = code.flatMap(([, c]) => [...c.matchAll(/<Collapse\b[^>]*?\sclassName="([^"]+)"/g)].flatMap(m => m[1].split(' ')));
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const space = /(^|[;\s])(padding|margin|gap|row-gap|height|min-height|display|border)[\w-]*\s*:/;
  const bad = rules.filter(([sel, body]) => space.test(body) && (
    sel.split(',').some(s => outer.some(c => new RegExp(`\\.${c}(?![\\w-])[^\\s>+~]*$`).test(s.trim()))) ||
    /\[aria-expanded|\.(closed|shut|collapsed)(?![\w-])/.test(sel))).map(([sel]) => sel);
  assert.deepEqual(bad, []);
});
