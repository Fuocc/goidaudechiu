import { useRef } from 'react';
import { ArrowClockwise } from '@phosphor-icons/react';
import { useIsMobile } from '../hooks/useIsMobile';
import { usePullRefresh } from '../hooks/usePullRefresh';
import '../styles/pull-refresh.css';

// Hai hình của "kéo để tải lại" (hooks/usePullRefresh.js). PullIcon đặt trong đầu trang, PullLine ở mép trên của tấm trắng.
export const PullIcon = () => <span className="pr-icon" aria-hidden="true"><ArrowClockwise size={18} /></span>;
export const PullLine = () => <span className="pr-line" aria-hidden="true" />;

// Trang danh sách kiểu cũ (Khách hàng, Dịch vụ, Nhân viên…): cả trang cuộn, trên điện thoại kéo xuống để tải lại.
// paused: đang mở hộp thoại thì không kéo
export function PullPage({ onRefresh, paused = false, className, children }) {
  const frame = useRef(null);
  const isMobile = useIsMobile();
  usePullRefresh(isMobile && !paused, frame, null, onRefresh);
  return (
    <div className={className} ref={frame} data-pull-frame>
      <div className="pr-page" data-pull="move"><PullIcon /><PullLine />{children}</div>
    </div>
  );
}
