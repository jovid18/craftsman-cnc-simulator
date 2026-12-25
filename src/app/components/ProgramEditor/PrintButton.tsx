import { useState } from 'react';

export function PrintButton({ onPrint }: { onPrint: () => boolean }) {
  const [blocked, setBlocked] = useState(false);
  return (
    <>
      {blocked && (
        <span className="msg err" role="alert">
          인쇄 창을 열 수 없습니다. 브라우저의 팝업 차단을 풀거나 복사·저장을 이용하세요.
        </span>
      )}
      <button type="button" className="small" onClick={() => setBlocked(!onPrint())}>
        인쇄용 보기
      </button>
    </>
  );
}
