import type { ReadFix, ReadLabel, ReadResult } from '@/app/models/drawing';
import type { FixTarget } from '@/app/services/drawing/read-result';

export function ReadPanel({
  read,
  fixes,
  confirmed,
  onFix,
  onUndo,
  onConfirm,
  onFocusLabel,
}: {
  read: ReadResult<unknown>;
  fixes: ReadFix[];
  confirmed: boolean;
  /** 고치지 않기로 했으면 false로 끝난다 */
  onFix: (target: FixTarget, text: string) => Promise<boolean>;
  onUndo: () => void;
  onConfirm: () => void;
  onFocusLabel: (label: ReadLabel | null) => void;
}) {
  const { labels } = read;
  const info = [...new Set(read.info)];
  return (
    <div className="card readbox">
      <ReadSummary read={read} confirmed={confirmed} onConfirm={onConfirm} />
      {info.length > 0 && (
        <div className="msg info">
          <b>참고</b>
          <ul className="steps">
            {info.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {labels.length > 0 && (
        <>
          <h3>
            읽은 숫자 <span className="muted">({labels.length}개)</span>
          </h3>
          <div className="muted">틀린 숫자는 여기나 도면에서 고칩니다. 빠진 숫자는 도면의 그 자리를 누르세요.</div>
          {labels.some((l) => !l.used && !l.man) && (
            <div className="muted">주황색은 어디에 쓰이는지 찾지 못한 숫자입니다. 형상에는 쓰지 않았습니다.</div>
          )}
          <div className="readnums">
            {labels.map((label, i) => (
              <input
                key={`${i}:${label.s}`}
                aria-label={`읽은 숫자 ${i + 1}`}
                defaultValue={label.s}
                className={label.man ? 'man' : label.used ? '' : 'un'}
                title={label.used ? '형상에 쓰인 숫자' : '어디에 쓰이는지 모르는 숫자'}
                onFocus={() => onFocusLabel(label)}
                onBlur={(e) => {
                  onFocusLabel(null);
                  const input = e.target;
                  if (input.value === label.s) return;
                  void onFix(label, input.value).then((ok) => {
                    if (!ok) input.value = label.s;
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            ))}
          </div>
        </>
      )}
      {fixes.length > 0 && (
        <button type="button" className="small" onClick={onUndo}>
          고친 숫자 되돌리기 ({fixes.length}개)
        </button>
      )}
    </div>
  );
}

function ReadSummary({
  read: { fail, issues },
  confirmed,
  onConfirm,
}: {
  read: ReadResult<unknown>;
  confirmed: boolean;
  onConfirm: () => void;
}) {
  if (fail)
    return (
      <div className="msg err">
        <b>이 도면은 자동으로 읽지 못했습니다.</b>
        <br />
        {fail}
      </div>
    );
  if (!issues.length)
    return (
      <div className="msg ok">
        <b>도면을 모두 읽었습니다.</b> 파란 선이 도면의 외형선과 겹치는지 보세요.
        <button type="button" className="primary" onClick={onConfirm}>
          겹칩니다 → G코드 보기
        </button>
      </div>
    );
  return (
    <div className={`msg ${confirmed ? 'ok' : 'warn'}`}>
      <b>{confirmed ? '확인을 마쳤습니다.' : `확인할 곳이 ${issues.length}개 있습니다.`}</b>
      {!confirmed && ' 도면의 빨간 번호와 비교하세요.'}
      <ol className="steps">
        {issues.map((q, i) => (
          <li key={i}>{q.msg}</li>
        ))}
      </ol>
      {!confirmed && (
        <button type="button" className="primary" onClick={onConfirm}>
          확인했습니다 → G코드 만들기
        </button>
      )}
    </div>
  );
}
