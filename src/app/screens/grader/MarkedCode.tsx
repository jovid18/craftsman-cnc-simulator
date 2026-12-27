import { useEffect, useRef } from 'react';
import type { Suggestion } from '@/app/services/suggest';
import { adviceTitle, type LineMark } from './line-notes';

// 검사한 G코드. 틀린 곳은 그 줄 옆에, 추천과 정답의 줄은 바로 밑에 보여 준다. 줄을 누르면 고칠 수 있다
export function MarkedCode({
  label,
  text,
  marks,
  go,
  onPick,
  onApply,
  onIgnore,
}: {
  label: string;
  text: string;
  marks: Map<number, LineMark>;
  /** 이 줄을 가운데에 보여 준다 */
  go: { line: number } | null;
  onPick: (line: number) => void;
  /** 학생 G코드에는 없다 */
  onApply?: (items: Suggestion[]) => void;
  onIgnore: (items: Suggestion[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current,
      row = go && el?.querySelector<HTMLElement>(`[data-line="${go.line}"]`);
    if (el && row) el.scrollTop = row.offsetTop - el.clientHeight / 2;
  }, [go]);
  return (
    <div ref={box} className="markedcode" role="group" aria-label={label}>
      {text.split(/\r?\n/).map((code, i) => {
        const { problems = [], change, picks = [] } = marks.get(i) ?? {},
          state = [problems.length && 'bad', change && !change.keep && 'old', go?.line === i && 'now']
            .filter(Boolean)
            .join(' ');
        return (
          <div key={i} data-line={i} title="누르면 고칠 수 있습니다" onClick={() => onPick(i)}>
            {picks.map((item) => (
              <div key={item.kind} className="head" onClick={(e) => e.stopPropagation()}>
                <span>{adviceTitle(item)}</span>
                {onApply && (
                  <button
                    type="button"
                    className="small"
                    aria-label={`${i + 1}행 추천 적용`}
                    onClick={() => onApply([item])}
                  >
                    적용
                  </button>
                )}
                <button
                  type="button"
                  className="small"
                  aria-label={`${i + 1}행 추천 무시`}
                  onClick={() => onIgnore([item])}
                >
                  무시
                </button>
              </div>
            ))}
            <div className={`line ${state}`}>
              <i>{i + 1}</i>
              <i>{change && !change.keep && '−'}</i>
              <code>{code}</code>
              {problems.map((p) => (
                <b key={p.text} className={p.level}>
                  {p.text}
                </b>
              ))}
              {change?.link && <span className="link">{change.link}</span>}
            </div>
            {change?.after.map((next, k) => (
              <div key={k} className="line new">
                <i />
                <i>+</i>
                <code>
                  <Changed before={change.before} after={next} />
                </code>
                {!k && change.answer && <span className="link">{change.answer}</span>}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// 새로 생긴 단어를 진하게 칠한다
function Changed({ before, after }: { before: string; after: string }) {
  const old = new Set(before.split(/\s+/));
  return after.split(/(\s+)/).map((word, i) => (word.trim() && !old.has(word) ? <mark key={i}>{word}</mark> : word));
}
