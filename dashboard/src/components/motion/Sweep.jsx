import { glyphs, letterAt } from './sweepMotion';
import './sweep.css';

// Chữ đang có màu chạy qua. Chỉ dựng trong lúc chạy; máy đọc màn hình đọc cả câu một lần.
// hit: [đầu, cuối] của mấy số vừa khớp trong text, nền sáng của chúng tắt dần cùng lúc
export default function Sweep({ text, delay, hit }) {
  const list = glyphs(text);
  let at = 0;
  const letters = list.map((g, i) => { const from = at; at += g.length; return { from, el: <span key={i} style={{ animationDelay: `${letterAt(i, list.length, delay)}ms` }}>{g}</span> }; });
  const pick = (a, b) => letters.filter(l => l.from >= a && l.from < b).map(l => l.el);
  return (
    <span className="sweep">
      <span className="sweep-say">{text}</span>
      <span className="sweep-run" aria-hidden="true">
        {hit ? <>{pick(0, hit[0])}<span className="pm-hit land">{pick(...hit)}</span>{pick(hit[1], text.length)}</> : pick(0, text.length)}
      </span>
    </span>
  );
}
