import { phoneParts } from '../pages/bookings/phoneMatch';
import '../styles/phone-match.css';

// Số điện thoại của khách, tô sáng mấy số vừa gõ. landing: số vừa bay tới, nhún rồi tắt dần
export default function PhoneMark({ phone, digits, landing = false }) {
  const [before, hit, after] = phoneParts(phone, digits);
  return <span className="pm-num">{before}{hit && <span className={`pm-hit${landing ? ' land' : ''}`}>{hit}</span>}{after}</span>;
}
