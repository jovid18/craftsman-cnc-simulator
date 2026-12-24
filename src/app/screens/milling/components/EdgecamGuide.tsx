export function EdgecamGuide() {
  return (
    <div className="card">
      <h3>EdgeCAM 작업 순서 (교재)</h3>
      <ol className="steps camsteps">
        <li>
          <b>새 밀링 파트</b>
          <br />
          등각도 → 설정 › 자동스톡 (모델 길이·폭·높이 확인)
        </li>
        <li>
          <b>가공 원점</b>
          <br />
          소재 왼쪽 아래 윗면으로 이동 (XY 왼쪽아래, Z 상단)
        </li>
        <li>
          <b>드릴 점</b>
          <br />
          설정 › 점 → Ø8 드릴 구멍 중심에 생성
        </li>
        <li>
          <b>가공모드 (Ctrl+M)</b>
          <ul>
            <li>
              시퀀스 이름 <code>O____</code>
            </li>
            <li>
              포스트 <code>밀링_화낙_센트롤_공용150609.mcp</code>
            </li>
            <li>초기작업평면 평면도, 좌표계 절대좌표</li>
          </ul>
        </li>
        <li>
          <b>홀가공</b>
          <ul>
            <li>안전높이 20, 접근높이 10, 이송타입 분당이송</li>
            <li>센터드릴 T01 Ø3: 깊이 3</li>
            <li>황삭 펙드릴 T03 Ø8: 깊이 30, 드릴시간 3, 절입량 3</li>
            <li>카운터보어 사용안함</li>
          </ul>
        </li>
        <li>
          <b>황삭가공</b>
          <ul>
            <li>황잔삭 해제, 하향가공, 피치 50%, 스톡선택 현재스톡</li>
            <li>T05 Ø10, 안전높이 20, 절입량 4</li>
          </ul>
        </li>
        <li>
          <b>황삭 수정</b>
          <ul>
            <li>가공방법 동심원, 황정삭피치 1</li>
            <li>접근방법: 진입구간절삭이송 ✔, XY회피거리 10</li>
            <li>접근타입 드릴 → 시작점 = 드릴 점</li>
          </ul>
        </li>
        <li>
          <b>NC데이터 출력</b>
          <br />
          파트이름사용 ✔ → 프로그램번호 4자리
        </li>
      </ol>
      <p className="muted">
        모든 공구: 이송 F100, 회전수 S1000, Z이송 100
        <br />
        드릴 깊이는 끝각 118°를 보정해 <code>-(30 + 4×tan31°) = -32.403</code>으로 나옵니다.
      </p>
    </div>
  );
}
