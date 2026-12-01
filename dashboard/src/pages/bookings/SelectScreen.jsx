import { useEffect, useRef } from 'react';
import { CaretLeft, MagnifyingGlass, X } from '@phosphor-icons/react';
import { installTapRipple } from '../../components/motion/tapRipple';
import '../../styles/service-editor.css';
import '../../styles/select-screen.css';

// Khung chung của các màn "Chọn …" trên điện thoại (Figma Select 58744:989: S2 nhân viên, S3/S4 dịch vụ, S5 giờ).
// Trượt vào từ bên phải. Trên: hình đầu trang (bản dựng sẵn từ Figma) và nút quay lại kính mờ 48px.
// Dưới: tấm trắng bo 20 gồm phần đầu (tiêu đề + ô tìm, hoặc head tùy ý), phần cuộn và thanh dưới cùng.
export default function SelectScreen({ open, art, label, title, head, search, onBack, scrollRef, footer, className = '', children }) {
  const inputRef = useRef(null);
  useEffect(() => { installTapRipple(); }, []);

  return (
    <div className={`ss ${className} ${open ? 'open' : ''}`} aria-hidden={!open} role="dialog" aria-label={label || title}>
      <div className="ss-hero">
        <img className="ss-art" src={art} alt="" aria-hidden="true" />
        <button type="button" className="ss-back tap" aria-label="Quay lại" onClick={onBack}>
          <CaretLeft size={26} color="#1C1A17" />
        </button>
      </div>
      <div className="ss-sheet">
        <div className="ss-head">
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
        </div>
        <div className="ss-scroll" ref={scrollRef}>{children}</div>
        {footer}
      </div>
    </div>
  );
}
