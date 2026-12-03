import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { Check, Plus, CaretUpDown } from '@phosphor-icons/react';
import { clickableProps } from '../utils/a11y';
import { isAdminRole } from '../utils/roles';
import '../styles/BranchDropdown.css';

// Ảnh chi nhánh; chưa có ảnh thì dùng ảnh dự phòng theo thứ tự (dùng chung với khay B1 trên Home)
const FALLBACKS = [
  'https://images.unsplash.com/photo-1521590832167-7bfcfaa6362f?w=100&h=100&fit=crop',
  'https://images.unsplash.com/photo-1600948836101-f9ffda59d250?w=100&h=100&fit=crop',
  'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=100&h=100&fit=crop'
];
export function branchImage(branch, branches) {
  if (branch?.image_url) return branch.image_url;
  const idx = branches.findIndex(b => b.id === branch?.id);
  return FALLBACKS[Math.max(0, idx) % FALLBACKS.length];
}

// caret: mũi tên riêng (Home điện thoại dùng CaretDown của Figma); mặc định ⇅ như cũ
export default function BranchDropdown({ branches, value, onChange, caret }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const { user } = useUser();
  // Chỉ admin/dev được thêm chi nhánh (trang /branches cũng chỉ dành cho admin)
  const role = user?.publicMetadata?.role;
  const isAdmin = isAdminRole(role);

  const selectedBranch = branches.find((b) => b.id === value) || branches[0];

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const goAddBranch = () => {
    setIsOpen(false);
    navigate('/branches?action=add');
  };

  return (
    <div className="branch-dropdown-container" ref={dropdownRef}>
      <button
        className="branch-dropdown-trigger tap"
        onClick={() => setIsOpen(!isOpen)}
      >
        {selectedBranch && (
          <img
            src={branchImage(selectedBranch, branches)}
            alt={selectedBranch.name}
          />
        )}
        <span>{selectedBranch ? selectedBranch.name : 'Chọn chi nhánh'}</span>
        {caret ?? <CaretUpDown size={16} color="#6B7280" className="dropdown-icon" />}
      </button>

      {isOpen && (
        <div className="branch-dropdown-menu">
          <div className="branch-dropdown-header">
            CHỌN CHI NHÁNH
          </div>
          
          <div className="branch-dropdown-list">
            {branches.map((b) => {
              const isSelected = b.id === value;
              const selectBranch = () => {
                onChange(b.id);
                setIsOpen(false);
              };
              return (
                <div
                  key={b.id}
                  onClick={selectBranch}
                  {...clickableProps(selectBranch)}
                  className={`branch-dropdown-item tap ${isSelected ? 'selected' : ''}`}
                >
                  <img
                    src={branchImage(b, branches)}
                    alt={b.name}
                  />
                  <span>
                    {b.name}
                  </span>
                  {isSelected && <Check size={18} color="#059669" />}
                </div>
              );
            })}
          </div>

          {isAdmin && (
            <>
              <div className="branch-dropdown-divider" />

              <div
                onClick={goAddBranch}
                {...clickableProps(goAddBranch)}
                className="branch-dropdown-add"
              >
                <Plus size={20} className="add-icon" />
                <span>Thêm Chi Nhánh</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
