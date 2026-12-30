import { useId, useState } from 'react';
import { ActionsChevron, AddPlus, OpenCaret } from './figmaIcons';
import Roll from '../../components/motion/Roll';
import Collapse from '../../components/motion/Collapse';
import { isPlaceholder } from './serviceList';
import ServiceRows from './ServiceRows';
import '../../styles/service-editor.css';

// Phần "Dịch vụ" trong Chỉnh lịch trên điện thoại (#38, Figma Edit Booking + khung kéo 58693:717).
// Bấm cả hàng tiêu đề để thu gọn; bấm chữ "Dịch vụ" hoặc một dịch vụ để mở Chọn dịch vụ;
// giữ 400ms để nhấc dịch vụ lên và kéo đổi thứ tự (ServiceRows). showTimes: mọi dòng hiện giờ bắt đầu (lịch đã hoàn thành, Figma E5).
export default function ServiceListEditor({ ids, byId, startTime, onChange, onOpenPicker, showTimes = false, sweepOf }) {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const onlyPlaceholder = ids.length === 1 && isPlaceholder(byId(ids[0]));

  const toggle = () => setOpen(o => !o);

  return (
    <div className="se">
      <div className="se-head tap" role="button" tabIndex={0} aria-expanded={open} aria-controls={bodyId}
        onClick={e => { if (!e.target.closest('.se-title')) toggle(); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
        <button type="button" className="se-title tap" onClick={() => onOpenPicker(null)}>
          Dịch vụ <OpenCaret />
        </button>
        <span className={`se-chev ${open ? '' : 'shut'}`}><ActionsChevron /></span>
      </div>
      <Collapse id={bodyId} open={open} innerClass="se-body">
        <ServiceRows ids={ids} byId={byId} startTime={startTime} onChange={onChange}
          onTapRow={onOpenPicker} showTimes={showTimes} sweepOf={sweepOf} />
        <button type="button" className="se-add tap" onClick={() => onOpenPicker(null)}>
          <AddPlus /> <Roll text={onlyPlaceholder ? 'Chọn dịch vụ' : 'Thêm dịch vụ'} />
        </button>
      </Collapse>
    </div>
  );
}
