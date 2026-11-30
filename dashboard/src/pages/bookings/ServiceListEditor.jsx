import { useRef, useState } from 'react';
import { ActionsChevron, AddPlus, OpenCaret } from './figmaIcons';
import Roll from '../../components/motion/Roll';
import { setCollapsed } from '../../components/motion/collapse';
import { isPlaceholder } from './serviceList';
import ServiceRows from './ServiceRows';
import '../../styles/service-editor.css';

// Phần "Dịch vụ" trong Chỉnh lịch trên điện thoại (#38, Figma Edit Booking + khung kéo 58693:717).
// Bấm cả hàng tiêu đề để thu gọn; bấm chữ "Dịch vụ" hoặc một dịch vụ để mở Chọn dịch vụ;
// giữ 400ms để nhấc dịch vụ lên và kéo đổi thứ tự (ServiceRows). showTimes: mọi dòng hiện giờ bắt đầu (lịch đã hoàn thành, Figma E5).
export default function ServiceListEditor({ ids, byId, startTime, onChange, onOpenPicker, showTimes = false }) {
  const [open, setOpen] = useState(true);
  const bodyRef = useRef(null);
  const onlyPlaceholder = ids.length === 1 && isPlaceholder(byId(ids[0]));

  const toggle = () => {
    setCollapsed(bodyRef.current, open);
    setOpen(o => !o);
  };

  return (
    <div className="se">
      <div className="se-head tap" role="button" tabIndex={0} aria-expanded={open}
        onClick={e => { if (!e.target.closest('.se-title')) toggle(); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
        <button type="button" className="se-title tap" onClick={() => onOpenPicker(null)}>
          Dịch vụ <OpenCaret />
        </button>
        <span className={`se-chev ${open ? '' : 'shut'}`}><ActionsChevron /></span>
      </div>
      <div className="se-body" ref={bodyRef}>
        <ServiceRows ids={ids} byId={byId} startTime={startTime} onChange={onChange}
          onTapRow={onOpenPicker} showTimes={showTimes} />
        <button type="button" className="se-add tap" onClick={() => onOpenPicker(null)}>
          <AddPlus /> <Roll text={onlyPlaceholder ? 'Chọn dịch vụ' : 'Thêm dịch vụ'} />
        </button>
      </div>
    </div>
  );
}
