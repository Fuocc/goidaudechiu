import { phoneParts } from '../pages/bookings/phoneMatch';
import '../styles/phone-match.css';

// Số điện thoại của khách, tô sáng mấy số vừa gõ
export default function PhoneMark({ phone, digits }) {
  const [before, hit, after] = phoneParts(phone, digits);
  return <span className="pm-num">{before}{hit && <span className="pm-hit">{hit}</span>}{after}</span>;
}
