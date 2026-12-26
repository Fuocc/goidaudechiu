import { X, Checks, EnvelopeSimple, EnvelopeSimpleOpen, Trash } from '@phosphor-icons/react';
import { Tooltip } from '../ui/tooltip';
import { clickableProps } from '../../utils/a11y';
import { shortBranchName } from '../../utils/format';
import { EMPLOYEE_AVATAR_OVERRIDES, CUSTOMER_AVATAR_COLORS } from '../../config/business';
import BusyLabel from '../BusyLabel';

// Specification Rule 4: Flexible relative time note builder
const formatRelativeTime = (createdAtStr) => {
  if (!createdAtStr) return '';
  const now = new Date();
  const date = new Date(createdAtStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.max(0, Math.floor(diffMs / 60000));

  // 1. In 1 hour: X minutes ago
  if (diffMins < 60) {
    if (diffMins <= 0) return 'Vừa xong';
    return `${diffMins} phút trước`;
  }

  // Check if in day
  const isToday = now.toDateString() === date.toDateString();
  if (isToday) {
    // 2. In day (and > 1h): Show exact hour
    return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  // Check if in 7 days
  const oneDayMs = 24 * 60 * 60 * 1000;
  const diffDays = Math.floor((now.getTime() - date.getTime()) / oneDayMs);

  if (diffDays < 7) {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (yesterday.toDateString() === date.toDateString()) {
      return `Hôm qua`;
    }
    // 3. In 7 days: Day of week and date
    const days = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    const dayName = days[date.getDay()];
    const dayStr = String(date.getDate()).padStart(2, '0');
    const monthStr = String(date.getMonth() + 1).padStart(2, '0');
    return `${dayName}, ${dayStr}/${monthStr}`;
  }

  // 4. Over 7 days: Day and month
  const day = date.getDate();
  const month = date.getMonth() + 1;
  return `${day} tháng ${month}`;
};

// Dynamic circular therapist and fallback initials avatar builder
const getAvatarInfo = (employeeName, customerName) => {
  const empNormalized = (employeeName || '').trim().toLowerCase();
  const override = EMPLOYEE_AVATAR_OVERRIDES.find(o => empNormalized.startsWith(o.prefix) || empNormalized.includes(o.contains));
  if (override) {
    return { letter: override.letter, bg: override.bg, color: override.color };
  }

  const nameToUse = customerName || 'Khách';
  const cleanName = nameToUse.trim().replace(/^(Anh|Chị|Chị|Em|C|A)\s+/i, '');
  const letter = cleanName ? cleanName.charAt(0).toUpperCase() : '👤';

  const colorIndex = letter.charCodeAt(0) % CUSTOMER_AVATAR_COLORS.length;
  return { letter, ...CUSTOMER_AVATAR_COLORS[colorIndex] };
};

// Panel thông báo trượt ra: lọc theo trạng thái / chi nhánh, nhóm theo ngày, đánh dấu đọc, xóa
// Component trình bày: state + handler vẫn nằm ở Sidebar.jsx, truyền vào qua props.
// isBusy(key) (từ useBusy ở Sidebar): 'notif:readAll', `notif:read:${id}`, `notif:delete:${id}` → khóa nút + vòng xoay.
export default function NotificationPanel({
  activeFilter,
  branchFilterLabels,
  closePanel,
  deleteNotif,
  getGroupedNotifications,
  handleNotifClick,
  isBusy,
  isClosing,
  loadingNotifs,
  markAllAsRead,
  panelOpen,
  panelRef,
  setActiveFilter,
  setPanelOpen,
  shouldRenderPanel,
  toggleReadStatus
}) {
  return (
    <>
      {shouldRenderPanel && (
        <div className={`notif-panel-container ${panelOpen ? 'open' : isClosing ? 'closing' : ''}`}>
          <div className="notif-panel" ref={panelRef} onClick={e => e.stopPropagation()}>
            <div className="notif-panel-header">
              <div className="notif-header-top">
                <span className="notif-title">Thông báo</span>
                <button
                  className="btn-mark-all-read-top"
                  onClick={markAllAsRead}
                  disabled={isBusy('notif:readAll')}
                  aria-busy={isBusy('notif:readAll')}
                >
                  <BusyLabel busy={isBusy('notif:readAll')} text="Đang đánh dấu...">
                    <Checks size={18} /> Đã đọc hết
                  </BusyLabel>
                </button>
                <button className="btn-close-notif-top" aria-label="Đóng thông báo" onClick={closePanel}>
                  <X size={18} />
                </button>
              </div>

              {/* Filter Tags */}
              <div className="notif-filter-tags">
                <button
                  className={`notif-filter-tag${activeFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setActiveFilter('all')}
                >
                  Tất cả
                </button>
                <button
                  className={`notif-filter-tag${activeFilter === 'unread' ? ' active' : ''}`}
                  onClick={() => setActiveFilter('unread')}
                >
                  Chưa đọc
                </button>
                {/* Mỗi chi nhánh có thông báo một nút lọc (không còn viết cứng CN 1 / CN 2) */}
                {branchFilterLabels.map(label => (
                  <button
                    key={label}
                    className={`notif-filter-tag${activeFilter === `branch:${label}` ? ' active' : ''}`}
                    onClick={() => setActiveFilter(`branch:${label}`)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="notif-panel-body">
              {loadingNotifs ? (
                // Pulse Skeleton Loaders while fetching
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {Array(4).fill(0).map((_, i) => (
                    <div key={i} className="skeleton-card">
                      <div className="skeleton-avatar pulsing"></div>
                      <div className="skeleton-content">
                        <div className="skeleton-line pulsing" style={{ width: '45%' }}></div>
                        <div className="skeleton-line pulsing" style={{ width: '75%' }}></div>
                        <div className="skeleton-line pulsing" style={{ width: '30%' }}></div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : Object.keys(getGroupedNotifications()).length === 0 ? (
                // Sleep Bell Empty State
                <div className="notif-empty-state">
                  <div className="notif-empty-icon">
                    <svg width="72" height="72" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <ellipse cx="32" cy="52" rx="16" ry="4" fill="#F0F0EE" />
                      <path d="M42 40c0-6.627-4.477-12-10-12s-10 5.373-10 12h20z" fill="#DCDAD5" />
                      <path d="M46 44H18c0-2 2-4 4-4h20c2 0 4 2 4 4z" fill="#B3B0A8" />
                      <circle cx="32" cy="47" r="3.5" fill="#5C5A54" />
                      <circle cx="32" cy="24" r="3" fill="#DCDAD5" />
                      <path d="M48 18h4l-4 4h4" stroke="#8A8882" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M42 10h3l-3 3h3" stroke="#A8A6A0" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M27 35c0 .3.2.5.5.5s.5-.2.5-.5" stroke="#5C5A54" strokeWidth="1.5" strokeLinecap="round" />
                      <path d="M35 35c0 .3.2.5.5.5s.5-.2.5-.5" stroke="#5C5A54" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </div>
                  <h4 className="notif-empty-title">Dễ chịu...</h4>
                  <p className="notif-empty-subtitle">Bạn đã xem hết thông báo rồi!</p>
                </div>
              ) : (
                // Grouped Notification Activity Cards
                Object.entries(getGroupedNotifications()).map(([dateGroup, items]) => (
                  <div key={dateGroup} className="notif-day-group">
                    {/* Day Divider Capsule */}
                    <div className={`notif-day-divider${dateGroup === 'Hôm nay' ? ' today' : ''}`}>
                      <span className="notif-day-label">{dateGroup}</span>
                    </div>

                    <div className="notif-day-content">
                      {items.map(n => {
                        const avatar = getAvatarInfo(n.employeeName, n.customerName);

                        // 12-hour AM/PM Time Formatter (e.g., 3:12 PM, 6:00 PM)
                        const formatBookingTime = (timeStr) => {
                          if (!timeStr) return '';
                          const parts = timeStr.split(':');
                          if (parts.length >= 2) {
                            let hours = parseInt(parts[0], 10);
                            const minutes = parts[1];
                            const ampm = hours >= 12 ? 'PM' : 'AM';
                            hours = hours % 12;
                            hours = hours ? hours : 12; // 0 hours should show as 12
                            return `${hours}:${minutes} ${ampm}`;
                          }
                          return timeStr;
                        };

                        // Determine Action Type based on status and note keywords
                        let actionType = 'Đặt lịch:';
                        if (n.status === 'cancelled') {
                          actionType = 'Hủy lịch:';
                        } else if (n.notes?.toLowerCase().includes('dời') || n.internal_note?.toLowerCase().includes('dời') || n.title?.toLowerCase().includes('dời')) {
                          actionType = 'Dời lịch:';
                        } else if (n.notes?.toLowerCase().includes('chỉnh') || n.internal_note?.toLowerCase().includes('chỉnh') || n.title?.toLowerCase().includes('chỉnh') || n.notes?.toLowerCase().includes('sửa') || n.internal_note?.toLowerCase().includes('sửa')) {
                          actionType = 'Chỉnh lịch:';
                        }

                        const bookingTime = formatBookingTime(n.startTime);
                        const guestsCount = n.numGuests || 1;
                        const branchNameClean = shortBranchName(n.branchName);
                        const staffText = n.employeeName ? ` (${n.employeeName})` : '';

                        let descText = `${actionType} ${bookingTime} — ${guestsCount} người — ${branchNameClean}${staffText}`;
                        let notesText = n.notes;

                        // Special parsing for Rescheduled slots ("Dời lịch: 6:00 PM — từ 3:00 PM")
                        const reschedulePattern = /(dời lịch|đổi lịch):\s*\d{1,2}:\d{2}\s*(?:PM|AM)?\s*—\s*từ\s*\d{1,2}:\d{2}\s*(?:PM|AM)?/i;

                        if (actionType === 'Dời lịch:') {
                          const match = (n.notes + ' ' + n.internal_note + ' ' + n.title).match(reschedulePattern);
                          if (match) {
                            descText = match[0];
                            if (n.notes && reschedulePattern.test(n.notes)) {
                              notesText = null; // Promote to description line and clear from note line
                            }
                          } else {
                            descText = `Dời lịch: ${bookingTime} — từ lịch cũ`;
                          }
                        }

                        return (
                          <div
                            key={n.id}
                            className={`notif-card-item${!n.read ? ' unread' : ' read'}`}
                            onClick={() => handleNotifClick(n)}
                            {...clickableProps(() => handleNotifClick(n))}
                          >
                            {/* Service Therapist Avatar */}
                            <div className='notif-card-header'>
                              <div className="notif-customer">
                                <div
                                  className="notif-avatar-circle"
                                  style={{ backgroundColor: avatar.bg, color: avatar.color }}
                                >
                                  {avatar.letter}

                                </div>
                                <span className="notif-customer-name">{n.customerName}</span>
                              </div>

                              <div className="notif-card-tool">
                                <div className="notif-header-right">
                                  {/* Quick action buttons aligned exactly to the right of the header on hover */}
                                  <div className="notif-card-actions">

                                    <Tooltip content={n.read ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}>
                                      <button
                                        className="btn-card-action"
                                        aria-label={n.read ? "Đánh dấu chưa đọc" : "Đánh dấu đã đọc"}
                                        onClick={(e) => { e.stopPropagation(); toggleReadStatus(n.id, n.read); }}
                                        disabled={isBusy(`notif:read:${n.id}`)}
                                        aria-busy={isBusy(`notif:read:${n.id}`)}
                                      >
                                        <BusyLabel busy={isBusy(`notif:read:${n.id}`)}>{n.read ? (
                                          <EnvelopeSimple size={16} />
                                        ) : (
                                          <EnvelopeSimpleOpen size={16} />
                                        )}</BusyLabel>
                                      </button>
                                    </Tooltip>
                                    <Tooltip content="Xóa">
                                      <button
                                        className="btn-card-action"
                                        aria-label="Xóa thông báo"
                                        onClick={(e) => { e.stopPropagation(); deleteNotif(n.id); }}
                                        disabled={isBusy(`notif:delete:${n.id}`)}
                                        aria-busy={isBusy(`notif:delete:${n.id}`)}
                                      >
                                        <BusyLabel busy={isBusy(`notif:delete:${n.id}`)}>
                                          <Trash size={16} />
                                        </BusyLabel>
                                      </button>
                                    </Tooltip>
                                  </div>
                                  <span className="notif-card-time">
                                    {formatRelativeTime(n.createdAt)}
                                  </span>
                                  <Tooltip content={`${guestsCount} người`} disabled={n.read}>
                                    <span className="notif-guests-badge-top">
                                      {guestsCount}
                                    </span>
                                  </Tooltip>                                 
                                </div>
                              </div>
                            </div>

                            {/* Content description (Action Type & Booking details) */}
                            <p className="notif-card-desc">
                              {descText}
                            </p>

                            {/* Notes (If present) */}
                            {notesText && !reschedulePattern.test(notesText) && (
                              <p className="notif-card-notes-text copyable">
                                Note: {notesText}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="notif-panel-overlay" onClick={() => setPanelOpen(false)}></div>
        </div>
      )}
    </>
  );
}
