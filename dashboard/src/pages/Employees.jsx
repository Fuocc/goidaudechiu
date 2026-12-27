import { useState, useEffect, useRef } from 'react';
import { Plus, PencilSimple, Trash, X } from '@phosphor-icons/react';
import { getEmployees, createEmployee, updateEmployee, deleteEmployee, getBranches } from '../api';
import { toast } from 'react-toastify';
import { TableSkeleton, MobileCardSkeleton } from '../components/ui/Skeleton';
import { notifyError } from '../utils/notify';
import { useIsMobile } from '../hooks/useIsMobile';
import { useConfirm } from '../components/ConfirmDialog';
import { useModalA11y } from '../hooks/useModalA11y';
import { useBusy } from '../hooks/useBusy';
import BusyLabel from '../components/BusyLabel';
import '../styles/employees.css';
import { PullPage } from '../components/PullRefresh';

function EmployeeTable({ title, employees, loading, isMobile, openEdit, handleDelete, isBusy, emptyTitle, emptyText, showBranchColumn }) {
  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{title}</h3>
      </div>

      {loading ? (
        !isMobile ? (
          <TableSkeleton rows={3} cols={showBranchColumn ? 5 : 4} />
        ) : (
          <div className="mobile-card-list">
            {Array.from({ length: 2 }).map((_, i) => (
              <MobileCardSkeleton key={i} />
            ))}
          </div>
        )
      ) : !isMobile ? (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Số điện thoại</th>
                {showBranchColumn && <th>Chi nhánh</th>}
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={showBranchColumn ? 5 : 4}>
                    <div className="empty-state">
                      <h4>{emptyTitle}</h4>
                      <p>{emptyText}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                employees.map(emp => (
                  <tr key={emp.id}>
                    <td className="emp-name">{emp.name}</td>
                    <td>{emp.phone || '—'}</td>
                    {showBranchColumn && <td>{emp.branches?.name || 'Không hợp lệ'}</td>}
                    <td>
                      <span className={`badge ${emp.is_active ? 'badge-active' : 'badge-inactive'}`}>
                        {emp.is_active ? 'Hoạt động' : 'Nghỉ'}
                      </span>
                    </td>
                    <td>
                      <div className="actions-cell">
                        <button className="btn-icon" aria-label="Sửa" onClick={() => openEdit(emp)}><PencilSimple size={14} /></button>
                        <button className="btn-icon btn-danger" aria-label="Xóa" onClick={() => handleDelete(emp.id)}
                          disabled={isBusy(`delete:${emp.id}`)} aria-busy={isBusy(`delete:${emp.id}`)}>
                          <BusyLabel busy={isBusy(`delete:${emp.id}`)}><Trash size={14} /></BusyLabel>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mobile-card-list">
          {employees.length === 0 ? (
            <div className="empty-state">
              <h4>{emptyTitle}</h4>
              <p>{emptyText}</p>
            </div>
          ) : (
            employees.map(emp => (
              <div key={emp.id} className="mobile-card employee-card" onClick={() => openEdit(emp)}>
                <div className="employee-card-info">
                  <div className="employee-card-name">{emp.name}</div>
                  <div className="employee-card-branch">
                    {showBranchColumn ? `${emp.branches?.name || 'Không hợp lệ'} · ` : ''}{emp.phone || '—'}
                  </div>
                </div>
                <span className={`badge ${emp.is_active ? 'badge-active' : 'badge-inactive'}`}>
                  {emp.is_active ? 'Hoạt động' : 'Nghỉ'}
                </span>
                <div className="mobile-card-actions" onClick={e => e.stopPropagation()}>
                  <button className="btn-icon" aria-label="Sửa" onClick={() => openEdit(emp)}><PencilSimple size={14} /></button>
                  <button className="btn-icon btn-danger" aria-label="Xóa" onClick={() => handleDelete(emp.id)}
                    disabled={isBusy(`delete:${emp.id}`)} aria-busy={isBusy(`delete:${emp.id}`)}>
                    <BusyLabel busy={isBusy(`delete:${emp.id}`)}><Trash size={14} /></BusyLabel>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function Employees() {
  const confirmDialog = useConfirm();
  const [employees, setEmployees] = useState([]);
  const [branches, setBranches] = useState([]);
  const loadSeqRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', branch_id: '', is_active: true });
  const { run, isBusy } = useBusy();

  // Responsive
  const isMobile = useIsMobile();

  const notify = (msg) => {
    toast.success(msg, {
      position: "bottom-right"
    });
  };

  useEffect(() => {
    loadBranches();
    loadEmployees();
  }, []);

  const loadBranches = async () => {
    try {
      const data = await getBranches();
      setBranches(data);
    } catch (err) {
      notifyError(err, 'Không tải được danh sách chi nhánh');
    }
  };

  const loadEmployees = async ({ quiet = false } = {}) => {
    // Chỉ nhận kết quả của lần tải mới nhất: kéo tải lại đang chậm mà vừa xóa / sửa thì câu trả lời cũ không đưa dòng cũ về
    const seq = ++loadSeqRef.current;
    if (!quiet) setLoading(true);
    try {
      const data = await getEmployees();
      if (seq !== loadSeqRef.current) return;
      setEmployees(data);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      if (quiet) throw err;
      notifyError(err, 'Không tải được danh sách nhân viên');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', phone: '', branch_id: branches[0]?.id || '', is_active: true });
    setModalOpen(true);
  };

  const openEdit = (emp) => {
    setEditing(emp);
    setForm({ name: emp.name, phone: emp.phone || '', branch_id: emp.branch_id || '', is_active: emp.is_active });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    return run('save', async () => {
      try {
        if (editing) {
          await updateEmployee(editing.id, form);
          notify(`Cập nhật nhân viên ${editing.name} thành công`);
        } else {
          await createEmployee(form);
          notify(`Thêm nhân viên thành công`);
        }
        setModalOpen(false);
        loadEmployees();
      } catch (err) {
        toast.error(err.message);
      }
    });
  };

  const handleDelete = async (id) => {
    if (isBusy(`delete:${id}`)) return;
    if (!(await confirmDialog({ message: 'Bạn có chắc muốn vô hiệu hóa nhân viên này?', confirmText: 'Vô hiệu hóa', danger: true }))) return;
    await run(`delete:${id}`, async () => {
      try {
        await deleteEmployee(id);
        loadEmployees();
      } catch (err) {
        toast.error(err.message);
      }
    });
  };

  // Đang lưu / đang xóa nhân viên trong modal → khóa cả 2 nút để không vừa lưu vừa xóa
  const saving = isBusy('save');
  const deletingInModal = !!editing && isBusy(`delete:${editing.id}`);

  const validBranchIds = new Set(branches.map(b => b.id));
  const unassignedEmployees = employees.filter(e => !validBranchIds.has(e.branch_id));

  const modalRef = useModalA11y(modalOpen, () => setModalOpen(false));

  return (
    <PullPage onRefresh={() => loadEmployees({ quiet: true })} paused={modalOpen}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nhân viên</h1>
          <p className="page-subtitle">Quản lý danh sách nhân viên</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>
          <Plus /> Thêm nhân viên
        </button>
      </div>

      {branches.map(branch => (
        <EmployeeTable
          key={branch.id}
          title={branch.name}
          employees={employees.filter(e => e.branch_id === branch.id)}
          loading={loading}
          isMobile={isMobile}
          openEdit={openEdit}
          handleDelete={handleDelete}
          isBusy={isBusy}
          emptyTitle="Chưa có nhân viên"
          emptyText="Thêm nhân viên để bắt đầu nhận lịch đặt"
          showBranchColumn={false}
        />
      ))}

      {unassignedEmployees.length > 0 && (
        <EmployeeTable
          title="Chưa gán chi nhánh hợp lệ"
          employees={unassignedEmployees}
          loading={loading}
          isMobile={isMobile}
          openEdit={openEdit}
          handleDelete={handleDelete}
          isBusy={isBusy}
          emptyTitle="Không có nhân viên"
          emptyText=""
          showBranchColumn={true}
        />
      )}

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal" ref={modalRef} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? 'Sửa nhân viên' : 'Thêm nhân viên'}</h3>
              <button className="modal-close" aria-label="Đóng" onClick={() => setModalOpen(false)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Tên nhân viên</label>
                  <input type="text" className="form-input" value={form.name}
                    onChange={e => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Số điện thoại</label>
                  <input type="tel" className="form-input" value={form.phone}
                    onChange={e => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Chi nhánh</label>
                  <select className="form-select" value={form.branch_id}
                    onChange={e => setForm({ ...form, branch_id: e.target.value })} required>
                    <option value="">Chọn chi nhánh</option>
                    {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                {editing && (
                  <div className="form-group">
                    <label className="form-label form-label-checkbox">
                      <input type="checkbox" checked={form.is_active}
                        onChange={e => setForm({ ...form, is_active: e.target.checked })} />
                      Đang hoạt động
                    </label>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                {editing && (
                  <button type="button" className="btn btn-danger" onClick={() => handleDelete(editing.id)} style={{ marginRight: 'auto' }}
                    disabled={saving || deletingInModal} aria-busy={deletingInModal}>
                    <BusyLabel busy={deletingInModal} text="Đang xóa...">Xóa nhân viên</BusyLabel>
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary" disabled={saving || deletingInModal} aria-busy={saving}>
                  <BusyLabel busy={saving} text={editing ? 'Đang cập nhật...' : 'Đang thêm...'}>
                    {editing ? 'Cập nhật' : 'Thêm'}
                  </BusyLabel>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PullPage>
  );
}

export default Employees;
