import { guardRelease } from '../../utils/holdGuard.js';
import { createBin } from './notifBin.js';
import { createInbox } from './notifInbox.js';
import { cardText, groupByDay, initialOf, timeLabel } from './notifList.js';
import { EXIT, SWIPE, bounce, exitMs, glide, glideAt, glideSpeed, iconPop, iconScale, isCaught, isFastExit, spring, swipeAxis, swipeResult, zeroStop } from './notifMotion.js';

// Danh sách thẻ của màn Thông báo trên điện thoại (#57): vuốt trái xóa, vuốt phải đánh dấu đọc, giữ tay mở khay, lọc chưa đọc.
// Phần này tự quản DOM trong `list` (React chỉ dựng khung trống): thẻ phải nối tiếp đúng vị trí và vận tốc khi bị ngắt giữa chừng,
// và các thẻ đang rời đi vẫn nằm trong khung một lúc. Chuyển động chép nguyên bản vuốt thử đã duyệt (page-v7), số ở notifMotion.js.
//
// el: { list, toast, toastText, undo, filter, menu, menuBg, menuSheet, menuRead, menuReadText, menuDelete, icons: { delete, read, unread } }
// on: { read(id, read), remove(ids), open(n), menu(open), state({ total, shown, only }) }

const FRAME = 1000 / 60;
const HOLD_MS = 430;
const X = p => ({ transform: `translate3d(${p.toFixed(2)}px,0,0)` });
const Y = p => ({ transform: `translate3d(0,${p.toFixed(2)}px,0)` });
const S = p => ({ transform: `scale(${(1 - p).toFixed(3)})` });
const buzz = (n) => { try { navigator.vibrate?.(n); } catch { /* máy không rung được */ } };
const shiftX = el => new DOMMatrix(getComputedStyle(el).transform).m41;
const sizeOf = el => new DOMMatrix(getComputedStyle(el).transform).a;
const size = p => ({ transform: `scale(${p.toFixed(3)})` });
const make = (cls, tag = 'div') => Object.assign(document.createElement(tag), { className: cls });
const clamp01 = v => Math.max(0, Math.min(1, v));

export function createNotifCards(el, on) {
  const P = el.list;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const rows = new Map(); // id thông báo → thẻ
  const days = new Map(); // nhãn ngày → vạch ngày
  const rowOf = new WeakMap(); // phần tử → thẻ
  const moving = new WeakMap(); // phần tử → { y, v, a }: đang trượt lên / xuống
  const timers = new Set();
  let order = []; // phần tử theo đúng thứ tự danh sách, gồm cả thẻ đang chờ hoàn tác
  let only = false;
  let dead = false;
  let settling = 0; // thẻ vừa đánh dấu đang bật về, lát nữa danh sách mới xếp lại
  let lost = 0; // phần cuộn bị mất khi xóa ở cuối danh sách, để hoàn tác trả lại

  const later = (f, ms) => {
    const t = setTimeout(() => { timers.delete(t); f(); }, ms);
    timers.add(t);
    return t;
  };
  const run = (node, frames, options) => {
    const a = node.animate(frames, { fill: 'none', easing: 'linear', ...options });
    if (still) a.finish();
    return a;
  };
  const play = (node, path, f) => run(node, path.map(f), { duration: (path.length - 1) * FRAME });

  // ---- Danh sách trượt ----
  const isOut = e => e.classList.contains('out');
  const kids = () => [...P.children].filter(e => !e.hidden && !isOut(e));
  const motionOf = (e) => {
    const m = moving.get(e);
    if (!m || m.a.playState === 'finished' || m.a.playState === 'idle') return [0, 0];
    const t = (m.a.currentTime || 0) / 1000;
    return [glideAt(m.y, m.v, t), glideSpeed(m.y, m.v, t)];
  };
  const stop = (e) => { moving.get(e)?.a.cancel(); moving.delete(e); };
  const slide = (e, y, v) => {
    moving.delete(e);
    if (Math.abs(y) < 0.5 && Math.abs(v) < 20) return;
    moving.set(e, { y, v, a: play(e, glide(y, v), Y) });
  };
  // Đo chỗ cũ, dừng các chuyển động đang chạy, đổi bố cục, rồi nối tiếp từ đúng vị trí và vận tốc cũ.
  // Trả về các phần tử vừa hiện ra.
  const flip = (change) => {
    const old = new Map(kids().map(e => [e, [e.getBoundingClientRect().top, motionOf(e)[1]]]));
    old.forEach((_, e) => stop(e));
    change();
    const shown = kids();
    const has = new Set(shown);
    const top = P.getBoundingClientRect().top - P.scrollTop + 1;
    const y = new Map(shown.map(e => [e, old.has(e) ? old.get(e)[0] - e.getBoundingClientRect().top : null]));
    old.forEach(([t], e) => {
      if (has.has(e) || isOut(e) || still) return;
      const ghost = e.cloneNode(true);
      ghost.hidden = false;
      ghost.classList.add('out');
      ghost.style.cssText = `position:absolute;left:11px;right:11px;top:${t - top}px;margin:0`;
      P.append(ghost);
      run(ghost, [{ opacity: 1 }, { opacity: 0 }], { duration: rowOf.has(e) ? 140 : 60, easing: 'ease-out', fill: 'forwards' }).onfinish = () => ghost.remove();
    });
    const added = [];
    y.forEach((d, e) => { if (d === null) added.push(e); else slide(e, d, old.get(e)[1]); });
    return added;
  };
  const fadeIn = es => es.forEach(e => run(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }));

  // Thẻ nào hiện (lọc chưa đọc), vạch ngày nào còn thẻ bên dưới
  const place = () => {
    let total = 0, shown = 0;
    let day = null, any = false;
    const endDay = () => { if (day) day.hidden = !any; };
    order.forEach((e) => {
      const r = rowOf.get(e);
      if (!r) { endDay(); day = e; any = false; return; }
      e.hidden = only && r.n.read;
      if (!e.isConnected || isOut(e)) return;
      total++;
      if (!e.hidden) { shown++; any = true; }
    });
    endDay();
    on.state({ total, shown, only });
  };
  const sync = () => fadeIn(flip(place));
  const insert = (e) => {
    const i = order.indexOf(e);
    const list = [...P.children].filter(x => !isOut(x));
    const before = list.find(x => order.indexOf(x) > i) || null;
    if (list.includes(e) && (list[list.indexOf(e) + 1] || null) === before) return; // đã đúng chỗ
    P.insertBefore(e, before);
  };

  // ---- Thông báo đen "Đã xóa", hoàn tác ----
  let toastMove = null;
  const say = (text) => {
    toastMove?.cancel();
    el.toastText.textContent = text;
    const showing = el.toast.style.visibility === 'visible';
    el.toast.style.visibility = 'visible';
    if (!showing) toastMove = play(el.toast, spring(-84, 0, 3, 26), Y);
    else run(el.toastText, [{ opacity: 0.3 }, { opacity: 1 }], { duration: 180 });
  };
  const hideToast = () => {
    lost = 0;
    if (dead || el.toast.style.visibility !== 'visible') return;
    const a = toastMove = run(el.toast, [Y(0), Y(-84)], { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    a.onfinish = () => { el.toast.style.visibility = 'hidden'; a.cancel(); };
  };
  const send = (ids) => { inbox.sent(ids); on.remove(ids); };
  const bin = createBin({ commit: send, onClose: hideToast });
  const undo = () => {
    const up = P.scrollTop + P.clientHeight >= P.scrollHeight - 2 ? lost : 0;
    const back = bin.undo().map(id => rows.get(id)).filter(Boolean);
    if (!back.length) return;
    back.forEach(r => r.settle?.(true));
    flip(() => {
      back.forEach((r) => { r.el.classList.remove('out'); r.el.style.cssText = ''; insert(r.el); });
      place();
      P.scrollTop += up;
    });
    back.filter(r => !r.el.hidden).sort((a, b) => order.indexOf(a.el) - order.indexOf(b.el)).forEach((r, i) => r.enter(20 + i * 45));
  };

  // ---- Khay khi giữ tay ----
  let held = null, sheetMove = null, bgMove = null, pressed = null, leaving = false;
  const openMenu = (r) => {
    held = r; pressed = null; leaving = false;
    el.menuReadText.textContent = r.n.read ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc';
    el.menu.style.visibility = 'visible';
    el.menuSheet.style.transform = '';
    el.menuBg.style.opacity = 1;
    bgMove?.cancel(); sheetMove?.cancel();
    bgMove = run(el.menuBg, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    sheetMove = play(el.menuSheet, spring(el.menuSheet.offsetHeight - 60, 0, 6, 16), Y);
    on.menu(true);
  };
  const closeMenu = (from = 0, v = 0, then) => {
    const r = held;
    if (!r || leaving) return;
    leaving = true;
    const h = el.menuSheet.offsetHeight;
    sheetMove?.cancel();
    const a = sheetMove = run(el.menuSheet, [Y(from), Y(h)], { duration: Math.max(160, Math.min(260, (h - from) / Math.max(1, v))), easing: 'cubic-bezier(.3,0,.6,1)', fill: 'forwards' });
    const b = bgMove = run(el.menuBg, [{ opacity: getComputedStyle(el.menuBg).opacity }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    r.el.classList.remove('held');
    on.menu(false);
    a.onfinish = () => {
      held = null;
      el.menu.style.visibility = 'hidden';
      el.menuSheet.style.transform = '';
      a.cancel(); b.cancel();
      el.menuBg.style.opacity = 0;
      idle();
    };
    if (then) later(() => then(r), 120);
  };
  // Chỉ nhận bấm khi cú đặt tay bắt đầu ngay trên mục đó, sau khi khay đã mở. Bàn phím / trình đọc màn hình (detail 0) luôn được.
  const tapped = (e, key) => { const ok = pressed === key || !e.detail; pressed = null; return ok; };
  const press = key => () => { pressed = key; };
  const pickRead = (e) => { if (tapped(e, 'read')) closeMenu(0, 0, r => r.flag()); };
  const pickDelete = (e) => { if (tapped(e, 'delete')) closeMenu(0, 0, r => r.remove(0, 0)); };
  const tapBg = (e) => { if (tapped(e, 'bg')) closeMenu(); };
  // Kéo khay xuống để đóng
  let pull = null;
  const sheetDown = (e) => {
    if (leaving || e.target.closest('button')) return;
    pull = { y: e.clientY, d: 0, q: [[e.clientY, e.timeStamp]] };
    try { el.menuSheet.setPointerCapture(e.pointerId); } catch { /* không sao */ }
  };
  const sheetDrag = (e) => {
    if (!pull) return;
    sheetMove?.cancel();
    let d = e.clientY - pull.y;
    if (d < 0) d = -6 * Math.log(1 - d / 12);
    pull.d = d;
    pull.q.push([e.clientY, e.timeStamp]);
    while (pull.q.length > 2 && e.timeStamp - pull.q[0][1] > 80) pull.q.shift();
    el.menuSheet.style.transform = Y(d).transform;
    el.menuBg.style.opacity = Math.max(0, 1 - Math.max(0, d) / el.menuSheet.offsetHeight);
  };
  const sheetUp = () => {
    if (!pull) return;
    const { d, q } = pull;
    pull = null;
    const a = q[0], b = q[q.length - 1];
    const v = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
    if (d > 70 || (d > 10 && v > 0.5)) { closeMenu(d, v); return; }
    el.menuSheet.style.transform = '';
    el.menuBg.style.opacity = 1;
    if (d) sheetMove = play(el.menuSheet, spring(d, 0, 4, 17), Y);
  };

  // ---- Một thẻ ----
  let touching = null; // thẻ đang có ngón tay
  const createRow = (first) => {
    const box = make('nt-row'), under = make('nt-under'), label = make('nt-under-l'), card = make('nt-card');
    const shade = make('nt-shade'), grey = make('nt-grey'), head = make('nt-h'), body = make('nt-b');
    const avatar = make('nt-av', 'span'), name = make('nt-nm', 'span'), nameText = make('nt-nm-t', 'span'), off = make('nt-nm-x', 'span');
    const time = make('nt-tm', 'span'), badge = make('nt-bd', 'span'), text = make('', 'p'), note = make('', 'p');
    under.setAttribute('aria-hidden', 'true');
    avatar.setAttribute('aria-hidden', 'true');
    under.append(label);
    name.append(nameText, off);
    head.append(avatar, name, time, badge);
    body.append(text, note);
    card.append(shade, grey, head, body);
    box.append(under, card);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');

    const row = { el: box, n: first, busy: false, settle: null };
    rowOf.set(box, row);
    rows.set(first.id, row);

    row.paint = (n, now) => {
      row.n = n;
      const t = cardText(n);
      avatar.textContent = initialOf(t.name);
      nameText.textContent = t.name;
      off.textContent = t.cancelled ? ' hủy' : '';
      time.textContent = timeLabel(n.createdAt, now);
      badge.textContent = n.numGuests || 1;
      text.textContent = t.body;
      note.textContent = `Note: ${t.note}`;
      note.hidden = !t.note;
      card.classList.toggle('read', !!n.read);
    };
    row.paint(first, new Date());

    let s = null; // lần chạm đang diễn ra
    let axis = '', x = 0, path = [], side = '', far = false;
    let cardMove = null, underMove = null, iconMove = null, holdTimer = 0, moved = false;
    const rest = () => {
      cardMove = null;
      underMove?.cancel(); underMove = null;
      far = false; side = '';
      under.className = 'nt-under';
      shade.style.opacity = 0;
      box.classList.remove('go', 'in');
    };
    // Qua mốc xóa / đánh dấu: biểu tượng nảy từ cỡ đang có và máy rung nhẹ
    const lit = (v, quiet) => {
      if (v === far) return;
      far = v;
      const icon = label.firstElementChild;
      const path = iconPop(sizeOf(icon), v);
      iconMove?.cancel();
      icon.style.transform = size(path[path.length - 1]).transform;
      const a = iconMove = play(icon, path, size);
      a.onfinish = () => { if (iconMove === a) iconMove = null; };
      if (v && !quiet) buzz(8);
    };
    const put = (v) => {
      x = v;
      card.style.transform = X(v).transform;
      const k = v < 0 ? 'd' : 'k';
      if (k !== side) {
        rest();
        side = k;
        box.classList.add('go');
        under.className = `nt-under v ${k}`;
        const [icon, word] = k === 'd' ? ['delete', 'Xóa'] : row.n.read ? ['unread', 'Chưa đọc'] : ['read', 'Đã đọc'];
        iconMove?.cancel(); iconMove = null;
        const w = make('', 'span');
        w.textContent = word;
        label.replaceChildren(el.icons[icon].cloneNode(true), w);
      }
      const w = box.offsetWidth, a = Math.abs(v), p = Math.min(1, a / 64), past = a > w * SWIPE.part;
      label.style.opacity = p;
      if (!past && !far && !iconMove) label.firstElementChild.style.transform = size(iconScale(a, w)).transform;
      label.style.transform = X((k === 'd' ? 1 : -1) * (1 - p) * 14).transform;
      shade.style.opacity = Math.min(1, a / 40);
      lit(past);
    };
    const back = (from, v) => {
      card.style.transform = '';
      const o = spring(from, v, bounce(from), 18);
      const z = zeroStop(o, from);
      cardMove = play(card, o, X);
      if (side) {
        underMove = run(under, [{ opacity: 1, offset: 0 }, { opacity: 1, offset: z }, { opacity: 0, offset: z }, { opacity: 0, offset: 1 }], { duration: (o.length - 1) * FRAME, fill: 'forwards' });
      }
      run(shade, [{ opacity: shade.style.opacity || 0 }, { opacity: 0 }], { duration: 300 });
      shade.style.opacity = 0;
      cardMove.onfinish = rest;
    };
    row.enter = (delay) => {
      rest();
      card.style.transform = '';
      box.classList.add('in');
      const o = spring(-box.offsetWidth - 24, 0, 9, 19);
      const t = { duration: (o.length - 1) * FRAME, delay, fill: 'backwards' };
      cardMove = run(card, o.map(X), t);
      run(shade, [{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], t);
      cardMove.onfinish = rest;
    };
    row.flag = () => {
      if (dead) return;
      const read = !row.n.read;
      row.n = { ...row.n, read };
      card.classList.toggle('read', read);
      if (!read) play(badge, spring(0.6, 0, 0.12, 20), S);
      on.read(row.n.id, read);
      if (!only) return;
      settling++;
      later(() => { settling--; sync(); idle(); }, still ? 0 : 340);
    };
    row.remove = (from, v) => {
      if (row.busy || dead) return;
      row.busy = true;
      if (!from) { put(-1); box.classList.add('go'); }
      label.style.opacity = 1;
      label.style.transform = '';
      lit(true, true);
      const out = box.offsetWidth + 28;
      const ms = exitMs(from, v, out);
      card.style.transform = X(-out).transform;
      cardMove = run(card, [X(from), X(-out)], { duration: ms, easing: isFastExit(v) ? EXIT.fastEasing : EXIT.easing });
      later(() => {
        const top = box.offsetTop, h = box.offsetHeight, scroll = P.scrollTop;
        const [y2, v2] = motionOf(box);
        const n = bin.add(row.n.id);
        flip(() => {
          box.classList.remove('go');
          box.classList.add('out');
          box.style.cssText = `position:absolute;top:0;left:11px;right:11px;height:${h}px`;
          place();
        });
        // Danh sách ngắn lại khi đang ở cuối: giữ nguyên chỗ trên màn hình
        const dy = scroll - P.scrollTop;
        lost += dy;
        if (dy) P.querySelectorAll('.out').forEach((e) => { if (e !== box && rowOf.has(e)) e.style.top = `${parseFloat(e.style.top) - dy}px`; });
        box.style.top = `${top - dy}px`;
        slide(box, y2, v2);
        // Màu đỏ khép lại cùng nhịp danh sách trượt lên, luôn đi trước thẻ kế tiếp
        const o = glide(h);
        const A = Math.min(h, Math.max(0, dy)), B = h - A;
        const lead = q => 8 * Math.min(1, q * 4);
        const t = { duration: (o.length - 1) * FRAME, fill: 'forwards' };
        const labelFade = run(label, [{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'forwards' });
        const wipe = run(under, o.map((p) => {
          const q = 1 - p / h;
          const cut = k => (k ? Math.min(h, k * q + lead(q)).toFixed(2) : 0);
          return { clipPath: `inset(${cut(A)}px 0 ${cut(B)}px 0 round 15px)`, opacity: clamp01((p / h - 0.3) / 0.6).toFixed(3) };
        }), t);
        row.settle = (soft) => {
          row.settle = null;
          if (soft && !still) {
            const ghost = box.cloneNode(true), gu = ghost.querySelector('.nt-under'), cs = getComputedStyle(under);
            ghost.style.transform = getComputedStyle(box).transform;
            gu.style.clipPath = cs.clipPath;
            gu.style.opacity = cs.opacity;
            ghost.querySelector('.nt-under-l').remove();
            P.append(ghost);
            run(ghost, [{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'forwards' }).onfinish = () => ghost.remove();
          }
          stop(box);
          if (isOut(box)) box.remove();
          wipe.cancel(); labelFade.cancel();
          card.style.transform = '';
          rest();
          row.busy = false;
          idle();
        };
        if (still) row.settle(); else wipe.onfinish = () => row.settle?.();
        say(n > 1 ? `Đã xóa ${n} thông báo` : 'Đã xóa thông báo');
      }, still ? 0 : ms * EXIT.listStartsAt);
    };

    const down = (e) => {
      if (row.busy || e.button > 0 || e.isPrimary === false) return; // ngón thứ hai không tính
      touching?.drop(); // lần chạm trước bị mất cú nhấc tay
      let at = 0;
      const was = side;
      if (cardMove) { // chụp lại thẻ đang bay, đúng chỗ nó đang ở
        at = shiftX(card);
        cardMove.onfinish = null;
        cardMove.cancel(); cardMove = null;
        underMove?.cancel(); underMove = null;
      }
      moved = false;
      s = { x: e.clientX - at, p: e.clientX, y: e.clientY, id: e.pointerId, caught: false, still: false, d: 0 };
      touching = row;
      axis = Math.abs(at) > 1 ? 'x' : '';
      path = [[e.clientX, e.timeStamp]];
      if (axis) {
        moved = true;
        s.caught = true;
        if (was === (at < 0 ? 'd' : 'k')) { put(at); return; }
        const entering = box.classList.contains('in');
        rest();
        box.classList.toggle('in', entering);
        s.still = true;
        x = at;
        card.style.transform = X(at).transform;
        return;
      }
      rest();
      card.style.transform = '';
      holdTimer = later(() => {
        if (!s || dead) return;
        letGo();
        moved = true;
        buzz(12);
        guardRelease(); // cú nhấc tay không được bấm trúng khay vừa mở
        box.classList.add('held');
        openMenu(row);
      }, HOLD_MS);
    };
    const letGo = () => { s = null; if (touching === row) touching = null; };
    row.drop = () => { clearTimeout(holdTimer); const from = axis === 'x' ? x : 0; axis = ''; x = 0; letGo(); if (from) back(from, 0); };
    const drag = (e) => {
      if (!s || e.pointerId !== s.id) return;
      s.d = e.clientX - s.p;
      let dx = e.clientX - s.x;
      if (!axis) {
        const to = swipeAxis({ dx, dy: e.clientY - s.y, startX: s.p });
        if (!to) return;
        clearTimeout(holdTimer);
        moved = true;
        if (to === 'scroll') { letGo(); idle(); return; }
        axis = 'x';
        s.x += Math.sign(dx) * SWIPE.slop;
        dx = e.clientX - s.x;
        try { box.setPointerCapture(e.pointerId); } catch { /* không sao */ }
      }
      path.push([e.clientX, e.timeStamp]);
      while (path.length > 2 && e.timeStamp - path[0][1] > 80) path.shift();
      if (s.still && Math.abs(e.clientX - s.p) < SWIPE.slop) { x = dx; card.style.transform = X(dx).transform; return; }
      s.still = false;
      put(dx);
    };
    const end = (e, cancelled) => {
      clearTimeout(holdTimer);
      if (!s || e.pointerId !== s.id) return;
      const caught = isCaught(s.caught, s.d, x);
      letGo();
      if (axis !== 'x') { idle(); return; }
      axis = '';
      const a = path[0], b = path[path.length - 1];
      const v = b[1] > a[1] && e.timeStamp - b[1] < 80 ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
      const result = swipeResult({ x, v, w: box.offsetWidth, caught, cancelled });
      const from = x;
      x = 0;
      if (result === 'delete') { row.remove(from, v); return; }
      if (result === 'flag') row.flag();
      back(from, Math.max(-1500, Math.min(1500, v * 1000)));
      idle();
    };
    const open = () => {
      if (moved) { moved = false; return; }
      if (row.busy || dead) return;
      box.classList.add('held');
      later(() => box.classList.remove('held'), 160);
      on.open(row.n);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', drag);
    box.addEventListener('pointerup', e => end(e, false));
    box.addEventListener('pointercancel', e => end(e, true));
    box.addEventListener('contextmenu', e => e.preventDefault());
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      moved = false;
      open();
    });
    return row;
  };

  const dayOf = (label) => {
    let d = days.get(label);
    if (!d) {
      d = make('nt-day');
      const t = make('', 'span');
      t.textContent = label;
      d.append(t);
      days.set(label, d);
    }
    return d;
  };

  // ---- Danh sách mới từ máy chủ ----
  const inUse = () => !!touching || !!held || settling > 0 || [...rows.values()].some(r => r.busy);
  const draw = (items) => {
    const now = new Date();
    const wasEmpty = !order.some(e => e.isConnected);
    const before = order;
    let refilter = false;
    const next = groupByDay(items, now).flatMap(g => [
      ...(g.label ? [dayOf(g.label)] : []),
      ...g.items.map((n) => {
        const r = rows.get(n.id) || createRow(n);
        if (r.n.read !== n.read) refilter = true;
        r.paint(n, now);
        return r.el;
      })
    ]);
    // Thẻ đã rời màn mà vẫn còn trong danh sách, không phải đang chờ hoàn tác: xóa bị lỗi, phải đưa về
    const missing = e => rowOf.has(e) && !e.isConnected && !bin.has(rowOf.get(e).n.id);
    const same = next.length === before.length && next.every((e, i) => e === before[i] && !missing(e));
    if (same && !(only && refilter)) { place(); return; }
    const change = () => {
      order = next;
      const keep = new Set(next);
      before.forEach((e) => { if (!keep.has(e)) e.remove(); });
      rows.forEach((r, id) => { if (!keep.has(r.el)) rows.delete(id); });
      days.forEach((d, label) => { if (!keep.has(d)) days.delete(label); });
      // Thẻ đang chờ hoàn tác vẫn giữ chỗ trong order nhưng không hiện
      next.forEach((e) => {
        const r = rowOf.get(e);
        if (r && bin.has(r.n.id)) return;
        if (missing(e)) { e.classList.remove('out'); e.style.cssText = ''; }
        insert(e);
      });
      place();
    };
    if (wasEmpty) { change(); fadeIn(kids()); } else fadeIn(flip(change));
  };
  const inbox = createInbox({ busy: () => dead || inUse(), draw });
  const idle = inbox.idle;

  // ---- Gắn sự kiện ----
  const toggleFilter = () => {
    only = !only;
    el.filter.classList.toggle('on', only);
    el.filter.setAttribute('aria-pressed', String(only));
    play(el.filter, spring(0.05, 0, 0.012, 22), S);
    P.scrollTo?.({ top: 0, behavior: 'smooth' });
    sync();
  };
  const bound = [
    [el.filter, 'click', toggleFilter], [el.undo, 'click', undo],
    [el.menuRead, 'pointerdown', press('read')], [el.menuRead, 'click', pickRead],
    [el.menuDelete, 'pointerdown', press('delete')], [el.menuDelete, 'click', pickDelete],
    [el.menuBg, 'pointerdown', press('bg')], [el.menuBg, 'click', tapBg],
    [el.menuSheet, 'pointerdown', sheetDown], [el.menuSheet, 'pointermove', sheetDrag],
    [el.menuSheet, 'pointerup', sheetUp], [el.menuSheet, 'pointercancel', sheetUp]
  ];
  bound.forEach(([t, k, f]) => t.addEventListener(k, f));
  const clock = setInterval(() => { // "5 phút trước" vẫn đúng khi để màn mở lâu
    const now = new Date();
    rows.forEach((r) => { if (r.el.isConnected && !r.busy) r.paint(r.n, now); });
  }, 30000);

  return {
    setItems: (list) => { if (!dead) inbox.push(list); },
    closeMenu: () => closeMenu(),
    // Đóng màn: gửi luôn các thẻ đã xóa, kể cả thẻ còn đang bay ra
    destroy: () => {
      if (dead) return;
      dead = true;
      clearInterval(clock);
      timers.forEach(clearTimeout);
      const flying = [...rows.values()].filter(r => r.busy && !bin.has(r.n.id)).map(r => r.n.id);
      bin.close();
      if (flying.length) on.remove(flying);
      bound.forEach(([t, k, f]) => t.removeEventListener(k, f));
      P.replaceChildren();
    }
  };
}
