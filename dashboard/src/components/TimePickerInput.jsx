import { useRef } from 'react';
import { TIME_PICKER_MIN_HOUR as MIN_H, TIME_PICKER_MAX_HOUR as MAX_H } from '../config/business';
import { clampTime, joinTime, leaveTime, partsOf } from '../utils/timeParts';

const TimePickerInput = ({ value, onChange }) => {
  const { h, m } = partsOf(value);
  const [hDisplay, mDisplay] = joinTime(h, m).split(':');
  const before = useRef(value); // giờ lúc vào ô, để trả lại khi xóa trống rồi rời đi

  const onFocus = (e) => {
    before.current = value;
    e.target.select();
  };
  const onBlur = () => {
    const next = leaveTime(value, before.current, MIN_H, MAX_H);
    if (next !== value) onChange(next);
  };

  const handleHourKeyDown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(clampTime((isNaN(h) ? MIN_H : h) + (e.key === 'ArrowUp' ? 1 : -1), m, MIN_H, MAX_H));
    }
  };

  const handleMinuteKeyDown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      let nextM = (isNaN(m) ? 0 : m) + (e.key === 'ArrowUp' ? 5 : -5);
      let nextH = h;
      if (nextM >= 60) { nextM = 0; nextH++; }
      if (nextM < 0) { nextM = 55; nextH--; }
      onChange(isNaN(h) ? joinTime(h, nextM) : clampTime(nextH, nextM, MIN_H, MAX_H));
    }
  };

  return (
    <div className="time-picker-input-group">
      <input
        type="text"
        className="time-part-input"
        value={hDisplay}
        onChange={e => {
          const val = e.target.value.replace(/\D/g, '');
          onChange(val === '' ? joinTime(NaN, m) : joinTime(Math.min(parseInt(val), MAX_H), isNaN(m) ? 0 : m));
        }}
        onKeyDown={handleHourKeyDown}
        onBlur={onBlur}
        onFocus={onFocus}
        placeholder="--"
      />
      <span className="time-separator">:</span>
      <input
        type="text"
        className="time-part-input"
        value={mDisplay}
        onChange={e => {
          const val = e.target.value.replace(/\D/g, '');
          onChange(joinTime(h, val === '' ? NaN : parseInt(val)));
        }}
        onKeyDown={handleMinuteKeyDown}
        onBlur={onBlur}
        onFocus={onFocus}
        placeholder="--"
      />
    </div>
  );
};

export default TimePickerInput;
