import { useEffect, useRef } from 'react';
import { CaretLeft, MagnifyingGlass, X } from '@phosphor-icons/react';
import { installTapRipple } from '../../components/motion/tapRipple';
import { usePhoneTopColor } from '../../hooks/usePhoneTopColor';
import { useKeyboardView } from '../../hooks/useKeyboardView';
import { usePullRefresh } from '../../hooks/usePullRefresh';
import { PULL } from '../../utils/pullRefresh';
import { PullIcon, PullLine } from '../../components/PullRefresh';
import { TOP_LEVEL } from '../../utils/phoneTopColor';
import stripes from '../../assets/edit-booking/sheet-stripes.webp';
import '../../styles/service-editor.css';
import '../../styles/select-screen.css';

// Khung chung của các màn "Chọn …" trên điện thoại (Figma Select 58744:989: S2 nhân viên, S3/S4 dịch vụ, S5 giờ).
// Trượt vào từ bên phải. Trên: hình đầu trang (bản dựng sẵn từ Figma) và nút quay lại kính mờ 48px.
// tint = màu nền của hình: kéo xuống thì phần hở ra phía trên là sọc cùng màu, nối liền với hình.
// Dưới: tấm trắng bo 20 gồm phần đầu (tiêu đề + ô tìm, hoặc head tùy ý; false = không có), phần cuộn và thanh dưới cùng.
// onRefresh() → Promise: kéo xuống ở đầu trang để tải lại; chữ đang tìm và thứ đang chọn giữ nguyên. Không có = màn không kéo được (form Thêm khách).
export default function SelectScreen({ open, art, tint, label, title, head, search, onBack, onRefresh, scrollRef, footer, className = '', children }) {
  const inputRef = useRef(null);
  const notchRef = useRef(null);
  const frameRef = useRef(null);
  const ownScrollRef = useRef(null);
  const listRef = scrollRef || ownScrollRef;
  useKeyboardView(open, frameRef, listRef); // gõ: nút dưới cùng nằm sau bàn phím
  usePhoneTopColor(open, notchRef, TOP_LEVEL.picker); // vùng tai thỏ tô bằng .ss-notch
  usePullRefresh(open && !!onRefresh, frameRef, listRef, onRefresh, PULL.near);
  useEffect(() => { installTapRipple(); }, []);

  return (
    <div className={`ss ${className} ${open ? 'open' : ''}`} aria-hidden={!open} data-pull-frame ref={frameRef} role="dialog" aria-label={label || title}>
      <div className="ss-hero" data-pull="move">
        <span className="ss-stripes" style={{ backgroundColor: tint, backgroundImage: `url(${stripes})` }} aria-hidden="true" />
        <span className="ss-notch" data-pull="stay" ref={notchRef} aria-hidden="true" />
        <img className="ss-art" src={art} alt="" aria-hidden="true" />
        <button type="button" className="ss-back tap" aria-label="Quay lại" onClick={onBack}>
          <CaretLeft size={26} color="#1C1A17" />
        </button>
        <PullIcon />
      </div>
      <div className="ss-sheet" data-pull="move">
        <PullLine />
        {head !== false && <div className="ss-head">
          {head || <h2 className="ss-title">{title}</h2>}
          {search && (
            <label className={`ss-search ${search.value ? 'has' : ''}`}>
              <MagnifyingGlass size={20} color="#44403C" />
              <input ref={search.inputRef || inputRef} type="text" value={search.value}
                onChange={e => search.onChange(e.target.value)} placeholder={search.placeholder}
                autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search"
                onKeyDown={e => {
                  // Enter / Go / OK trên bàn phím điện thoại: đóng bàn phím
                  if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                }} />
              {/* Xóa chữ tìm (Figma Search field, trạng thái Clear Search): chỉ hiện khi đã gõ, xóa xong vẫn giữ con trỏ trong ô */}
              {!!search.value && (
                <button type="button" className="ss-clear tap" aria-label="Xóa tìm kiếm"
                  onPointerDown={e => e.preventDefault()}
                  onClick={e => {
                    e.preventDefault();
                    search.onChange('');
                    (search.inputRef || inputRef).current?.focus();
                  }}>
                  <X size={24} color="#000" />
                </button>
              )}
            </label>
          )}
        </div>}
        <div className="ss-scroll" ref={listRef}>{children}</div>
        {footer}
      </div>
    </div>
  );
}
