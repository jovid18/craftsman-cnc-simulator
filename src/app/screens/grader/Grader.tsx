import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { CodeArea } from '@/app/components/ProgramEditor';
import { Tabs } from '@/app/components/Tabs';
import { Paper } from '@/app/components/WritingTab';
import { clock, hasError, idleSeconds, type Inspection, type MadeAnswer, timeChecks } from '@/app/services/grading';
import type { Operation } from '@/app/models/turning-project';
import { type AnswerDrawing, DrawingToAnswer, type OpenDrawing } from './DrawingToAnswer';
import { type LineNote, lineMarks, lineNotes, withAnswerLines } from './line-notes';
import { MarkedCode } from './MarkedCode';
import { type AnswerLines, answerLines } from '@/app/services/answer-lines';
import type { Suggestion, Suggestions, SuggestionSpot } from '@/app/services/suggest';
import type { Check, CheckPlace } from '@/app/services/simulation';

export type Texts = Record<Operation, string>;
export interface Grading<Job, Run, Gap, Project> {
  /** 밀링은 1, 선반은 1차와 2차 */
  ops: Operation[];
  run: (job: Job, texts: Texts) => Run;
  compare: (job: Job, answer: Run, student: Run) => { checks: Check[]; gaps: Gap[] };
  /** 시간을 줄이는 추천. 학생에게는 정답의 이송도 알려 준다 */
  suggest: (job: Job, texts: Texts, run: Run, answer?: Run) => Suggestions;
  /** 다 깎은 모양. gaps는 정답과 다른 곳이다 */
  views: (run: Run, gaps: Gap[]) => View[];
  drawing: AnswerDrawing<Job, Project>;
}
type View = [name: string, view: ReactNode];
interface Graded<Run, Gap> {
  run: Run;
  advice: Suggestions;
  checks: Check[];
  gaps: Gap[];
  /** 틀렸을 때, 이 줄로 바꾸면 합격하는 정답의 줄 */
  fixes: AnswerLines[];
}
const matches = (list: SuggestionSpot[]) => (s: SuggestionSpot) =>
  list.some((x) => x.kind === s.kind && x.op === s.op && x.from === s.from && x.tool === s.tool);
/** 무시한 것을 뺀 추천 */
const without = (advice: Suggestions, ignored: SuggestionSpot[]) =>
  ignored.length ? advice.pick((s) => !matches(ignored)(s)) : advice;
const EMPTY: Texts = { 1: '', 2: '' };
const NONE: LineNote[] = [];
const TABS = [
  ['job', '① 소재와 도면'],
  ['answer', '② 모의 정답'],
  ['student', '③ 학생 채점'],
] as const;
type Tab = (typeof TABS)[number][0];

// 모의 정답을 먼저 검사하고, 에러가 없을 때 학생 G코드를 채점한다.
// 소재나 공구(job)가 바뀌면 앞의 결과를 지운다
export function Grader<Job, Run extends Inspection, Gap, Project>({
  conditions,
  job,
  onJob,
  grading: { ops, run, compare, suggest, views, drawing },
}: {
  conditions: ReactNode;
  job: Job;
  onJob: (job: Job) => void;
  grading: Grading<Job, Run, Gap, Project>;
}) {
  const [tab, setTab] = useState<Tab>('job');
  const [texts, setTexts] = useState({ answer: EMPTY, student: EMPTY });
  /** 도면에서 만들어 넣은 그대로의 정답과 확인할 것 */
  const [made, setMade] = useState<Pick<MadeAnswer<Job>, 'texts' | 'notes'> | null>(null);
  /** 추천을 적용한 차례. 하나씩 되돌린다 */
  const [applied, setApplied] = useState<{ before: Texts; after: Texts; ignored: SuggestionSpot[] }[]>([]);
  const [ignored, setIgnored] = useState<Record<'answer' | 'student', SuggestionSpot[]>>({ answer: [], student: [] });
  /** 고른 추천만 넣으면 결과가 달라져서 적용하지 않았다 */
  const [refused, setRefused] = useState(false);
  /** start는 사람이 검사를 시작할 때마다 바뀐다. 추천을 적용한 뒤의 검사에서는 그대로다 */
  const [answerRun, setAnswer] = useState<{ job: Job; run: Run; advice: Suggestions; start: object } | null>(null);
  const [opened, setOpened] = useState<OpenDrawing<Project> | null>(null);
  const [graded, setGraded] = useState<Graded<Run, Gap> | null>(null);
  const answer = answerRun && answerRun.job === job ? answerRun.run : null,
    result = answer && graded,
    ready = answer && !hasError(answer.errors),
    answerAdvice = useMemo(() => answerRun && without(answerRun.advice, ignored.answer), [answerRun, ignored.answer]),
    studentAdvice = useMemo(() => graded && without(graded.advice, ignored.student), [graded, ignored.student]),
    lastApplied = applied.at(-1),
    answerNotes = useMemo(
      () => (answerRun && answerAdvice ? lineNotes(answerRun.run.errors, answerAdvice.items, ops) : NONE),
      [answerRun, answerAdvice, ops],
    ),
    studentNotes = useMemo(
      () =>
        graded && studentAdvice
          ? withAnswerLines(
              lineNotes([...graded.run.errors, ...graded.checks], studentAdvice.items, ops),
              graded.fixes,
              texts.student,
            )
          : NONE,
      [graded, studentAdvice, ops, texts.student],
    ),
    paper: View[] = opened
      ? [
          [
            '도면',
            'source' in opened ? (
              <Paper key="paper" source={opened.source}>
                {null}
              </Paper>
            ) : (
              <Paper key="paper" source={null}>
                {drawing.sheet(opened.project)}
              </Paper>
            ),
          ],
        ]
      : [],
    written = (t: Texts) => ops.some((op) => t[op].trim());

  const edit = (who: 'answer' | 'student', op: Operation, text: string) => {
    setTexts({ ...texts, [who]: { ...texts[who], [op]: text } });
    // 줄이 달라지므로 무시한 추천도 다시 고르게 한다
    setIgnored({ ...ignored, [who]: [] });
    if (who === 'answer') setAnswer(null);
    setGraded(null);
  };
  const checkAnswer = (by = job, code = texts.answer, done = run(by, code), start: object = {}) => {
    setAnswer({ job: by, run: done, advice: suggest(by, code, done), start });
    setRefused(false);
    setGraded(null);
  };
  const fill = (next: MadeAnswer<Job>) => {
    onJob(next.job);
    setMade(next);
    setIgnored((old) => ({ ...old, answer: [] }));
    setTexts((t) => ({ ...t, answer: next.texts }));
    checkAnswer(next.job, next.texts);
    setTab('answer');
  };
  // 추천을 넣거나 되돌린다. 사람이 쓴 것이 아니면 다음 도면으로 바꿀 때 묻지 않는다
  const swapAnswer = (next: Texts, nextIgnored: SuggestionSpot[], done?: Run) => {
    if (texts.answer === made?.texts) setMade({ ...made, texts: next });
    setTexts({ ...texts, answer: next });
    setIgnored({ ...ignored, answer: nextIgnored });
    checkAnswer(job, next, done, answerRun?.start);
  };
  // 추천은 모두 넣었을 때만 확인된 것이다. 고른 것만 넣고 다시 가공해서 결과가 같을 때만 바꾼다
  const applyAdvice = ({ texts: after, moved }: Suggestions) => {
    if (!answer) return;
    const done = run(job, after);
    if (hasError(done.errors) || hasError(compare(job, answer, done).checks)) {
      setRefused(true);
      return;
    }
    setApplied([...applied, { before: texts.answer, after, ignored: ignored.answer }]);
    swapAnswer(
      after,
      ignored.answer.map((s) => ({ ...s, from: moved(s.op, s.from) })),
      done,
    );
  };
  const undoAdvice = () => {
    if (!lastApplied) return;
    setApplied(applied.slice(0, -1));
    swapAnswer(lastApplied.before, lastApplied.ignored);
  };
  const ignore = (who: 'answer' | 'student') => (items: Suggestion[]) =>
    setIgnored({ ...ignored, [who]: [...ignored[who], ...items] });
  const gradeStudent = () => {
    if (!answer) return;
    const student = run(job, texts.student),
      { checks, gaps } = compare(job, answer, student),
      passes = (t: Texts) => {
        const done = run(job, t);
        return !hasError(done.errors) && !hasError(compare(job, answer, done).checks);
      },
      wrong = hasError(student.errors) || hasError(checks);
    setGraded({
      run: student,
      advice: suggest(job, texts.student, student, answer),
      checks,
      gaps,
      fixes: wrong ? answerLines(texts.student, texts.answer, passes) : [],
    });
  };
  return (
    <>
      <Tabs
        tabs={TABS}
        current={tab}
        locked={{ student: ready ? undefined : '② 모의 정답을 먼저 검사하세요' }}
        onChange={setTab}
      />
      <main className="grader">
        <section hidden={tab !== 'job'}>
          <h3>
            소재와 공구 <span className="muted">G코드에 없는 값입니다. 문제와 다르면 고치세요.</span>
          </h3>
          {conditions}
          <DrawingToAnswer
            {...drawing}
            job={job}
            written={written(texts.answer) && texts.answer !== made?.texts}
            onMade={fill}
            onShow={setOpened}
            onStale={() => {
              setAnswer(null);
              setGraded(null);
            }}
          />
        </section>
        <Side
          name="모의 정답"
          hidden={tab !== 'answer'}
          ops={ops}
          texts={texts.answer}
          onEdit={(op, text) => edit('answer', op, text)}
          action={
            <button type="button" className="primary" disabled={!written(texts.answer)} onClick={() => checkAnswer()}>
              정답 검사
            </button>
          }
          notes={answer ? answerNotes : NONE}
          start={answerRun?.start}
          onApply={(items) => answerAdvice && applyAdvice(answerAdvice.pick(matches(items)))}
          onIgnore={ignore('answer')}
          views={[...(answer ? views(answer, []) : []), ...paper]}
          empty="G코드를 넣고 [정답 검사]를 누르면 결과가 나옵니다. 도면이 있으면 ①에서 만들 수 있습니다."
        >
          {answer && answerAdvice && (
            <>
              {ready ? (
                <Verdict
                  pass
                  text="정답으로 쓸 수 있습니다"
                  note="치수가 도면과 맞는지는 알 수 없습니다. 모양을 도면과 비교하세요."
                >
                  <button type="button" className="small" onClick={() => setTab('student')}>
                    학생 채점하기 →
                  </button>
                </Verdict>
              ) : (
                <Verdict
                  pass={false}
                  text="정답을 먼저 고쳐 주세요"
                  note="에러가 있으면 학생 G코드를 채점하지 않습니다."
                />
              )}
              <Rest
                checks={[...(made?.texts === texts.answer ? made.notes : []), ...answer.errors.filter(placeless)]}
              />
              <Time
                run={answer}
                advice={answerAdvice}
                hidden={answerRun!.advice.items.length - answerAdvice.items.length}
                onShowHidden={() => setIgnored({ ...ignored, answer: [] })}
                onApply={() => applyAdvice(answerAdvice)}
              />
              {refused && (
                <div className="msg warn" role="alert">
                  이 추천은 다른 추천과 함께 넣어야 결과물이 같습니다. G코드를 바꾸지 않았습니다.
                </div>
              )}
              {lastApplied?.after === texts.answer && (
                <div className="msg info">
                  추천을 적용한 G코드입니다.{' '}
                  <button type="button" className="small" onClick={undoAdvice}>
                    방금 적용한 것 되돌리기
                  </button>
                </div>
              )}
            </>
          )}
        </Side>
        <Side
          name="학생"
          hidden={tab !== 'student'}
          ops={ops}
          texts={texts.student}
          onEdit={(op, text) => edit('student', op, text)}
          action={
            <button
              type="button"
              className="primary"
              disabled={!ready || !written(texts.student)}
              onClick={gradeStudent}
            >
              채점
            </button>
          }
          notes={result ? studentNotes : NONE}
          start={graded ?? undefined}
          onIgnore={ignore('student')}
          views={[...(result ? views(result.run, result.gaps) : []), ...paper]}
          empty="학생의 G코드를 넣고 [채점]을 누르면 결과가 나옵니다."
        >
          {answer && result && studentAdvice && (
            <>
              <StudentVerdict errors={result.run.errors} checks={result.checks} />
              <Rest checks={[...result.run.errors, ...result.checks].filter(placeless)} />
              <Time
                run={result.run}
                advice={studentAdvice}
                hidden={result.advice.items.length - studentAdvice.items.length}
                onShowHidden={() => setIgnored({ ...ignored, student: [] })}
                answer={answer}
              />
            </>
          )}
        </Side>
      </main>
    </>
  );
}

function StudentVerdict({ errors, checks }: { errors: Check[]; checks: Check[] }) {
  const why = [hasError(errors) && '에러가 있습니다.', hasError(checks) && '결과물이 정답과 다릅니다.'].filter(Boolean);
  return why.length ? (
    <Verdict pass={false} text="불합격" note={why.join(' ')} />
  ) : (
    <Verdict pass text="합격" note="에러가 없고 결과물이 정답과 같습니다." />
  );
}

function Verdict({ pass, text, note, children }: { pass: boolean; text: string; note: string; children?: ReactNode }) {
  return (
    <div className={`msg verdict ${pass ? 'ok' : 'err'}`} role="status">
      <b>{text}</b> {note} {children}
    </div>
  );
}

const placeless = ([level, , at]: Check) => level !== 'ok' && !at;

// 줄을 모르는 문제. 줄을 아는 것은 코드 옆에 적는다
function Rest({ checks }: { checks: Check[] }) {
  return checks.map(([level, text]) => (
    <div key={text} className={`msg ${level}`}>
      {text}
    </div>
  ));
}

// 가공 시간. 합격과는 관계없다
function Time({
  run: { timing },
  advice: { items },
  hidden,
  onShowHidden,
  answer,
  onApply,
}: {
  run: Inspection;
  advice: Suggestions;
  answer?: Inspection;
  /** 무시한 추천의 수 */
  hidden: number;
  onShowHidden: () => void;
  /** 추천을 모두 넣는다. 학생 G코드에는 없다 */
  onApply?: () => void;
}) {
  const advised = items.flatMap((i) => (i.kind === 'feed' && i.tool != null ? [i.tool] : [])),
    slow = answer ? timeChecks(answer.timing, timing, advised).filter(([level]) => level !== 'ok') : [],
    saved = items.reduce((sum, i) => sum + i.seconds, 0);
  return (
    <>
      <Rest checks={slow} />
      <p className="time">
        예상 가공 시간 <b>{clock(timing.total)}</b>
        {answer && ` (정답 ${clock(answer.timing.total)}, 합격과 관계없음)`} · 그중 깎지 않는 시간{' '}
        {clock(idleSeconds(timing))}
      </p>
      {items.length > 0 && (
        <p className="time">
          추천 {items.length}개를 모두 고치면 <b>{clock(timing.total - saved)}</b>. 고쳐도 깎은 모양은 그대로입니다.{' '}
          {onApply && (
            <button type="button" className="small" onClick={onApply}>
              추천 모두 적용
            </button>
          )}
        </p>
      )}
      {hidden > 0 && (
        <p className="time">
          무시한 추천 {hidden}개{' '}
          <button type="button" className="small" onClick={onShowHidden}>
            다시 보기
          </button>
        </p>
      )}
    </>
  );
}

// 코드 위에서 표시를 하나씩 넘겨 본다. 옆에 다 못 적은 말도 여기에 나온다
function NoteBar({ notes, start, onGo }: { notes: LineNote[]; start?: object; onGo: (at: CheckPlace) => void }) {
  // 다시 검사하면 처음 표시부터 본다. 추천을 적용하거나 무시하면 보던 자리에 머문다
  const [seen, setSeen] = useState({ start, index: 0 });
  const index = seen.start === start ? Math.min(seen.index, notes.length - 1) : 0,
    note = notes[index],
    move = (next: number) => {
      setSeen({ start, index: next });
      onGo(notes[next].at);
    };
  // 틀린 곳이 있으면 처음부터 그 줄을 보여 준다
  const [first] = notes,
    wrong = first.level === 'err' ? first.at : null,
    line = wrong?.line,
    op = wrong?.op;
  useEffect(() => {
    if (line != null) onGo({ op, line });
  }, [start, op, line, onGo]);
  return (
    <div className="notebar">
      <button type="button" className="small" disabled={!index} onClick={() => move(index - 1)}>
        ‹ 이전
      </button>
      <button type="button" className="small" disabled={index === notes.length - 1} onClick={() => move(index + 1)}>
        다음 ›
      </button>
      <span className="muted">
        {index + 1}/{notes.length}
      </span>
      <button
        type="button"
        className={`msg ${note.level === 'tip' ? 'ok' : note.level}`}
        title="누르면 그 줄로 갑니다"
        onClick={() => onGo(note.at)}
      >
        {note.text}
      </button>
    </div>
  );
}

// 다 깎은 모양과 도면을 같은 자리에서 바꿔 본다
function Viewer({ name, views }: { name: string; views: View[] }) {
  const [picked, setPicked] = useState('');
  if (!views.length) return null;
  const current = views.some(([v]) => v === picked) ? picked : views[0][0];
  return (
    <div className="viewer">
      <div className="row choice" role="group" aria-label={`${name} 보기`}>
        {views.map(([v]) => (
          <button key={v} type="button" className="small" aria-pressed={v === current} onClick={() => setPicked(v)}>
            {v}
          </button>
        ))}
      </div>
      {views.map(([v, view]) => (
        <div key={v} className="viewbox" hidden={v !== current}>
          {view}
        </div>
      ))}
    </div>
  );
}

// 왼쪽은 G코드와 그 줄에 대한 말, 오른쪽은 판정과 그림
function Side({
  name,
  hidden,
  ops,
  texts,
  onEdit,
  action,
  notes,
  start,
  onApply,
  onIgnore,
  views,
  empty,
  children,
}: {
  name: string;
  hidden: boolean;
  ops: Operation[];
  texts: Texts;
  onEdit: (op: Operation, text: string) => void;
  action: ReactNode;
  notes: LineNote[];
  /** 검사를 새로 시작하면 바뀐다 */
  start?: object;
  onApply?: (items: Suggestion[]) => void;
  onIgnore: (items: Suggestion[]) => void;
  views: View[];
  /** 결과가 없을 때의 안내 */
  empty: string;
  children: ReactNode;
}) {
  const [op, setOp] = useState<Operation>(1);
  const [place, setPlace] = useState<CheckPlace | null>(null);
  const go = useCallback((at: CheckPlace) => {
    setOp(at.op ?? 1);
    setPlace({ ...at });
  }, []);
  // 검사하면 표시한 코드를 보여 주고, 고치려고 누르면 입력 칸으로 바꾼다
  const [editing, setEditing] = useState<LineNote[]>(NONE);
  const marked = notes.length > 0 && editing !== notes;
  const marks = useMemo(() => ({ 1: lineMarks(notes, 1), 2: lineMarks(notes, 2) }), [notes]);
  return (
    <section className="side" aria-label={name} hidden={hidden}>
      <div className="codeside">
        <div className="row spread">
          <h3>{name} G코드</h3>
          <span className="row">
            {ops.length > 1 && (
              <span className="row choice" role="group" aria-label={`${name} 단계`}>
                {ops.map((o) => (
                  <button key={o} type="button" className="small" aria-pressed={o === op} onClick={() => setOp(o)}>
                    {o}차
                  </button>
                ))}
              </span>
            )}
            {notes.length > 0 && (
              <button type="button" className="small" onClick={() => setEditing(marked ? notes : NONE)}>
                {marked ? '코드 고치기' : '표시 보기'}
              </button>
            )}
            {action}
          </span>
        </div>
        {notes.length > 0 && <NoteBar notes={notes} start={start} onGo={go} />}
        {ops.map((o) => {
          const label = `${name} G코드${ops.length > 1 ? ` ${o}차` : ''}`,
            here = place && (place.op ?? 1) === o ? place : null;
          return (
            <Fragment key={o}>
              <div className="codebox" hidden={o !== op || marked}>
                <CodeArea
                  label={label}
                  placeholder={`${ops.length > 1 ? `${o}차 ` : ''}G코드를 붙여 넣으세요`}
                  text={texts[o]}
                  go={marked ? null : here}
                  onEdit={(text) => onEdit(o, text)}
                />
              </div>
              {marked && (
                <div className="codebox" hidden={o !== op}>
                  <MarkedCode
                    label={`${label} 검사 표시`}
                    text={texts[o]}
                    marks={marks[o]}
                    go={here}
                    onApply={onApply}
                    onIgnore={onIgnore}
                    onPick={(line) => {
                      // 글자를 끌어서 고르는 중이면 그대로 둔다
                      if (getSelection()?.isCollapsed === false) return;
                      setEditing(notes);
                      go({ op: o, line });
                    }}
                  />
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
      <div className="resultside">
        {children || <p className="muted">{empty}</p>}
        <Viewer name={name} views={views} />
      </div>
    </section>
  );
}
