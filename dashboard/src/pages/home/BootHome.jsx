import { useState } from 'react';
import { Bell } from '@phosphor-icons/react';
import { toDateStr } from '../../utils/time';
import { getLogicalDate } from '../bookings/helpers';
import { Bars, DayHead, Section } from './HomeFrame';
import { markBoot } from './homeLoading';
import WeekStrip from './WeekStrip';

// Trên điện thoại, trong lúc chờ đăng nhập: khung Home với các vạch xám thay cho "Đang tải...".
// Chỉ để nhìn (inert); đăng nhập xong thì Home thật thế vào đúng chỗ này.
export default function BootHome() {
  const [week] = useState(() => { markBoot(); return { date: toDateStr(getLogicalDate()) }; });
  return (
    <div className="app-layout" inert aria-busy="true">
      <div className="main-content"><div className="page-content"><div className="full-view ph-page">
        <div className="ph-home">
          <header className="ph-top">
            <div className="ph-account" />
            <div className="ph-icons"><span className="ph-icon"><Bell size={20} color="#292524" /></span><span className="ph-acct-gap" /></div>
          </header>
          <div className="ph-sheet">
            <DayHead date={week.date} />
            <WeekStrip date={week.date} week={week} onPick={() => {}} />
            <Bars />
            <Section id="staff" title="Nhân viên"><Bars staff /></Section>
          </div>
        </div>
      </div></div></div>
    </div>
  );
}
