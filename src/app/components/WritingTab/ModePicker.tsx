// 완성된 G코드를 볼지, 빈 칸에 직접 쓸지 고른다
export function ModePicker({ writing, onChange }: { writing: boolean; onChange: (writing: boolean) => void }) {
  return (
    <div className="row modepicker">
      <b>G코드</b>
      <div className="row" role="group" aria-label="G코드 연습 방법">
        <button type="button" aria-pressed={!writing} onClick={() => onChange(false)}>
          정답 보기
        </button>
        <button type="button" aria-pressed={writing} onClick={() => onChange(true)}>
          직접 작성
        </button>
      </div>
      <span className="muted">
        {writing
          ? '빈 칸에 G코드를 직접 쓰고 검사합니다. 시험처럼 연습할 때 고르세요.'
          : '완성된 G코드와 해설이 바로 나옵니다.'}
      </span>
    </div>
  );
}
