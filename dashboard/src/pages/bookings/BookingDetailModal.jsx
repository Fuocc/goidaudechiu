import { getInitial } from '../../utils/format';
import { clickableProps } from '../../utils/a11y';
import { DatePicker, parseDate } from '@chakra-ui/react';
import { Plus, DotsThreeVertical, X, Users, Clock, User, Storefront, Note, NotePencil, Phone, Envelope } from '@phosphor-icons/react';
import { toast } from '../../components/appToast';
import { formatPrice } from './helpers';
import TimePickerInput from '../../components/TimePickerInput';
import BusyLabel from '../../components/BusyLabel';
import { useState } from 'react';
import ServiceListEditor from './ServiceListEditor';
import ServicePickerSheet from './ServicePickerSheet';
import { applyPicks, resetToPlaceholder } from './serviceList';
import { lockedFields, lockedText } from './detailCustomer';
import { serviceColor } from '../../utils/serviceColor';

// Modal chi tiết / sửa lịch hẹn (tab Lịch + tab Khách, menu Nhân bản / Hủy lịch)
// Component trình bày: state + handler vẫn nằm ở Bookings.jsx, truyền vào qua props.
export default function BookingDetailModal({
  branches,
  calendarRef,
  cancelling,
  detailBusy,
  detailCustomerView,
  detailEdit,
  detailGroupSize,
  detailModal,
  detailModalRef,
  detailSaving,
  detailTab,
  dismissingWarning,
  handleCancel,
  handleDateChange,
  handleDismissWarning,
  handleDuplicate,
  handleGenericSearch,
  handleSaveDetail,
  handleSelectSuggestion,
  handleTimeChange,
  serviceListEditable,
  detailLookup,
  handleServiceIdsChange,
  isDetailModified,
  moreMenuRef,
  searchSuggestions,
  services,
  setDetailCustomerView,
  setDetailEdit,
  setDetailModal,
  setDetailTab,
  setSearchSuggestions,
  setShowCalendar,
  setShowDetailMore,
  showCalendar,
  showDetailMore
}) {
  // Màn Chọn dịch vụ (chỉ khi sửa danh sách dịch vụ trên điện thoại): null = đóng, còn lại = id dịch vụ cần cuộn tới
  const [picker, setPicker] = useState({ open: false, focusId: null });
  const locked = detailEdit ? lockedFields(detailEdit) : [];
  return (
    <>
      {detailModal && (
        <div className="modal-overlay" onClick={() => setDetailModal(null)}>
          <div className="modal modal-viewing max-w-480" ref={detailModalRef} onClick={e => e.stopPropagation()}>
            <div className="modal-header modal-header-clean">
              <h3 className="modal-title-lg">Chi tiết</h3>
              <button className="modal-close" aria-label="Đóng" onClick={() => setDetailModal(null)}>
                <X size={24} />
              </button>
            </div>

            <div className="detail-tabs">
              <button
                className={`detail-tab-btn tab-btn ${detailTab === 'schedule' ? 'active' : ''}`}
                onClick={() => setDetailTab('schedule')}
              >
                Lịch
              </button>
              <button
                className={`detail-tab-btn tab-btn ${detailTab === 'customer' ? 'active' : ''}`}
                onClick={() => setDetailTab('customer')}
              >
                Khách
              </button>
            </div>

            <div className="modal-body modal-body-clean" inert={detailBusy}>
              {detailGroupSize > 1 && (
                <div className="detail-group-banner">
                  <Users size={14} />
                  <span>Lịch nhóm {detailGroupSize} khách — đổi ngày/giờ hoặc hủy sẽ áp dụng cho cả nhóm.</span>
                </div>
              )}

              {/* Anti-spam warning banner */}
              {detailEdit.internal_note && (
                <div className="anti-spam-alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <span className="anti-spam-alert-text" style={{ flex: 1 }}>{detailEdit.internal_note}</span>
                  <button
                    className="anti-spam-dismiss-btn"
                    onClick={(e) => handleDismissWarning(e, detailModal)}
                    disabled={dismissingWarning}
                    aria-busy={dismissingWarning}
                    style={{
                      background: 'rgba(245, 158, 11, 0.15)',
                      border: 'none',
                      color: '#92400e',
                      cursor: dismissingWarning ? 'progress' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px',
                      borderRadius: '50%',
                      transition: 'all 0.2s',
                      width: '24px',
                      height: '24px',
                      flexShrink: 0
                    }}
                    title="Tắt cảnh báo"
                  >
                    <BusyLabel busy={dismissingWarning}><X size={14} /></BusyLabel>
                  </button>
                </div>
              )}
              {detailTab === 'schedule' ? (
                <div className="detail-view">
                  {serviceListEditable ? (
                    <>
                      <ServiceListEditor
                        ids={detailEdit.service_ids || []}
                        byId={detailLookup}
                        startTime={detailEdit.start_time}
                        onChange={handleServiceIdsChange}
                        onOpenPicker={focusId => setPicker({ open: true, focusId })}
                      />
                      <ServicePickerSheet
                        open={picker.open}
                        focusId={picker.focusId}
                        services={services}
                        initial={detailEdit.service_ids || []}
                        onClose={ids => {
                          setPicker(p => ({ ...p, open: false }));
                          const next = ids && applyPicks(detailEdit.service_ids || [], ids, detailLookup);
                          if (next) handleServiceIdsChange(next);
                        }}
                        onPlaceholder={() => {
                          setPicker(p => ({ ...p, open: false }));
                          const ids = resetToPlaceholder(services);
                          if (ids) handleServiceIdsChange(ids);
                        }}
                      />
                    </>
                  ) : (
                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <div className="service-icon-dot sm" style={{ background: serviceColor(services.find(s => s.id === detailEdit.service_id)) }}></div>
                    </div>
                    <div className="booking-row-content">
                      <div className="pos-relative">
                        <input
                          type="text"
                          className={`form-input form-input-clean ${!detailEdit.service_id && detailEdit.service_search ? 'error' : ''}`}
                          value={detailEdit.service_search}
                          onChange={e => {
                            handleGenericSearch('service', e.target.value, true);
                            if (detailEdit.service_id) setDetailEdit(prev => ({ ...prev, service_id: '' }));
                          }}
                          onFocus={() => handleGenericSearch('service', detailEdit.service_search, true)}
                          onBlur={() => setTimeout(() => setSearchSuggestions({ type: null, data: [], loading: false }), 200)}
                          placeholder="Chọn Dịch Vụ"
                          autoComplete="off"
                        />
                        {searchSuggestions.type === 'service' && searchSuggestions.loading && (
                          <div className="spinner-icon spinner-icon-right" />
                        )}
                        {searchSuggestions.type === 'service' && searchSuggestions.data.length > 0 && (
                          <div className="autocomplete-dropdown">
                            {searchSuggestions.data.map((s, idx) => {
                              if (s.isHeader) {
                                return (
                                  <div key={`header-${idx}`} className="autocomplete-header">
                                    {s.name}
                                  </div>
                                );
                              }
                              return (
                                <div key={s.id} className="autocomplete-item" onMouseDown={() => handleSelectSuggestion('service', s, true)}>
                                  <div className="service-icon-dot sm" style={{ background: serviceColor(s) }}></div>
                                  <div className="customer-info">
                                    <div className="autocomplete-name">{s.name}</div>
                                    <div className="customer-phone">{formatPrice(s.price)}</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  )}

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <Clock size={24} color="#A8A29E" className="icon-w24" />
                    </div>
                    <div className="booking-row-content row-content-between">
                      <div className="booking-date-container">
                        <input
                          type="text"
                          className="form-input form-input-clean cursor-pointer"
                          readOnly
                          value={detailEdit.booking_date ? new Date(detailEdit.booking_date).toLocaleDateString('vi-VN') : '--/--/----'}
                          onClick={() => setShowCalendar(!showCalendar)}
                        />
                        {showCalendar && (
                          <div
                            ref={calendarRef}
                            className="calendar-popover"
                          >
                            <DatePicker.Root
                              selectionMode="single"
                              hideOutsideDays
                              inline
                              width="fit-content"
                              value={detailEdit.booking_date ? [parseDate(detailEdit.booking_date)] : []}
                              onValueChange={(details) => {
                                if (details.value[0]) {
                                  const d = details.value[0];
                                  const dateStr = `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

                                  const selectedDate = new Date(dateStr);
                                  const today = new Date();
                                  today.setHours(0, 0, 0, 0);

                                  if (selectedDate < today) {
                                    toast.warn('Không thể chọn ngày trong quá khứ');
                                    return;
                                  }

                                  handleDateChange(dateStr);
                                  setShowCalendar(false);
                                }
                              }}
                            >
                              <DatePicker.Content unstyled>
                                <DatePicker.View view="day">
                                  <DatePicker.Header />
                                  <DatePicker.DayTable />
                                </DatePicker.View>
                                <DatePicker.View view="month">
                                  <DatePicker.Header />
                                  <DatePicker.MonthTable />
                                </DatePicker.View>
                                <DatePicker.View view="year">
                                  <DatePicker.Header />
                                  <DatePicker.YearTable />
                                </DatePicker.View>
                              </DatePicker.Content>
                            </DatePicker.Root>
                          </div>
                        )}
                      </div>
                      <div className="time-picker-group">
                        <TimePickerInput
                          value={detailEdit.start_time}
                          onChange={val => handleTimeChange('start_time', val)}
                        />
                        <span className="time-separator-text">—</span>
                        <TimePickerInput
                          value={detailEdit.end_time}
                          onChange={val => handleTimeChange('end_time', val)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      {detailCustomerView === 'selected' || detailCustomerView === 'creating' ? (
                        <div className="customer-avatar customer-avatar-selected">
                          {getInitial(detailEdit.customer_name, 'C', { upper: true })}
                        </div>
                      ) : (
                        <User size={24} color="#A8A29E" />
                      )}
                    </div>
                    <div className="booking-row-content">
                      {detailCustomerView === 'selected' && (
                        <div className="customer-info py-0 cursor-pointer" onClick={() => setDetailCustomerView('searching')} {...clickableProps(() => setDetailCustomerView('searching'))}>
                          <div className="booking-row-title">{detailEdit.customer_name}</div>
                          <div className="customer-phone copyable">{detailEdit.customer_phone}</div>
                        </div>
                      )}

                      {detailCustomerView === 'searching' && (
                        <div className="pos-relative">
                          <input
                            type="text"
                            className="form-input form-input-search"
                            autoFocus
                            value={detailEdit.customer_search}
                            onChange={e => handleGenericSearch('customer', e.target.value, true)}
                            onFocus={() => handleGenericSearch('customer', detailEdit.customer_search, true)}
                            onBlur={() => setTimeout(() => {
                              if (detailCustomerView !== 'selected' && detailCustomerView !== 'creating' && !detailEdit.customer_search) {
                                setDetailCustomerView('selected');
                              }
                              setSearchSuggestions({ type: null, data: [], loading: false });
                            }, 200)}
                            placeholder="Tên khách hàng hoặc SĐT..."
                            autoComplete="off"
                          />
                          {searchSuggestions.type === 'customer' && searchSuggestions.loading && (
                            <div className="spinner-icon spinner-icon-right" />
                          )}
                          {searchSuggestions.type === 'customer' && (
                            <div className="autocomplete-dropdown">
                              {searchSuggestions.data.map(c => (
                                <div key={c.id} className="autocomplete-item" onMouseDown={() => handleSelectSuggestion('customer', c, true)}>
                                  <div className="customer-avatar">{getInitial(c.name)}</div>
                                  <div className="customer-info">
                                    <div className="autocomplete-name">{c.name}</div>
                                    <div className="customer-phone">{c.phone}</div>
                                  </div>
                                </div>
                              ))}
                              <div className="autocomplete-footer" onMouseDown={() => handleSelectSuggestion('customer', 'new', true)}>
                                <Plus /> Tạo Khách Mới
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {detailCustomerView === 'creating' && (
                        <div className="new-customer-fields">
                          <input className="form-input form-input-clean" placeholder="Tên khách"
                            value={detailEdit.customer_name} onChange={e => setDetailEdit(f => ({ ...f, customer_name: e.target.value }))} />
                          <input className="form-input phone-input-sm" placeholder="Nhập SĐT"
                            value={detailEdit.customer_phone} onChange={e => setDetailEdit(f => ({ ...f, customer_phone: e.target.value }))} />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <Storefront size={24} color="#A8A29E" className="icon-w24" />
                    </div>
                    <div className="booking-row-content">
                      <select
                        className="form-select form-input-clean"
                        value={detailEdit.branch_id}
                        onChange={e => {
                          const newBranchId = e.target.value;
                          setDetailEdit(f => ({ ...f, branch_id: newBranchId }));
                        }}
                      >
                        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <div className="customer-avatar avatar-placeholder">{getInitial(detailModal.employees?.name, 'A')}</div>
                    </div>
                    <div className="booking-row-content">
                      <div className="pos-relative">
                        <input
                          type="text"
                          className="form-input form-input-clean"
                          value={detailEdit.employee_search}
                          onChange={e => {
                            handleGenericSearch('employee', e.target.value, true);
                            if (detailEdit.employee_id) setDetailEdit(prev => ({ ...prev, employee_id: '' }));
                          }}
                          onFocus={() => handleGenericSearch('employee', detailEdit.employee_search, true)}
                          onBlur={() => setTimeout(() => setSearchSuggestions({ type: null, data: [], loading: false }), 200)}
                          placeholder="Nhân Viên"
                          autoComplete="off"
                        />
                        {searchSuggestions.type === 'employee' && searchSuggestions.loading && (
                          <div className="spinner-icon spinner-icon-right" />
                        )}
                        {searchSuggestions.type === 'employee' && searchSuggestions.data.length > 0 && (
                          <div className="autocomplete-dropdown">
                            {searchSuggestions.data.map(emp => (
                              <div key={emp.id} className="autocomplete-item" onMouseDown={() => handleSelectSuggestion('employee', emp, true)}>
                                <div className="customer-avatar">{getInitial(emp.name)}</div>
                                <div className="customer-info">
                                  <div className="autocomplete-name">{emp.name}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <Note size={24} color="#A8A29E" className="icon-w24" />
                    </div>
                    <div className="booking-row-content">
                      <input
                        type="text"
                        className="form-input form-input-clean"
                        value={detailEdit.notes}
                        onChange={e => setDetailEdit(f => ({ ...f, notes: e.target.value }))}
                        placeholder="Thêm ghi chú"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="customer-view">
                  <div className="customer-profile-header">
                    <p className='customer-id'>Mã KH: {detailModal.customers?.id || 'Tạm thời'}</p>
                    <div className="customer-avatar-lg avatar-centered">
                      {getInitial(detailEdit.customer_name, 'A', { upper: true })}
                    </div>
                    <h2 className="modal-title-lg">{detailModal.temporary_name || detailModal.customers?.name || 'Khách tạm'}</h2>
                    {detailModal.customers?.id && (
                      <p className="customer-shared-note">Tên chỉ đổi cho lịch này. SĐT, email và ghi chú sẽ cập nhật hồ sơ khách hàng (áp dụng cho mọi lịch của khách này).</p>
                    )}
                    {locked.length > 0 && <p className="customer-shared-note" role="status">{lockedText(detailEdit)}</p>}
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <NotePencil size={20} color="#888" />
                    </div>
                    <div className="booking-row-content">
                      <input
                        className="form-input form-input-clean"
                        value={detailEdit.customer_name}
                        onChange={e => setDetailEdit(f => ({ ...f, customer_name: e.target.value }))}
                        placeholder="Tên khách"
                      />
                    </div>
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <Phone size={20} color="#888" />
                    </div>
                    <div className="booking-row-content">
                      <input
                        className="form-input form-input-clean"
                        disabled={locked.includes('phone')}
                        value={detailEdit.customer_phone}
                        onChange={e => setDetailEdit(f => ({ ...f, customer_phone: e.target.value }))}
                        placeholder="Số điện thoại"
                      />
                    </div>
                  </div>

                  <div className="booking-row no-hover">
                    <div className="booking-row-icon">
                      <Envelope size={20} color="#888" />
                    </div>
                    <div className="booking-row-content">
                      <input
                        className="form-input form-input-clean form-input-readonly"
                        disabled={locked.includes('email')}
                        value={detailEdit.customer_email}
                        onChange={e => setDetailEdit(f => ({ ...f, customer_email: e.target.value }))}
                        placeholder="Email"
                      />
                    </div>
                  </div>

                  <div className="booking-row no-hover booking-row-top">
                    <div className="booking-row-icon">
                      <Note size={24} color="#A8A29E" className="icon-w24 icon-mt-24" />
                    </div>
                    <div className="booking-row-content">
                      <textarea
                        className="form-textarea form-textarea-clean"
                        disabled={locked.includes('habits')}
                        value={detailEdit.customer_habits}
                        onChange={e => setDetailEdit(f => ({ ...f, customer_habits: e.target.value }))}
                        placeholder="Ghi chú..."
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <div className="pos-relative" ref={moreMenuRef}>
                <button className="btn-icon btn-more" aria-label="Thêm thao tác" onClick={() => setShowDetailMore(!showDetailMore)}>
                  <DotsThreeVertical />
                </button>
                {showDetailMore && (
                  <div className="more-menu">
                    <button className="more-menu-item" onClick={handleDuplicate} disabled={detailBusy}>
                      Nhân bản
                    </button>
                    <button
                      className="more-menu-item danger-item"
                      onClick={() => handleCancel(detailModal.id)}
                      disabled={detailBusy}
                      aria-busy={cancelling}
                    >
                      <BusyLabel busy={cancelling} text="Đang hủy...">Hủy lịch</BusyLabel>
                    </button>
                  </div>
                )}
              </div>

              <button
                className="btn btn-primary btn-save-detail"
                onClick={handleSaveDetail}
                disabled={detailBusy || !isDetailModified}
                aria-busy={detailSaving}
              >
                <BusyLabel busy={detailSaving} text="Đang lưu...">Lưu</BusyLabel>
              </button>
            </div>
          </div>
        </div>
      )
      }
    </>
  );
}
