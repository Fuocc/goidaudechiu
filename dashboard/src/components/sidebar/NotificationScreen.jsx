import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowCounterClockwise, CaretLeft, CheckSquareOffset, EnvelopeSimple, Eraser, Gear, X } from '@phosphor-icons/react';
import { useBackClose } from '../../hooks/useBackClose';
import { usePhoneTopColor } from '../../hooks/usePhoneTopColor';
import { LEVEL } from '../../utils/backLayers';
import { TOP_LEVEL } from '../../utils/phoneTopColor';
import { phoneToast } from '../phoneToast';
import { createNotifCards } from './notifCards';
import { PullIcon, PullLine } from '../PullRefresh';
import { usePullRefresh } from '../../hooks/usePullRefresh';
import { PULL } from '../../utils/pullRefresh';
import '../../styles/notifications.css';

// Màn Thông báo trên điện thoại (Figma N1–N5, #57). Máy tính vẫn dùng NotificationPanel.
// React dựng khung và các trạng thái (đang tải, trống, lỗi); danh sách thẻ và mọi chuyển động ở notifCards.js.
export default function NotificationScreen({ items, loading, failed, closing, onBack, onSettings, onRetry, onRefresh, onRead, onRemove, onOpen }) {
  const [view, setView] = useState({ total: 0, shown: 0, only: false });
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef(null), list = useRef(null), filter = useRef(null), icons = useRef(null);
  const menu = useRef(null), menuBg = useRef(null), menuSheet = useRef(null), menuRead = useRef(null), menuReadText = useRef(null), menuDelete = useRef(null);
  const cards = useRef(null);
  const on = useRef({});
  on.current = { read: onRead, remove: onRemove, open: onOpen };

  usePhoneTopColor(true, root, TOP_LEVEL.notifications);
  usePullRefresh(!closing && !menuOpen, root, list, onRefresh, PULL.near);
  useBackClose(menuOpen, () => cards.current?.closeMenu(), LEVEL.sheet);

  useLayoutEffect(() => {
    const icon = k => icons.current.querySelector(`[data-icon="${k}"] svg`);
    cards.current = createNotifCards({
      list: list.current, filter: filter.current, toast: phoneToast,
      menu: menu.current, menuBg: menuBg.current, menuSheet: menuSheet.current, menuRead: menuRead.current, menuReadText: menuReadText.current, menuDelete: menuDelete.current,
      icons: { delete: icon('delete'), read: icon('read'), unread: icon('unread') }
    }, {
      read: (id, read) => on.current.read(id, read),
      remove: ids => on.current.remove(ids),
      open: n => on.current.open(n),
      menu: setMenuOpen,
      state: next => setView(v => (v.total === next.total && v.shown === next.shown && v.only === next.only ? v : next))
    });
    return () => { cards.current.destroy(); cards.current = null; };
  }, []);
  useEffect(() => { cards.current?.setItems(items); }, [items]);

  // Đã có danh sách thì tải lại âm thầm, không quay về khung chờ
  const none = view.total === 0;
  const waiting = loading && items.length === 0;
  const empty = !waiting && none && !view.only;

  return (
    <div className={`nt${closing ? ' closing' : ''}`} ref={root} data-pull-frame role="dialog" aria-label="Thông báo">
      <div className="nt-top" data-pull="move">
        <PullIcon />
        <button type="button" className="nt-ib tap" aria-label="Quay lại" onClick={onBack}><CaretLeft size={24} /></button>
        <h1 className="nt-title">Thông báo</h1>
        <button type="button" className="nt-ib nt-gear tap" aria-label="Cài đặt thông báo" onClick={onSettings}><Gear size={24} /></button>
      </div>
      <div className="nt-body" data-pull="move">
        <PullLine />
        <div className="nt-list" ref={list} />
        {waiting && (
          <div className="nt-state" aria-busy="true" aria-label="Đang tải thông báo">
            {[0, 1, 2, 3].map(i => (
              <div className="nt-sk" key={i}>
                <div><u style={{ width: 24 }} /><u style={{ width: 68 }} /><u style={{ width: 24, marginLeft: 'auto' }} /></div>
                <u style={{ width: 252 }} /><u style={{ width: 178 }} />
              </div>
            ))}
          </div>
        )}
        {empty && (
          <div className="nt-state">
            <button type="button" className="nt-empty tap" onClick={onRetry}>
              <b>{failed ? 'Không tải được thông báo' : 'Chưa có thông báo'}</b>
              <em>Nhấn để thử lại</em>
              <span className="nt-again"><ArrowCounterClockwise size={20} /></span>
            </button>
          </div>
        )}
        {!waiting && view.only && view.shown === 0 && <p className="nt-none" role="status">Không có thông báo chưa đọc</p>}
      </div>
      <div className={`nt-fw${empty ? ' off' : ''}`} data-pull="off">
        <button type="button" className="nt-f tap" ref={filter} aria-pressed="false"><i /><span>Chưa đọc</span><X size={24} /></button>
      </div>

      <div className="nt-menu" ref={menu}>
        <div className="nt-menu-bg" ref={menuBg} />
        <div className="nt-menu-s" ref={menuSheet} role="dialog" aria-label="Thao tác với thông báo">
          <u />
          <button type="button" className="nt-op tap" ref={menuRead}><CheckSquareOffset size={20} /><span ref={menuReadText} /></button>
          <button type="button" className="nt-op tap" ref={menuDelete}><Eraser size={20} /><span>Xóa thông báo</span></button>
        </div>
      </div>

      <div hidden ref={icons}>
        <span data-icon="delete"><Eraser size={24} /></span>
        <span data-icon="read"><CheckSquareOffset size={24} /></span>
        <span data-icon="unread"><EnvelopeSimple size={24} /></span>
      </div>
    </div>
  );
}
