// Sau Enter ở dòng tên của Chỉnh lịch (chủ chọn "Sweep" 30/12): mã mờ dần tại chỗ, màu chạy qua các dòng vừa được điền
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { leaving } from './nameMorph.js';
import { readCodes } from './nameCodes.js';
import { LETTER, ROW, SPREAD, START, endOf, glyphs, lastsFor, letterAt } from '../../components/motion/sweepMotion.js';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../../components/motion/sweep.css'), screen = read('./EditBookingScreen.jsx'), morph = read('./nameMorph.js');
const services = [{ id: 's1', name: 'Ý vỗ nhẹ', duration_minutes: 30, price: 1, is_active: true, shortcodes: ['yvn'] }, { id: 's2', name: 'Ý vội vàng', duration_minutes: 30, price: 1, is_active: true, shortcodes: ['yvv'] }];
const staff = [{ id: 'e1', name: 'Vy' }, { id: 'e2', name: 'Nhung' }];
const line = (text, base = 'Chị Huỳnh') => readCodes({ text, base, services, staff, today: '2026-12-30', now: 600, viewDate: '2026-12-30', open: '08:00', close: '22:00' });
const gone = (text, base) => { const r = line(text, base); return leaving(text, r.rest, r.lit).map(s => text.slice(s.start, s.end)); };

test('nhịp đúng hình mẫu: 380 rồi 110 mỗi dòng, 900 dọc theo chữ, 1300 mỗi chữ cái', () => {
  assert.deepEqual([START, ROW, SPREAD, LETTER], [380, 110, 900, 1300]);
  assert.deepEqual([letterAt(0, 5, 380), letterAt(4, 5, 380), letterAt(0, 1, 490)], [380, 1280, 490]);
  assert.equal(lastsFor(3), 380 + 220 + 900 + 1300);
  assert.match(css, /animation: sweep 1300ms linear;/);
  assert.match(css, /20% \{ color: #7665cf; \} 40% \{ color: #cb5f82; \} 60% \{ color: #c4872c; \} 80% \{ color: #1d9a78; \}/);
  assert.match(morph, /LEAVE = 520, NEXT = 80;/);
});
test('chỉ đổi màu chữ thật: không lớp chồng, không bóng, không mờ nhòe', () => {
  assert.ok(!/background|shadow|filter|blur/.test(css));
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.sweep-run span\[style\], \.sweep-new \{ animation: none; \} \}/);
  assert.match(css, /\.sweep-run \{[^}]*pointer-events: none/); // chạm vào dòng, không vào chữ cái sắp bị gỡ
});
test('cắt chữ cái: dấu gõ rời và emoji ghép đi cùng chữ của nó, ghép lại đúng như cũ', () => {
  for (const s of ['Ý vỗ nhẹ', 'Ý vỗ nhẹ'.normalize('NFD'), 'Chị Lan 👩‍👧 · 0900 170 361', '']) assert.equal(glyphs(s).join(''), s);
  assert.equal(glyphs('Ý vỗ'.normalize('NFD')).length, 4);
});
test('mã rời dòng, mỗi mã một đoạn; tên và số điện thoại ở lại', () => {
  assert.deepEqual(gone('Chị Huỳnh 0361 yvn yvv'), ['yvn', 'yvv']);
  assert.deepEqual(gone('yvn Chị Huỳnh'), ['yvn']);
  assert.deepEqual(gone('Chị Huỳnh. yvn'), ['yvn'], 'dấu chấm mất đi không làm cái tên mờ rồi hiện lại');
  assert.deepEqual(gone('Chị Huỳnh yvn xyz'), ['yvn', 'xyz'], 'chữ không hiểu cũng rời dòng');
  assert.deepEqual(gone('Chị Huỳnh'), []);
});
test('fills: mỗi mã điền vào đâu, theo thứ tự trên dòng; chữ không hiểu thì không có', () => {
  assert.deepEqual(line('Chị Huỳnh yvv nhung yvn xyz').fills, [{ type: 'service', value: ['s2'] }, { type: 'staff', value: 'e2' }, { type: 'service', value: ['s1'] }]);
  const five = line('Chị Huỳnh 5h yvn');
  assert.deepEqual(five.fills, [{ type: 'time', value: five.time }, { type: 'service', value: ['s1'] }]);
  assert.deepEqual(line('Chị Huỳnh xyz').fills, []);
});
test('gõ lại, có câu hỏi, hoặc lưu không được thì màu tắt; "Lịch mới" và Lịch nhóm không có hiệu ứng này', () => {
  assert.match(screen.split('const typeName = ')[1].split('\n  };')[0], /sweep\.stop\(\)/);
  assert.match(screen.split('const ask = (type')[1].split('\n  });')[0], /sweep\.stop\(\)/);
  assert.match(screen, /if \(ok !== true\) sweep\.stop\(\);/);
  for (const f of ['../home/QuickCreateSheet.jsx', '../home/TitleField.jsx', './GroupGuests.jsx']) assert.ok(!/weep/.test(read(f)), f);
  assert.ok(!/eb-fly/.test(morph + read('../../styles/phone-match.css')), 'mấy số không còn bay');
});
test('mã rời dòng và "đang lưu" vào cùng một lần vẽ: giờ, dịch vụ, nhân viên không trở về giá trị cũ rồi đổi lại', () => {
  const step = screen.split('const reading = read().then(')[1].split('return { rest, codes: r, back };')[0];
  assert.match(step, /if \(r\.ids\.length \|\| r\.time \|\| r\.staffId\) setSending\(r\);/);
  assert.ok(!/await/.test(step), 'không có chỗ chờ nào giữa hai việc');
});
test('giá trị đổi đúng lúc Enter thì đổi êm tại chỗ, một lần, không cuộn', () => {
  const roll = read('../../components/motion/Roll.jsx');
  assert.match(roll, /prev: soft \? null : s\.cur/);
  assert.match(roll, /shown\.soft && !reduced\(\)/);
  assert.equal(screen.match(/soft=\{entered\}/g).length, 2, 'dòng khách và dòng giờ');
});
test('khách gắn xong sau: các dòng đang chạy màu không bị cắt ngắn', () => {
  const codes = endOf(0, 1000, 4); // yvn yvv 19h vy
  assert.equal(codes, 1000 + lastsFor(4));
  assert.equal(endOf(codes, 1200, 1), codes);
  assert.equal(endOf(codes, 2500, 1), 2500 + lastsFor(1));
  assert.match(read('../../hooks/useSweep.js'), /end\.current = endOf\(end\.current, now, rows\.length\)/);
});
test('chữ có thể sáng luôn tắt kerning, nên tách chữ cái không làm rộng ra', () => {
  assert.match(css, /\.sweep-text \{ font-kerning: none; font-variant-ligatures: none; \}/);
  assert.equal(screen.match(/sweep-text/g).length, 3, 'khách, giờ, nhân viên');
  assert.match(read('./ServiceRows.jsx'), /se-nm\$\{sweepOf \? ' sweep-text' : ''\}/, 'Lịch nhóm giữ như cũ');
});
test('tên lúc khép lại vẽ đúng chỗ thật, không làm tròn 0.5px', () => {
  const ghost = morph.split('function ghost(')[1].split('\n}')[0];
  assert.match(ghost, /getBoundingClientRect\(\)/);
  assert.ok(!/style, \{[^}]*offset(Top|Left)/.test(ghost));
});
test('rời dòng hai lần trước khi màn vẽ lại: chỉ lưu một lần, không lưu lại tên kèm số sau khi đã gắn khách', () => {
  const body = screen.split('const commitName = commitNow.current = () => ')[1].split('\n  };')[0];
  const run = (nameDraft, now, sent) => { let again = 0; const out = new Function('nameDraft', 'draftNow', 'sentName', 'nameTry', 'shownName', 'setNameDraft', 'readLine', 'commitCodes', 'group', 'setEntered', `return (() => ${body}\n  })()`)(
    nameDraft, { current: now }, { current: sent }, { current: {} }, 'Khách', () => {}, () => ({ lit: [1] }), () => { again++; return 'new'; }, false, () => {}); return [out, again, !!sent?.again]; };
  assert.deepEqual(run('Lan 0361 yvn', 'Khách 0361', { draft: 'Khách 0361', job: 'first', placed: true }), ['first', 0, false], 'màn còn cầm chữ cũ');
  assert.deepEqual(run('Khách 0361 yvv', 'Khách 0361 yvv', { draft: 'Khách 0361', job: 'first', placed: true }), ['first', 0, true], 'gõ thêm thật thì vẫn lưu tiếp sau đó');
  assert.deepEqual(run('Khách yvn', 'Khách yvn', null), ['new', 1, false]);
  assert.match(screen, /const more = mine\.again && draftNow\.current !== mine\.draft;/);
});
// Phần cuối của một dòng: chạy đúng mã trong màn, ghi lại thứ tự
const ending = async ({ again, now, mounted = true }) => {
  const body = screen.split('}).finally(async () => {')[1].split('\n    });')[0], log = [];
  let go;
  const mine = { again, draft: 'Chị Huỳnh 0361', line: {} }, sentName = { current: mine };
  const redrawn = () => { log.push('đợi vẽ'); return mounted ? new Promise((r) => { go = r; }) : Promise.resolve(); };
  const job = new Function('mine', 'draftNow', 'sentName', 'redrawn', 'commitNow', 'settle', 'carried', 'setFinding', 'setLineBusy', 'onLineSaved', `return (async () => {${body}\n})()`)(
    mine, { current: now }, sentName, redrawn, { current: () => log.push(`lưu tiếp, ${sentName.current ? 'còn giữ chỗ' : 'chỗ trống'}`) }, () => {}, {}, () => {}, () => {}, () => log.push('báo'));
  await new Promise(r => setTimeout(r, 5));
  const held = sentName.current === mine;
  go?.();
  await job;
  return { log, held };
};
test('gõ thêm một dòng trong lúc khách đang được gắn: đợi màn vẽ khách đó rồi mới đọc dòng mới', async () => {
  assert.deepEqual(await ending({ again: true, now: 'Chị Huỳnh 0361 em' }), { log: ['báo', 'đợi vẽ', 'lưu tiếp, chỗ trống'], held: true });
  assert.deepEqual((await ending({ again: true, now: 'Chị Huỳnh 0361' })).log, ['báo'], 'không gõ gì mới');
  assert.deepEqual(await ending({ again: false, now: null }), { log: ['báo'], held: false });
  assert.deepEqual((await ending({ again: true, now: 'Chị Huỳnh 0361 em', mounted: false })).log, ['báo', 'đợi vẽ', 'lưu tiếp, chỗ trống']);
  assert.match(screen, /useEffect\(\(\) => \{ redraw\?\.go\(\); return \(\) => redraw\?\.go\(\); \}, \[redraw\]\);/, 'rời màn giữa chừng cũng đi tiếp, không treo');
});
test('"Vẫn lưu" xong mà đã gõ tiếp: màu không chạy', async () => {
  const body = screen.split('mine.placed = reading.then(async (x) => {')[1].split('\n    });')[0];
  const run = async (now, hushed = true, ok = true) => { let lit = 0, off = 0; await new Function('x', 'place', 'mine', 'sweep', 'hushed', 'draftNow', 'giveBack', 'keep', `return (async () => {${body}\n})()`)(
    { codes: { ids: ['s1'] } }, async () => ok, { line: {}, draft: 'Khách', light: () => { lit++; } }, { stop: () => { off++; } }, { current: hushed }, { current: now }, () => {}, () => {}); return [lit, off]; };
  assert.deepEqual(await run('Khách'), [1, 0]);
  assert.deepEqual(await run('Khách a'), [0, 0]);
  assert.deepEqual(await run('Khách', false), [0, 0], 'không có câu hỏi thì màu đã chạy từ lúc Enter');
  assert.deepEqual(await run('Khách', true, false), [0, 1]);
});
test('dòng gõ thêm còn đúng số vừa gắn khách: giữ khách đó, không báo "đổi tên", không lưu tên kèm số', async () => {
  const body = screen.split('const commitPhone = async (draft, typed, line) => {')[1].split('\n  };')[0], log = [];
  const run = async (carried) => { log.length = 0; const own = { id: 'k1', name: 'Chị Huỳnh' }, say = x => (...a) => { log.push(`${x} ${a[0]?.name || a[0]}`); };
    const env = { linking: {}, linkTo: say('gắn'), lookTurn: { current: 0 }, customerOf: b => b.customers, contactNow: { current: { customers: own } }, found: null, look: async () => ({}), mounted: { current: true }, draftNow: { current: 'Huỳnh 0361' },
      decide: () => ({ kind: 'ask', rows: [own] }), carried: { current: carried }, done: say('xong'), tellKept: say('báo'), askSwap: async () => null, offers: () => false, saveName: say('lưu tên'), setChoices() {}, tell: say('báo') };
    await new Function(...Object.keys(env), 'draft', 'typed', 'line', `return (async () => {${body}\n})()`)(...Object.values(env), 'Huỳnh 0361', { digits: '0361', name: 'Huỳnh' }, {}); return [...log]; };
  assert.deepEqual(await run('0361'), ['xong Huỳnh 0361']);
  assert.match((await run(null))[0], /^báo Số 0361 là của Chị Huỳnh/, 'gõ một dòng riêng thì vẫn báo như trước');
  assert.match(screen, /finally \{ carried\.current = null; \}/);
});
test('màn đóng đúng lúc vừa bắt đầu đợi vẽ: không treo, dòng gõ thêm vẫn được lưu', async () => {
  const body = screen.split('const redrawn = async () => {')[1].split('\n  };')[0];
  const run = async ({ mounted, onSet }) => { const m = { current: mounted }; let set = 0;
    const job = new Function('mounted', 'setRedraw', 'wait', `return (async () => {${body}\n})()`)(m, (x) => { set++; onSet?.(x, m); }, ms => new Promise(r => setTimeout(r, ms)));
    const end = await Promise.race([job.then(() => 'xong'), new Promise(r => setTimeout(() => r('treo'), 200))]); m.current = false; return [end, set]; };
  assert.deepEqual(await run({ mounted: true, onSet: (x, m) => { m.current = false; } }), ['xong', 1], 'effect không bao giờ chạy');
  assert.deepEqual(await run({ mounted: true, onSet: x => setTimeout(x.go, 5) }), ['xong', 1]);
  assert.deepEqual(await run({ mounted: false }), ['xong', 0]);
  assert.deepEqual(await run({ mounted: true }), ['treo', 1], 'màn còn đó thì đợi đúng lần vẽ, dù chậm');
});
test('"0361" còn đang gắn khách mà gõ thêm "em": đợi khách đó, không lưu tên, không báo "Khách của lịch này vừa đổi"', async () => {
  const body = screen.split('const commitPhone = async (draft, typed, line) => {')[1].split('\n  };')[0];
  const run = async (ok, line, digits = '0361') => { const log = [], say = x => () => { log.push(x); };
    const env = { linking: { current: { digits: '0361', job: Promise.resolve(ok) } }, linkTo: async () => { log.push('gắn'); return true; }, lookTurn: { current: 0 }, customerOf: () => null, contactNow: { current: {} }, found: null, look: async () => ({}), mounted: { current: true }, draftNow: { current: 'x' },
      decide: () => ({ kind: 'pick', customer: { id: 'k1' } }), carried: { current: null }, done: say('xong'), tellKept: say('báo'), askSwap: async () => null, offers: () => false, saveName: say('lưu tên'), setChoices() {}, tell: say('báo') };
    await new Function(...Object.keys(env), 'draft', 'typed', 'line', `return (async () => {${body}\n})()`)(...Object.values(env), 'x', { digits }, line); return log; };
  assert.deepEqual(await run(true, {}), ['xong']);
  assert.deepEqual(await run(undefined, {}), ['gắn'], 'lần trước chưa gắn được: tự gắn');
  assert.deepEqual(await run(true, {}, '1712'), ['gắn'], 'số khác');
  assert.deepEqual(await run(true, undefined), ['gắn'], 'không có mã: như trước');
});
test('đang lưu dòng có sửa cả tên: ô giữ tên vừa gõ, không trở về tên cũ; chỉ các mã rời đi', () => {
  const at = (text, base = '', saved = 'Khách A', more = {}) => readCodes({ text, base, saved, services, staff, today: '2026-12-30', now: 600, viewDate: '2026-12-30', open: '08:00', close: '22:00', ...more });
  for (const linked of [false, true]) for (const [text, seen, saves] of [['Lan 0361 yvn yvv 19h vy', 'Lan 0361', 'Khách A 0361'], ['Tuấn 0361 yvn 19h', 'Tuấn 0361', 'Khách A 0361'], ['Lan yvn 19h', 'Lan', 'Khách A'], ['chị Lan 0361', 'chị Lan 0361', 'Khách A 0361']]) {
    const r = at(text, '', 'Khách A', { linked });
    assert.deepEqual([r.typed, r.rest], [seen, saves], text);
    assert.ok(!leaving(text, r.typed, r.lit).some(s => /Lan|Tuấn|0361/.test(text.slice(s.start, s.end))), 'tên và số không mờ đi');
  }
  const same = at('Khách A 0361 yvn xyz', 'Khách A');
  assert.deepEqual([same.typed, same.rest], ['Khách A 0361', 'Khách A 0361'], 'tên không bị sửa: như trước');
  assert.equal(at('Hoa 0361 yvn', '', 'Khách').typed, 'Hoa 0361');
  assert.equal(at('yvn').typed, 'Khách A', 'xóa hết tên, chỉ gõ mã: không để ô trống');
  const step = screen.split('const reading = read().then(')[1].split('return { rest, codes: r, back };')[0];
  assert.match(step, /leaving\(text, r\.typed, r\.lit\)/);
  assert.match(step, /sayAs\(r\.typed === rest \? null : \{ draft: left, text: r\.typed \}\);\n\s+keep\(left, \[\]\);/, 'cùng một lần vẽ với lúc chữ đổi');
  assert.match(screen, /const nameText = saying \?\? nameDraft \?\? shownName;/);
});
test('lưu xong dòng có sửa cả tên: gắn được khách thì ô hết chữ gõ, không gắn được thì chữ vừa gõ ở lại', async () => {
  const body = screen.split('const unsay = async (reading) => {')[1].split('\n  };')[0];
  const run = async ({ drawn, real = drawn, said, mounted = true }) => { const st = { draft: real, said, base: 'x' };
    await new Function('reading', 'saidNow', 'mounted', 'draftNow', 'setNameBase', 'setNameOff', 'moveOff', 'setNameDraft', 'document', 'nameRef', 'morph', 'snapName', 'sayAs', `return (async () => {${body}\n})()`)(
      Promise.resolve({ back: { base: '', off: [], text: 'Lan 0361 yvn' } }), { current: said }, { current: mounted }, { current: drawn }, (v) => { st.base = v; }, () => {}, () => [], (f) => { st.draft = f(st.draft); }, { activeElement: null }, { current: {} }, {}, () => null, (v) => { st.said = v; });
    return st; };
  const said = { draft: 'Khách A 0361', text: 'Lan 0361' };
  assert.deepEqual(await run({ drawn: 'Khách A 0361', real: null, said }), { draft: null, said: null, base: '' }, 'vừa gắn xong mà màn chưa kịp vẽ lại');
  assert.deepEqual(await run({ drawn: 'Khách A 0361', said }), { draft: 'Lan 0361', said: null, base: '' }, 'lưu lỗi: Enter lần nữa đọc lại đúng chữ đó');
  assert.deepEqual(await run({ drawn: null, said: { draft: null, text: 'Lan' } }), { draft: null, said: null, base: 'x' }, 'không có số: tên không đổi');
  assert.deepEqual(await run({ drawn: 'Lan 0361 em', said }), { draft: 'Lan 0361 em', said, base: 'x' }, 'đã gõ tiếp: không đụng tới');
});
test('gắn khách bị lỗi thì số đó chưa tính là đã tự chọn: Enter lần nữa gắn luôn. Đã gắn rồi "Hoàn tác" thì vẫn hỏi', async () => {
  const body = screen.split('const linkTo = async (customer, digits, knew = customerOf(contactNow.current), still = () => true, line = undefined) => {')[1].split('\n  };\n  const chooseCustomer')[0];
  const run = async (ok, had = []) => { const offered = { current: new Set(had) }, off = () => {};
    const env = { draftNow: { current: 'Lan 0361' }, mounted: { current: true }, customerOf: () => null, contactNow: { current: {} }, saveName: off, tell: off, tellKept: off, onLookAgain: async () => ({}), setChoices: off, askSwap: off, offered, onAutoSave: async () => ok, phoneInName: () => null, setLanded: off, document: {}, nameRef: {}, morph: {}, seenAs: x => x, snapName: off, fadeOut: off, done: off };
    const got = await new Function(...Object.keys(env), 'customer', 'digits', 'knew', 'still', 'line', `return (async () => {${body}\n})()`)(...Object.values(env), { id: 'k1' }, '0361', undefined, () => true, {});
    return [got, [...offered.current]]; };
  assert.deepEqual(await run(false), [undefined, []]);
  assert.deepEqual(await run(true), [true, ['0361']]);
  assert.deepEqual(await run(false, ['0361']), [undefined, ['0361']], 'đã từng gắn rồi hoàn tác');
});
test('lưu các mã mà mất mạng hoặc máy chủ lỗi: cả dòng trở về ô; máy chủ từ chối thì không', () => {
  const code = /if \(line && .*?\) line\.unsent = true;/.exec(read('../Bookings.jsx'))[0];
  const unsent = status => { const line = {}; new Function('line', 'err', code)(line, { status }); return !!line.unsent; };
  assert.deepEqual([undefined, 0, 500, 502, 503].map(unsent), [true, true, true, true, true]);
  assert.deepEqual([400, 403, 409].map(unsent), [false, false, false]);
});
test('bấm một khách trong danh sách khi trên dòng còn mã: lưu cả dòng rồi gắn khách đó, mã không mất (chủ 31/12)', async () => {
  const body = screen.split('const pickOffered = async (c) => {')[1].split('\n  };')[0], mai = { id: 'k6' };
  const run = async ({ codes, saving, after = {}, c = mai }) => { const log = [], chosen = { current: { digits: 'cũ' } }, draftNow = { current: 'Chi Mai 5091 yvv' }, contactNow = { current: {} }, sentName = { current: null };
    const line = { get job() { if (!saving && !codes) return undefined; return Promise.resolve().then(() => { log.push(`lưu dòng, khách ${chosen.current?.customer.id}`); draftNow.current = after.draft ?? null; contactNow.current = { customers: after.linked || null }; if (after.linked) chosen.current = null; }); } };
    if (saving) sentName.current = line;
    const env = { chosen, sentName, draftNow, contactNow, codesNow: codes ? { lit: [{}] } : { lit: [] }, offer: { digits: '5091' }, chooseCustomer: x => log.push(`như trước ${x?.id}`), document: { activeElement: null }, nameRef: {}, commitNow: { current: () => { sentName.current = line; } }, redrawn: async () => {}, mounted: { current: true }, customerOf: b => b.customers, linkTo: x => log.push(`gắn ${x.id}`) };
    await new Function(...Object.keys(env), 'c', `return (async () => {${body}\n})()`)(...Object.values(env), c); return [log, chosen.current?.customer?.id ?? null]; };
  assert.deepEqual(await run({ codes: true, after: { linked: mai } }), [['lưu dòng, khách k6'], null]);
  assert.deepEqual(await run({ saving: true, after: { linked: mai } }), [['lưu dòng, khách k6'], null], 'dòng đang lưu: không gắn hai lần');
  assert.deepEqual(await run({ saving: true }), [['lưu dòng, khách k6', 'gắn k6'], null], 'dòng lưu xong trước khi kịp bấm');
  assert.deepEqual(await run({ codes: true, after: { draft: 'Chi Mai 5091 yvv' } }), [['lưu dòng, khách k6'], 'k6'], 'chưa lưu được: chữ còn đó, Enter lần nữa gắn khách này');
  assert.deepEqual((await run({ codes: false }))[0], ['như trước k6']);
  assert.deepEqual((await run({ codes: true, c: null }))[0], ['như trước undefined'], '"Khách mới"');
  assert.match(screen, /onPick=\{pickOffered\}/);
  assert.match(screen.split('const decide = (typed, list) => {')[1].split('\n  };')[0], /if \(chosen\.current\?\.digits === typed\.digits\) return \{ kind: 'pick', customer: chosen\.current\.customer \};/);
});
test('chọn khách từ màn Chọn khách khi mã còn trong ô: chỉ bỏ số, mã ở lại', () => {
  const body = screen.split('const dropDigits = () => {')[1].split('\n  };')[0];
  const run = (lit, saving = null) => { let text = 'Chi Mai 5091 tbc'; new Function('closeOffer', 'chosen', 'typedPhone', 'codesNow', 'sentName', 'nameDraft', 'nameOff', 'moveOff', 'setNameOff', 'setNameDraft', body)(() => {}, {}, { start: 8, end: 12 }, { lit }, { current: saving }, text, [], () => [], () => {}, (v) => { text = v; }); return text; };
  assert.equal(run([{}]).replace(/\s+/g, ' '), 'Chi Mai tbc');
  assert.equal(run([]), null);
  assert.equal(run([{}], {}), null, 'mã đang lưu rồi');
});
