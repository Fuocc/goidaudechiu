import { useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { Check, Plus } from '@phosphor-icons/react';
import EditSheet from '../bookings/EditSheet';
import { branchImage } from '../../components/BranchDropdown';
import { isAdminRole } from '../../utils/roles';

// Khay "Chọn chi nhánh" khi chạm tên chi nhánh ở đầu Home (#54, Figma B1 58755:1143).
// Chọn chi nhánh khác → onPick(id); ngày đang xem giữ nguyên. "Thêm chi nhánh" chỉ cho quản trị.
export default function BranchSheet({ open, branches, value, onClose, onPick }) {
  const navigate = useNavigate();
  const { user } = useUser();
  const isAdmin = isAdminRole(user?.publicMetadata?.role);
  const pick = (id) => { if (id !== value) onPick(id); onClose(); };
  return (
    <EditSheet open={open} onClose={onClose} title="Chọn chi nhánh"
      actions={[{ key: 'close', label: 'Đóng', primary: true, round: true }]} onAction={onClose}>
      <div className="ph-bs">
        <div className="ph-bs-grp" role="radiogroup" aria-label="Chi nhánh">
          {branches.map(b => (
            <button key={b.id} type="button" role="radio" aria-checked={b.id === value}
              className={`ebs-opt tap ${b.id === value ? 'on' : ''}`} onClick={() => pick(b.id)}>
              <img className="ph-bs-av" src={branchImage(b, branches)} alt="" />
              <span className="ebs-opt-l">{b.name}</span>
              <span className="ebs-ck"><Check size={20} color="#25836B" /></span>
            </button>
          ))}
        </div>
        {isAdmin && (
          <div className="ph-bs-grp manage">
            <button type="button" className="ebs-opt tap" onClick={() => { onClose(); navigate('/branches?action=add'); }}>
              <Plus size={20} color="currentColor" /><span className="ebs-opt-l">Thêm chi nhánh</span>
            </button>
          </div>
        )}
      </div>
    </EditSheet>
  );
}
