# 밀링 · 선반 시뮬레이터

기능사 실기 연습용 React 앱. 주 사용자는 시험을 준비하는 비개발자다. 사용법과 채점 명령은 [README.md](README.md)에 있다.

## 문서 규칙

문서에는 지금의 상태만 쓴다. 바뀐 과정과 이유는 커밋과 PR에 쓴다. 동작이 바뀌면 해당 문장을 새 상태로 고쳐 쓴다.

## 구조

- 고치는 곳은 `src/`다. `main`에 합치면 GitHub Pages에 배포된다.
- `밀링_시뮬레이터.html`, `선반_시뮬레이터.html`은 동결했다. 인터넷 없이 쓰는 판이자 비교 기준이므로 그대로 둔다. 1MB가 넘는 줄이 있으니 `grep` 결과는 `cut -c1-200`으로 자른다.
- `src/app/services/`는 계산만 한다. `window`와 `document`가 없는 Worker에서 돌기 때문에 브라우저 값을 쓰면 배포본에서만 실패한다. 화면에 그리는 파일(`*-view.ts`, `preview.ts`)은 예외다.
- 오래 걸리는 계산은 `services/tasks.ts`에 등록하고 `libs/worker`의 `runTask`로 부른다. 결과는 Worker 밖으로 복사되므로 함수를 담지 않는다.
- 밀링과 선반이 함께 쓰는 것은 `components/`, `hooks/`, `services/drawing/`에 있다. 한쪽에만 필요한 것은 `screens/<기계>/`와 `services/<기계>/`에 둔다.
- 화면 주소와 탭 이름은 `models/routes.ts`에 있다. 빌드가 주소마다 HTML 파일을 만들어 GitHub Pages에서 바로 열린다.
- 재생 규칙은 `services/simulation.ts`의 `Simulation`이다. 화면은 이 모양만 알고, 기계마다의 차이는 각 `simulation.ts`가 맡는다.
- `@ts-nocheck`가 붙은 파일은 HTML의 판독·STEP 계산을 그대로 옮긴 것이다. 타입 대신 채점이 지킨다.
- `models/*-presets.json`은 공개도면의 형상과 치수다. PDF 판독과 별개라서, 판독 코드를 고쳐도 바뀌지 않고 채점도 검사하지 않는다.

## 지켜야 할 동작

- 그림과 적힌 숫자가 다르면 **적힌 숫자**를 따른다. 도면 척도가 NS다.
- 불확실한 판독은 `issues`에 넣는다. 사용자가 확인하기 전에는 `useDrawing`의 `hold`가 G코드 출력을 막는다. 가장 나쁜 결과는 경고 없이 틀리는 것이다.
- 밀링과 선반은 화면 순서, 이름, 모양, 조작을 똑같이 유지한다. 밀링에만 ③ 엣지캠 설정이 있고, 선반의 절삭 조건은 ② 형상 안에 있다.
- 밀링은 항상 빈 화면에서 시작한다. 지난 작업은 [이어서 하기]로만 연다.
- 화면 문구는 쉬운 한국어로 쓴다. 엣지캠 설정 이름은 EdgeCAM 용어를 그대로 쓰고 설명을 붙인다.
- 선반은 G70이 앞의 형상 줄을 다시 실행하므로 동작의 줄 번호가 되돌아간다. 줄 단위 이동은 `TurningSimulation`의 `seekLine`, `lineStop`을 쓴다.

## 확인 방법

| 고친 곳 | 확인 |
|---|---|
| 모든 코드 | `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` |
| 화면 | Chrome에서 직접 조작. 1280×760에서도 시뮬레이션이 한 화면에 들어와야 한다 |
| 판독 코드 | `python3 tests/run.py lathe`와 `mill`을 하나씩 차례로. 동시에 돌리면 컴퓨터가 멈출 만큼 무겁다. 뒤에 `real`을 붙이면 실제 도면만 빠르게 본다 |

- 채점 합격 기준은 `나빠진 쪽: 0`과 `경고 없이 틀린 쪽: 0`이다.
- `services/preset-gcode/`의 JSON은 기존 HTML이 만든 공개도면 59개의 G코드다. G코드를 일부러 바꿨을 때만 차이를 확인하고 새로 만든다.

## 정해지지 않은 것

- 밀링 5번 R6의 중심은 도면에 치수가 없다. 공개도면 데이터는 X7 Y63을 쓰고, 채점에서는 5쪽을 뺀다. 질문은 [확인요청/README.md](확인요청/README.md)에 있다.
