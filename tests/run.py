"""React 앱(src)의 판독 코드가 도면을 제대로 읽는지 채점한다. 사용법은 README.md 참고.

  python3 tests/run.py                       연습 도면 전체를 채점하고 지난 결과(results.json)와 비교
  python3 tests/run.py mill                  밀링만 (lathe: 선반만)
  python3 tests/run.py mill real r3_         이름이 real, r3_ 로 시작하는 도면만
  python3 tests/run.py --save                채점 결과를 새 기준으로 저장
  python3 tests/run.py --check mill 새도면.pdf   정답이 없는 도면을 읽어 쪽마다 상태를 보여준다
"""
import collections, concurrent.futures as cf, glob, json, os, subprocess, sys
import compare_lathe, compare_mill

HERE = os.path.dirname(os.path.abspath(__file__))
REAL = {'mill': '밀링_도면.pdf', 'lathe': '선반_도면.pdf'}
READER = os.path.join(HERE, '.build', 'readpdf.js')
RESULTS = os.path.join(HERE, 'results.json')
ORDER = ['정답', '정답+확인요청', '틀림+확인요청', '못읽음', '경고없이틀림']   # 뒤로 갈수록 나쁘다


def build_reader():
    r = subprocess.run(['npm', 'run', '--silent', 'build:reader'], cwd=os.path.join(HERE, '..'), capture_output=True, text=True)
    if r.returncode:
        sys.exit(f'판독 코드를 묶지 못했습니다. npm ci 를 먼저 실행하세요.\n{(r.stdout + r.stderr)[-800:]}')


def read(kind, pdf, pages=()):
    r = subprocess.run(['node', READER, kind, pdf, *map(str, pages)], capture_output=True, text=True)
    out = [json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')]
    if not out:
        sys.exit(f'{pdf} 을 읽는 도구가 실패했습니다.\n{r.stderr[-800:]}')
    return out


def grade(kind, truth, got):
    if got['fail']:
        return '못읽음', got['fail']
    diff = compare_mill.compare(truth, got['prj'])[0] if kind == 'mill' else compare_lathe.diff(truth, got['prj'])
    ask = got['issues']
    if diff:
        return '틀림+확인요청' if ask else '경고없이틀림', '; '.join(diff)
    return '정답+확인요청' if ask else '정답', ''


def score(job):
    kind, name, truths = job
    pdf = os.path.join(HERE, '..', REAL[kind]) if name == 'real' else os.path.join(HERE, 'drawings', kind, name + '.pdf')
    return [(f"{kind}/{name} {o['page']}쪽", *grade(kind, truths[o['page']], o)) for o in read(kind, pdf, truths)]


def jobs(kinds, prefixes):
    for kind in kinds:
        for f in sorted(glob.glob(os.path.join(HERE, 'drawings', kind, '*.json'))):
            name = os.path.basename(f)[:-5]
            if prefixes and not name.startswith(tuple(prefixes)):
                continue
            t = {int(p): v for p, v in json.load(open(f, encoding='utf-8')).items()}
            pages = list(t)
            for i in range(0, len(pages), 4):
                yield kind, name, {p: t[p] for p in pages[i:i + 4]}


def check(kind, pdf):
    for o in read(kind, pdf):
        print(f"{o['page']}쪽:", '못읽음 - ' + o['fail'] if o['fail'] else f"확인할 곳 {len(o['issues'])}개" if o['issues'] else '읽음')
        for m in o.get('issues') or []:
            print('    -', m)


def main(args):
    if args[:1] in (['-h'], ['--help']):
        return print(__doc__)
    build_reader()
    if args[:1] == ['--check']:
        return check(args[1], args[2])
    save = '--save' in args
    args = [a for a in args if a != '--save']
    kinds = [args.pop(0)] if args and args[0] in REAL else list(REAL)
    old = json.load(open(RESULTS, encoding='utf-8')) if os.path.exists(RESULTS) else {}
    new, why = {}, {}
    with cf.ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as ex:
        for rows in ex.map(score, jobs(kinds, args)):
            for key, g, d in rows:
                new[key], why[key] = g, d
    if not new:
        sys.exit('조건에 맞는 도면이 없습니다.')
    for kind in kinds:
        c = collections.Counter(g for k, g in new.items() if k.startswith(kind + '/'))
        print({'mill': '밀링', 'lathe': '선반'}[kind], sum(c.values()), '쪽:', ', '.join(f'{g} {c[g]}' for g in ORDER if c[g]))
    worse = [k for k in new if k in old and ORDER.index(new[k]) > ORDER.index(old[k])]
    better = [k for k in new if k in old and ORDER.index(new[k]) < ORDER.index(old[k])]
    for title, keys in ('나빠진 쪽', worse), ('좋아진 쪽', better), ('경고 없이 틀린 쪽', [k for k in new if new[k] == ORDER[-1]]):
        print(f'{title}: {len(keys)}')
        for k in keys:
            print(f'    {k}: {old.get(k, "-")} -> {new[k]}  {why[k][:200]}')
    if save:
        json.dump({**old, **new}, open(RESULTS, 'w', encoding='utf-8'), ensure_ascii=False, indent=0, sort_keys=True)
        print('기준을 저장했습니다.')
    sys.exit(1 if worse and not save else 0)


if __name__ == '__main__':
    main(sys.argv[1:])
