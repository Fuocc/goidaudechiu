import { Tooltip } from '../../components/ui/tooltip';
import { Plus, CaretLeft, CaretRight, Columns, Rows } from '@phosphor-icons/react';
import { formatDateVietnamese } from './helpers';
import BranchDropdown from '../../components/BranchDropdown';

// Thanh công cụ: chọn chi nhánh, đổi ngày, Hôm nay, chuyển dạng lịch/danh sách, Tạo lịch + hàng tên nhân viên
// Component trình bày: state + handler vẫn nằm ở Bookings.jsx, truyền vào qua props.
export default function BookingToolbar({
  branches,
  currentDate,
  employeeSchedules,
  employees,
  filterBranch,
  goNext,
  goPrev,
  goToday,
  isMobile,
  isToday,
  loading,
  openBookingModal,
  setFilterBranch,
  setViewMode,
  viewMode
}) {
  return (
    <>
      <div className="cal-toolbar">
        <div className="cal-toolbar-desktop">
          <div className="cal-toolbar-left">
            <BranchDropdown
              branches={branches}
              value={filterBranch}
              onChange={setFilterBranch}
            />

          </div>
          <div className="cal-toolbar-middle">
            <span className="cal-week-label">
              {formatDateVietnamese(currentDate)}
            </span>
            <Tooltip content="Ngày trước">
              <button className="btn-icon" aria-label="Ngày trước" onClick={goPrev}><CaretLeft /></button>
            </Tooltip>
            <Tooltip content="Ngày sau">
              <button className="btn-icon" aria-label="Ngày sau" onClick={goNext}><CaretRight /></button>
            </Tooltip>
            <Tooltip content={isToday ? "Đang xem lịch hôm nay" : "Trở về hôm nay"}>
              <button 
                className={`btn btn-sm btn-ghost btn-today${isToday ? ' active' : ''}`} 
                onClick={goToday}
              >
                Hôm nay
              </button>
            </Tooltip>
          </div>
          <div className="cal-toolbar-right">
            {/* Hide view toggle on mobile — mobile always shows list */}
            {!isMobile && (
              <div className="cal-view-toggle">
                <Tooltip content="View Lịch">
                <button className={`cal-view-btn${viewMode === 'calendar' ? ' active' : ''}`} onClick={() => setViewMode('calendar')}>
                  <Columns size={19} />
                </button>
                </Tooltip>

                <Tooltip content="View List">
                <button className={`cal-view-btn${viewMode === 'list' ? ' active' : ''}`} onClick={() => setViewMode('list')}>
                  <Rows size={19} />
                </button>
                </Tooltip>
              </div>
            )}
            <button className="btn btn-primary btn-create" onClick={() => openBookingModal()}>
              Tạo lịch <Plus />
            </button>
          </div>
        </div>
        <div className="cal-toolbar-mobile">
          {/* Row 1: Date navigation + Create button */}
          <div className="cal-toolbar-row1">
            <div className="cal-toolbar-middle">
              <Tooltip content="Ngày trước">
                <button className="btn-icon" aria-label="Ngày trước" onClick={goPrev}><CaretLeft /></button>
              </Tooltip>
              <span className="cal-week-label">
                {formatDateVietnamese(currentDate)}
              </span>
              <Tooltip content="Ngày sau">
                <button className="btn-icon" aria-label="Ngày sau" onClick={goNext}><CaretRight /></button>
              </Tooltip>
            </div>
            <div className="cal-toolbar-actions">
              <Tooltip content={isToday ? "Đang xem lịch hôm nay" : "Trở về hôm nay"}>
                <button 
                  className={`btn btn-sm btn-ghost btn-today${isToday ? ' active' : ''}`} 
                  onClick={goToday}
                >
                  Hôm nay
                </button>
              </Tooltip>
              <button className="btn btn-primary btn-create" onClick={() => openBookingModal()}>
                <span className="btn-create-label">Tạo lịch</span> <Plus />
              </button>
            </div>
          </div>

          {/* Row 2: Branch selector + View toggle */}
          <div className="cal-toolbar-row2">
            <div className="cal-toolbar-left">
              <BranchDropdown
                branches={branches}
                value={filterBranch}
                onChange={setFilterBranch}
              />
            </div>
            <div className="cal-view-toggle">
              <Tooltip content="View Lịch">
                <button className={`cal-view-btn${viewMode === 'calendar' ? ' active' : ''}`} onClick={() => setViewMode('calendar')}>
                  <Columns size={19} />
                </button>
              </Tooltip>
              
              <Tooltip content="View List">
                <button className={`cal-view-btn${viewMode === 'list' ? ' active' : ''}`} onClick={() => setViewMode('list')}>
                  <Rows size={19} />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
        {viewMode === 'calendar' && (
          <div className="cal-staff-header-wrap">
            {/* Header row */}
            <div className="cal-staff-header"></div>
            {loading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <div key={`skeleton-hdr-${idx}`} className="cal-staff-header available">
                  <div className="skeleton-shimmer-light" style={{ width: '80px', height: '16px', borderRadius: '4px' }} />
                </div>
              ))
            ) : (
              employees.map(emp => {
                const empSched = employeeSchedules.find(s => s.employee_id === emp.id);
                const isAvailable = empSched && !empSched.is_day_off;
                return (
                  <div
                    key={emp.id}
                    className={`cal-staff-header ${isAvailable ? 'available' : 'unavailable'}`}
                  >
                    {emp.name}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </>
  );
}
