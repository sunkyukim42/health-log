// Shared test cases. Used by tests/engine.test.mjs (Node) and index.html?test (browser).

let seq = 0;
const S = (date, phase, entries, extra = {}) => ({
  id: `s${++seq}`, date, templateDay: extra.day || 'mon', block: extra.block ?? 1, week: extra.week ?? 3, phase,
  startedAt: seq, status: 'done', entries, fatigue: false, armFatigue: false, note: '', ...extra,
});
const En = (exerciseId, unit, sets, extra = {}) => ({
  exerciseId, unit, supersetMode: 'straight', rec: extra.rec || null,
  sets: sets.map(([w, reps, rir = 2, partials = 0]) => ({ weight: w, reps, rir, partials, done: true })),
  ...extra,
});
const reps3 = (w, a, b, c, r = [2, 2, 2]) => [[w, a, r[0]], [w, b, r[1]], [w, c, r[2]]];

function dailyWeights(today, days, start, perDay, E) {
  const out = [];
  for (let i = days; i >= 0; i--) out.push({ date: E.addDays(today, -i), kg: +(start + (days - i) * perDay).toFixed(4) });
  return out;
}

export const cases = [
  {
    id: '1', name: '기록 없음 → 시작 무게 찾기',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const r = E.recommend(ex, { phase: 'adapt', sessions: [], painLogs: [], date: '2026-12-14' });
      t.eq(r.mode, 'startFinder', 'mode');
      t.eq(r.weight, null, 'weight');
      t.includes(r.reason, '6~10회에 RIR 2', 'reason');
    },
  },
  {
    id: '2', name: '인클 스미스 10/10/10 @RIR1 → 72.5kg, 목표 8/8/8, 최소 6',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [1, 1, 2]))])];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 72.5, 'weight');
      t.eq(r.targetReps, [8, 8, 8], 'target');
      t.eq(r.minReps, 6, 'min');
      t.includes(r.reason, '+2.5kg', 'reason');
    },
  },
  {
    id: '3', name: '70x10/9/9 → 유지, 목표 10/10/9',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 9, 9, [1, 1, 1]))])];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 70, 'weight');
      t.eq(r.targetReps, [10, 10, 9], 'target');
      t.includes(r.reason, '총 28회 → 29회', 'reason');
    },
  },
  {
    id: '4a', name: '복합 상단을 RIR 0으로 1회 → 유지',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [
        S('2026-12-21', 'overload', [En(ex.id, 'kg', reps3(70, 9, 9, 8, [1, 1, 1]))]),
        S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [0, 0, 1]))]),
      ];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 70, 'weight');
      t.ok(r.flags.includes('rirOvershoot'), 'flag rirOvershoot');
      t.includes(r.reason, '한 번 더', 'reason');
    },
  },
  {
    id: '4b', name: '같은 무게로 RIR 0 상단 2회 연속 → 증량',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [
        S('2026-12-21', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [0, 0, 0]))]),
        S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [0, 0, 1]))]),
      ];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 72.5, 'weight');
      t.eq(r.targetReps, [8, 8, 8], 'target');
      t.eq(r.minReps, 6, 'min');
      t.includes(r.reason, '2회 연속', 'reason');
    },
  },
  {
    id: '5', name: '커프 레터럴(strict) 상단 1회 → 유지',
    run(E, t) {
      const ex = { ...E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-cuff-lateral'), increment: 2.5 };
      const sessions = [
        S('2026-12-21', 'overload', [En(ex.id, 'lb', [[25, 13, 1], [25, 12, 1], [25, 12, 1], [25, 11, 0]])]),
        S('2026-12-28', 'overload', [En(ex.id, 'lb', [[25, 15, 1], [25, 15, 1], [25, 15, 1], [25, 15, 0]])]),
      ];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 25, 'weight');
      t.ok(r.flags.includes('strictWait'), 'flag strictWait');
      t.includes(r.reason, '한 번 더', 'reason');
    },
  },
  {
    id: '6', name: '커프 레터럴 25lb 2회 연속 상단 → 27.5lb, 목표 13, 최소 10',
    run(E, t) {
      const ex = { ...E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-cuff-lateral'), increment: 2.5 };
      const top = [[25, 15, 1], [25, 15, 1], [25, 15, 1], [25, 15, 0]];
      const sessions = [S('2026-12-21', 'overload', [En(ex.id, 'lb', top)]), S('2026-12-28', 'overload', [En(ex.id, 'lb', top)])];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 27.5, 'weight');
      t.eq(r.targetReps, [13, 13, 13, 13], 'target');
      t.eq(r.minReps, 10, 'min');
    },
  },
  {
    id: '7', name: '스탠딩 카프 12/12/12/11+P3 → 부분반복 무시, 유지',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'tue-standing-calf');
      const sessions = [S('2026-12-29', 'overload', [En(ex.id, 'lb', [[100, 12, 1], [100, 12, 1], [100, 12, 1], [100, 11, 0, 3]])], { day: 'tue' })];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-05' });
      t.eq(r.weight, 100, 'weight');
      t.eq(r.targetReps, [12, 12, 12, 12], 'target');
    },
  },
  {
    id: '8', name: 'W1 적응기 → RIR 2~3, 부분반복 비활성화',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-cuff-lateral');
      const sessions = [S('2026-12-14', 'adapt', [En(ex.id, 'lb', [[20, 12, 3], [20, 12, 3], [20, 11, 2], [20, 11, 2]])], { week: 1 })];
      const a = E.recommend(ex, { phase: 'adapt', sessions, painLogs: [], date: '2026-12-21' });
      t.eq(a.rir, [2, 3], 'rir adapt');
      t.eq(a.partialsEnabled, false, 'partials adapt');
      const o = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2026-12-28' });
      t.eq(o.partialsEnabled, true, 'partials overload');
    },
  },
  {
    id: '9', name: 'W8 디로드 140lb → 120lb, 2세트, RIR 3~4',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-neutral-lat');
      const sessions = [S('2027-01-25', 'overload', [En(ex.id, 'lb', reps3(140, 9, 8, 8, [1, 1, 1]))], { week: 7 })];
      const r = E.recommend(ex, { phase: 'deload', sessions, painLogs: [], date: '2027-02-01' });
      t.eq(r.weight, 120, 'weight');
      t.eq(r.sets, 2, 'sets');
      t.eq(r.rir, [3, 4], 'rir');
      t.eq(r.mode, 'deload', 'mode');
    },
  },
  {
    id: '9a', name: '기본 무게 20kg 스미스: 원판 60kg 디로드 → 총 80kg의 87% → 원판 50kg',
    run(E, t) {
      const ex = { ...E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith'), baseWeight: 20 };
      const sessions = [S('2027-01-25', 'overload', [En(ex.id, 'kg', reps3(60, 9, 8, 8), { base: 20 })], { week: 7 })];
      const r = E.recommend(ex, { phase: 'deload', sessions, painLogs: [], date: '2027-02-01' });
      t.eq(r.weight, 50, 'plates');
      t.eq(Math.round(E.entryBestE1rm(sessions[0].entries[0])), Math.round(80 * (1 + 11 / 30)), 'e1rm uses total');
    },
  },
  {
    id: '10', name: '대체한 날은 원래 종목 비교에서 제외',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const ml = E.resolveExercise(R, 'thu-machine-lateral');
      const cl = E.resolveExercise(R, 'alt-cable-lateral');
      const five = (w, r) => Array.from({ length: 5 }, () => [w, r, 1]);
      const sessions = [
        S('2026-12-24', 'overload', [En(ml.id, 'lb', five(50, 12))], { day: 'thu' }),
        S('2026-12-31', 'overload', [En(cl.id, 'lb', five(15, 12), { substitutedFor: ml.id })], { day: 'thu' }),
      ];
      const ctx = { phase: 'overload', sessions, painLogs: [], date: '2027-01-07' };
      const a = E.recommend(ml, ctx);
      t.eq(a.weight, 50, 'machine lateral weight');
      t.eq(a.targetReps, [13, 12, 12, 12, 12], 'machine target');
      const b = E.recommend(cl, ctx);
      t.eq(b.weight, 15, 'cable lateral uses own history');
      t.eq(cl.originalId, ml.id, 'alt view originalId');
    },
  },
  {
    id: '11', name: '3회 연속 대체 → 기준 종목 고정 제안',
    run(E, t) {
      const sub = (d) => S(d, 'overload', [En('alt-cable-lateral', 'lb', [[15, 12, 1]], { substitutedFor: 'thu-machine-lateral' })], { day: 'thu' });
      const three = [sub('2026-12-24'), sub('2026-12-31'), sub('2027-01-07')];
      const r = E.consecutiveSubs('thu-machine-lateral', three);
      t.eq(r.count, 3, 'count');
      t.eq(r.suggest, true, 'suggest');
      t.eq(r.altId, 'alt-cable-lateral', 'altId');
      const broken = [sub('2026-12-24'), S('2026-12-31', 'overload', [En('thu-machine-lateral', 'lb', [[50, 12, 1]])], { day: 'thu' }), sub('2027-01-07')];
      t.eq(E.consecutiveSubs('thu-machine-lateral', broken).suggest, false, 'reset by original');
    },
  },
  {
    id: '12', name: '상단 달성 + 통증 강도 2 → 한 단계 감량',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [1, 1, 1]))])];
      const painLogs = [{ exerciseId: ex.id, area: 'shoulder', severity: 2, date: '2027-01-02' }];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs, date: '2027-01-04' });
      t.eq(r.weight, 67.5, 'weight');
      t.ok(r.flags.includes('painReduce'), 'flag');
    },
  },
  {
    id: '13', name: '붓기 체크 → 증량 중지 + 진료 경고',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [1, 1, 1]))])];
      const painLogs = [{ exerciseId: ex.id, area: 'shoulder', severity: 1, swelling: true, date: '2026-12-28' }];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs, date: '2027-01-04' });
      t.eq(r.weight, 70, 'weight not increased');
      t.ok(r.flags.includes('redFlag'), 'redFlag');
      t.includes(r.reason, '진료', 'reason');
    },
  },
  {
    id: '14', name: '단위 lb → kg 변경 → 지난 기록을 환산해 이어서 추천',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'lb', reps3(150, 10, 9, 9))])];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.mode, 'normal', 'mode');
      t.eq(r.weight, 67.5, '150lb → 67.5kg');
      t.ok(r.flags.includes('unitConverted'), 'flag');
      t.includes(r.hint, '150lb', 'hint');
    },
  },
  {
    id: '15', name: '리스트 익스텐션 10→15lb (+50%): 나눠서 올리기면 상단 25회로 시작, 1세트면 상단+2',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'sat-wrist-ext');
      const ctx = (sessions) => ({ phase: 'overload', sessions, painLogs: [], date: '2027-01-09' });
      const last = (reps) => [S('2027-01-02', 'overload', [En(ex.id, 'lb', reps.map((r) => [10, r, 2]))], { day: 'sat' })];
      const a = E.recommend(ex, ctx(last([25, 25])));
      t.ok(a.flags.includes('bigJump') && a.flags.includes('stepLoad'), 'bigJump + stepLoad');
      t.eq([a.setWeights, a.targetReps], [[15, 10], [15, 25]], '25/25 (원래 상단) → 첫 세트만 15lb, 나머지 25회');
      const held = E.recommend(ex, ctx(last([25, 24])));
      t.eq([held.weight, held.setWeights], [10, undefined], '25/24 → 상단 미달이라 유지');
      const one = { ...ex, sets: 1 };
      const b = E.recommend(one, ctx(last([25])));
      t.eq(b.weight, 10, '1세트: 25회는 유지 (나눌 세트가 없음)');
      t.includes(b.reason, '27회', '1세트는 상단+2 = 27회 안내');
      const c = E.recommend(one, ctx(last([27])));
      t.eq([c.weight, c.setWeights], [15, undefined], '1세트: 27회 → 15lb');
    },
  },
  {
    id: '16', name: '행잉 레그레이즈 단계 진행',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'fri-hlr');
      const bw = (r, level) => En(ex.id, 'lb', r.map((x) => [null, x, 2]), { level });
      const ctx = (e) => ({ phase: 'overload', sessions: [S('2027-01-01', 'overload', [e], { day: 'fri' })], painLogs: [], date: '2027-01-08' });
      const a = E.recommend(ex, ctx(bw([16, 16, 17, 16], 0)));
      t.eq(a.level, 1, 'L0 → L1');
      t.eq(a.targetReps, [10, 10, 10, 10], 'target 10');
      const b = E.recommend(ex, ctx(bw([20, 20, 20, 20], 1)));
      t.eq(b.level, 2, 'L1 → L2');
      const c = E.recommend(ex, ctx(bw([15, 15, 14, 14], 0)));
      t.eq(c.level, 0, 'stay L0');
      t.eq(c.targetReps, [15, 15, 15, 14], 'weakest +1');
    },
  },
  {
    id: '17', name: '70x5/5/4 (하단 미만) → 감량 제안',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 5, 5, 4, [1, 0, 0]))])];
      const r = E.recommend(ex, { phase: 'overload', sessions, painLogs: [], date: '2027-01-04' });
      t.eq(r.weight, 67.5, 'weight');
      t.ok(r.flags.includes('reduceSuggested'), 'flag');
    },
  },
  {
    id: '18', name: '정체 30/30/29/30 + 같은 부위 다른 종목 상승 → 케이스 1',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const inc = 'mon-incline-smith';
      const sessions = [
        S('2026-12-28', 'overload', [En(inc, 'kg', reps3(70, 10, 10, 10, [1, 1, 1]))]),
        S('2027-01-04', 'overload', [En(inc, 'kg', reps3(70, 10, 10, 10, [1, 1, 1]))]),
        S('2027-01-11', 'overload', [En(inc, 'kg', reps3(70, 10, 10, 9, [1, 1, 1]))]),
        S('2027-01-18', 'overload', [En(inc, 'kg', reps3(70, 10, 10, 10, [1, 1, 1]))]),
        S('2027-01-07', 'overload', [En('thu-chest-press', 'lb', reps3(100, 8, 8, 8))], { day: 'thu' }),
        S('2027-01-14', 'overload', [En('thu-chest-press', 'lb', reps3(100, 9, 8, 8))], { day: 'thu' }),
      ];
      const flags = E.diagnose(R, sessions, { date: '2027-01-19' });
      const f = flags.find((x) => x.type === 'case1');
      t.ok(!!f, 'case1 present');
      t.eq(f && f.exerciseIds, [inc], 'case1 exercise');
    },
  },
  {
    id: '19', name: '상황 A: 목 머신 레터럴만 정체',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const five = (w, r) => Array.from({ length: 5 }, () => [w, r, 1]);
      const sessions = ['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14'].map((d) =>
        S(d, 'overload', [En('thu-machine-lateral', 'lb', five(50, 12))], { day: 'thu' }));
      sessions.push(S('2027-01-09', 'overload', [En('sat-lying-lateral', 'lb', [[20, 14, 1], [20, 14, 1], [20, 14, 1], [20, 14, 1]])], { day: 'sat' }));
      sessions.push(S('2027-01-16', 'overload', [En('sat-lying-lateral', 'lb', [[20, 15, 1], [20, 14, 1], [20, 14, 1], [20, 14, 1]])], { day: 'sat' }));
      const flags = E.diagnose(R, sessions, { date: '2027-01-17' });
      t.ok(flags.some((f) => f.type === 'sitA'), 'sitA');
      t.ok(!flags.some((f) => f.type === 'case1' && f.exerciseIds.includes('thu-machine-lateral')), 'no duplicate case1');
    },
  },
  {
    id: '20a', name: '식단: 월 +0.05kg, 허리 그대로 → +150',
    run(E, t) {
      const today = '2026-12-09';
      const body = { weights: dailyWeights(today, 35, 76, 0.05 / 30, E), tape: [{ date: '2026-11-25', waist: 80 }, { date: '2026-12-09', waist: 80 }], calorieAdjustments: [] };
      const r = E.dietSuggestion(body, today);
      t.eq(r.action, '+150', 'action');
      t.ok(Math.abs(r.rate - 0.05) < 0.01, `rate ${r.rate}`);
    },
  },
  {
    id: '20b', name: '식단: 월 +1.2kg + 허리 연속 2회 +1cm 이상 → -150',
    run(E, t) {
      const today = '2026-12-09';
      const body = {
        weights: dailyWeights(today, 35, 76, 1.2 / 30, E),
        tape: [{ date: '2026-11-11', waist: 80 }, { date: '2026-11-25', waist: 81.2 }, { date: '2026-12-09', waist: 82.4 }],
        calorieAdjustments: [],
      };
      const r = E.dietSuggestion(body, today);
      t.eq(r.action, '-150', 'action');
    },
  },
  {
    id: '20c', name: '식단: 허리 +0.6cm는 증가로 보지 않음 → +150',
    run(E, t) {
      const today = '2026-12-09';
      const body = { weights: dailyWeights(today, 35, 76, 0.05 / 30, E), tape: [{ date: '2026-11-25', waist: 80 }, { date: '2026-12-09', waist: 80.6 }], calorieAdjustments: [] };
      const r = E.dietSuggestion(body, today);
      t.eq(r.waistUp, false, 'waistUp');
      t.eq(r.action, '+150', 'action');
    },
  },
  {
    id: '21', name: '블록 경계: W8 다음 주 → B2 W1',
    run(E, t) {
      const st = { ...E.DEFAULT_SETTINGS };
      const a = E.blockInfo('2027-02-01', st);
      t.eq([a.block, a.week, a.phase], [1, 8, 'deload'], '2027-02-01');
      const b = E.blockInfo('2027-02-08', st);
      t.eq([b.block, b.week, b.phase], [2, 1, 'adapt'], '2027-02-08');
      const c = E.blockInfo('2027-02-07', st);
      t.eq([c.block, c.week], [1, 8], 'sunday of W8');
    },
  },
  {
    id: '22', name: 'weekOffset 보정',
    run(E, t) {
      const a = E.blockInfo('2026-12-21', { ...E.DEFAULT_SETTINGS, weekOffset: 1 });
      t.eq([a.week, a.phase], [3, 'overload'], '+1');
      const b = E.blockInfo('2026-12-21', { ...E.DEFAULT_SETTINGS, weekOffset: -1 });
      t.eq([b.block, b.week, b.phase], [1, 1, 'adapt'], '-1');
      const c = E.blockInfo('2026-12-14', { ...E.DEFAULT_SETTINGS, weekOffset: -1 });
      t.eq(c.phase, 'pre', 'offset below zero → pre');
    },
  },
  {
    id: '23', name: '시험 주간 deload → phase 덮어쓰기',
    run(E, t) {
      const st = { ...E.DEFAULT_SETTINGS, examWeeks: [{ weekStart: '2027-01-04', mode: 'deload' }] };
      const a = E.blockInfo('2027-01-06', st);
      t.eq([a.week, a.phase, a.examMode], [4, 'deload', 'deload'], 'exam deload');
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-neutral-lat');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'lb', reps3(140, 9, 8, 8, [1, 1, 1]))])];
      const r = E.recommend(ex, { phase: a.phase, sessions, painLogs: [], date: '2027-01-06' });
      t.eq([r.mode, r.sets], ['deload', 2], 'deload rec');
      const st2 = { ...E.DEFAULT_SETTINGS, examWeeks: [{ weekStart: '2027-01-04', mode: 'skipSat' }] };
      const b = E.blockInfo('2027-01-06', st2);
      t.eq([b.phase, b.examMode], ['overload', 'skipSat'], 'skipSat keeps phase');
    },
  },
  {
    id: '24', name: '디로드 생략은 블록 3 이상 + injuryFreeBlocks ≥ 2',
    run(E, t) {
      t.eq(E.canSkipDeload(2, { injuryFreeBlocks: 2 }), false, 'B2');
      t.eq(E.canSkipDeload(3, { injuryFreeBlocks: 1 }), false, 'B3 / 1');
      t.eq(E.canSkipDeload(3, { injuryFreeBlocks: 2 }), true, 'B3 / 2');
    },
  },
  {
    id: '25', name: '슈퍼세트 4/3 교대 순서',
    run(E, t) {
      t.eq(E.supersetOrder(4, 3).join(' '), 'A1 B1 A2 B2 A3 B3 A4', 'superset');
      t.eq(E.supersetOrder(4, 3, 'straight').join(' '), 'A1 A2 A3 A4 B1 B2 B3', 'straight');
    },
  },
  {
    id: '26', name: '블록 전 날짜 → pre, 추천에서 제외',
    run(E, t) {
      const a = E.blockInfo('2026-12-10', E.DEFAULT_SETTINGS);
      t.eq([a.pre, a.phase, a.week, a.block], [true, 'pre', 0, 0], 'pre info');
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-10', 'pre', [En(ex.id, 'kg', reps3(70, 10, 10, 10))], { block: 0, week: 0 })];
      const r = E.recommend(ex, { phase: 'adapt', sessions, painLogs: [], date: '2026-12-14' });
      t.eq(r.mode, 'startFinder', 'pre session ignored');
    },
  },
  {
    id: '27', name: '로컬 날짜: 밤 10시 세션은 당일',
    run(E, t) {
      const d = new Date(2026, 11, 14, 22, 0, 0);
      t.eq(E.localDate(d), '2026-12-14', 'localDate 22:00');
      t.eq(E.dayKeyOf(E.localDate(d)), 'mon', 'day key');
      const b = E.blockInfo(E.localDate(d), E.DEFAULT_SETTINGS);
      t.eq([b.block, b.week], [1, 1], 'B1 W1');
      const utc = new Date('2026-12-15T06:00:00Z');
      if (utc.getTimezoneOffset() === 480) {
        t.eq(E.localDate(utc), '2026-12-14', 'PST instant → local day');
        t.eq(utc.toISOString().slice(0, 10), '2026-12-15', 'toISOString would shift to next day');
      } else {
        t.note(`TZ offset ${utc.getTimezoneOffset()}: PST 전용 검사는 Node 실행기에서 수행`);
      }
      t.eq(E.dayDiff('2027-03-13', '2027-03-15'), 2, 'DST-safe dayDiff');
    },
  },
  {
    id: '28', name: '통증 강도 1은 최근 7일만 적용',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10, [1, 1, 1]))])];
      const recent = E.recommend(ex, { phase: 'overload', sessions, painLogs: [{ exerciseId: ex.id, area: 'shoulder', severity: 1, date: '2027-01-01' }], date: '2027-01-04' });
      t.eq(recent.weight, 70, '3 days ago → hold');
      t.ok(recent.flags.includes('noIncrease'), 'warning flag');
      const old = E.recommend(ex, { phase: 'overload', sessions, painLogs: [{ exerciseId: ex.id, area: 'shoulder', severity: 1, date: '2026-12-25' }], date: '2027-01-04' });
      t.eq(old.weight, 72.5, '10 days ago → increase');
    },
  },
  {
    id: '29', name: '원판 계산기 · 기록 안내 (한쪽 / 덤벨 1개 / 원판 합계)',
    run(E, t) {
      const smith = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const b = E.plateBreakdown(smith, 55);
      t.eq([b.perSide, b.plates, b.rest], [27.5, [25, 2.5], 0], 'smith 55kg → 25+2.5 per side');
      const hack = E.resolveExercise(E.DEFAULT_ROUTINE, 'tue-pendulum');
      t.eq(E.plateBreakdown(hack, 180).plates, [45, 45], 'hack 180lb → 45+45 (5·10·25·45lb 원판)');
      t.eq(E.plateBreakdown(hack, 180, { lb: [40, 25, 10, 5] }).plates, [40, 40, 10], '설정한 원판 목록 사용');
      const tbar = E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-tbar');
      t.eq([E.plateBreakdown(tbar, 75).sides, E.plateBreakdown(tbar, 75).plates], [1, [45, 25, 5]], 'T바는 한쪽에만');
      const old = E.migrate({ ...E.createInitialState(), schemaVersion: 1, settings: { ...E.DEFAULT_SETTINGS, plates: { lb: [40, 25, 10, 5] } } });
      t.eq(old.settings.plates.lb, [45, 25, 10, 5], 'v1 데이터의 이전 기본값 40lb → 45lb로 교체');
      const mine = E.migrate({ ...E.createInitialState(), settings: { ...E.DEFAULT_SETTINGS, plates: { lb: [40, 25, 10, 5] } } });
      t.eq(mine.settings.plates.lb, [40, 25, 10, 5], 'v2에서 직접 고른 40lb는 그대로');
      t.eq(E.plateBreakdown(E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-neutral-lat'), 100), null, 'stack machine → none');
      t.includes(E.loadGuide(smith), '원판 양쪽 합계', 'smith guide');
      t.includes(E.loadGuide(E.resolveExercise(E.DEFAULT_ROUTINE, 'alt-incline-db-press')), '덤벨 1개', 'db guide');
      t.includes(E.loadGuide(E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-one-arm-lat')), '한쪽', 'one-arm guide');
      t.includes(E.loadGuide(E.resolveExercise(E.DEFAULT_ROUTINE, 'fri-bulgarian')), '한쪽 다리', 'bulgarian guide');
      t.ok(E.isPerSideReps(E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-one-arm-lat')), 'one-arm /측');
    },
  },
  {
    id: '29e', name: '나눠서 올리기: 큰 증량은 한 세트씩 옮기고, 하단 미만이면 같은 배분 반복',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-pec-deck');
      const R = (sets, extra) => E.recommend(ex, { phase: 'overload', painLogs: [], date: '2027-01-15', sessions: [S('2027-01-08', 'overload', [En(ex.id, 'lb', sets, extra)], { day: 'thu' })] });
      const sl = { rec: { flags: ['stepLoad'] } };
      const a = R([[30, 17, 2], [30, 17, 2], [30, 17, 2]]);
      t.eq([a.setWeights, a.targetReps], [[35, 30, 30], [10, 15, 15]], '30→35 (+17%): 첫 세트만, 가벼운 세트는 상단 15');
      t.includes(E.recWeightLabel(a, 'lb'), '35lb×1세트 + 30lb×2세트', 'label');
      const at = R([[30, 15, 2], [30, 15, 2], [30, 15, 2]]);
      t.eq(at.setWeights, [35, 30, 30], '원래 상단 15/15/15만 채워도 시작');
      const b = R([[35, 11, 2], [30, 17, 2], [30, 16, 2]], sl);
      t.eq([b.setWeights, b.targetReps], [[35, 35, 30], [11, 10, 15]], '35×11 성공 → 앞 2세트');
      const c = R([[35, 9, 2], [30, 17, 2], [30, 17, 2]], sl);
      t.eq([c.setWeights, c.flags.includes('hold')], [[35, 30, 30], true], '35×9 → 같은 배분');
      const d = R([[35, 12, 2], [35, 10, 2], [30, 17, 2]], sl);
      t.eq([d.setWeights, d.weight, d.targetReps], [undefined, 35, [12, 10, 10]], '마지막 → 전부 35');
      const p = E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-chest-press');
      const small = E.recommend(p, { phase: 'overload', painLogs: [], date: '2027-01-15', sessions: [S('2027-01-08', 'overload', [En(p.id, 'lb', [[100, 12, 2], [100, 12, 2], [100, 12, 2]])], { day: 'thu' })] });
      t.eq([small.weight, small.setWeights], [105, undefined], '+5%는 전 세트 같이');
    },
  },
  {
    id: '29f', name: '선택 운동 (앱도미널 크런치 → 토르소 로테이션): 주간 목표 제외, 기존 데이터에 추가·순서 교체',
    run(E, t) {
      const tg = E.weeklyTargets(E.DEFAULT_ROUTINE);
      t.eq(Object.values(tg).reduce((a, b) => a + b, 0), 104, '주간 목표 104 그대로');
      t.eq(E.extrasFor(E.DEFAULT_ROUTINE, 'mon').map((e) => e.id), ['extra-ab-crunch', 'extra-torso-rotation'], '크런치 먼저, 토르소 뒤');
      const torso = E.resolveExercise(E.DEFAULT_ROUTINE, 'extra-torso-rotation');
      t.ok(torso.cue.startsWith('가볍게, 고반복'), '토르소 메모: 가볍게, 고반복');
      t.ok(!E.TRAINING_DAYS.some((d) => E.sessionPlan(E.DEFAULT_ROUTINE, d, E.DEFAULT_SETTINGS, 1).some((e) => e.day === 'extra')), '기본 세션엔 없음');
      const old = E.createInitialState();
      old.schemaVersion = 1;
      delete old.routine.days.extra;
      old.routine.exercises = old.routine.exercises.filter((e) => e.day !== 'extra');
      const m = E.migrate(old);
      t.eq(E.extrasFor(m.routine, 'mon').map((e) => e.id), ['extra-ab-crunch', 'extra-torso-rotation'], 'v1 데이터에 추가');
      t.ok(E.isPerSideReps(E.resolveExercise(m.routine, 'extra-torso-rotation')), '토르소 로테이션은 좌우 각각');
      const v1 = E.createInitialState();
      v1.schemaVersion = 1;
      const [cr, to] = ['extra-ab-crunch', 'extra-torso-rotation'].map((id) => E.findExercise(v1.routine, id));
      [cr.order, to.order, to.cue] = [2, 1, '골반·무릎 고정, 천천히 돌리고 끝에서 1초. 반동 금지. 좌우 각각, 횟수는 약한 쪽'];
      const m2 = E.migrate(v1);
      t.eq(E.extrasFor(m2.routine, 'mon').map((e) => e.id), ['extra-ab-crunch', 'extra-torso-rotation'], '이전 순서(토르소 먼저) → 교체');
      t.ok(E.findExercise(m2.routine, 'extra-torso-rotation').cue.startsWith('가볍게, 고반복'), '이전 메모 → 새 메모');
    },
  },
  {
    id: '29g', name: '기구 사용 중이라 뒤로 미룬 날 하단 미만 → 감량 대신 유지',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-chest-press');
      const R = (extra) => E.recommend(ex, { phase: 'overload', painLogs: [], date: '2027-01-15', sessions: [S('2027-01-08', 'overload', [En(ex.id, 'lb', [[100, 7, 2], [100, 7, 2], [100, 6, 2]], extra)], { day: 'thu' })] });
      t.eq(R().weight, 95, '평소엔 감량 제안');
      const m = R({ movedLater: true });
      t.eq([m.weight, m.flags.includes('movedLater')], [100, true], '밀린 날은 유지');
    },
  },
  {
    id: '29d', name: '증량 단위: 스택 시작점 유지 · 양쪽 원판은 최소 원판×2',
    run(E, t) {
      const ext = { ...E.resolveExercise(E.DEFAULT_ROUTINE, 'fri-leg-ext'), increment: 10 };
      const up = [S('2027-01-01', 'overload', [En(ext.id, 'lb', reps3(25, 17, 17, 17))])];
      t.eq(E.recommend(ext, { phase: 'overload', sessions: up, painLogs: [], date: '2027-01-08' }).weight, 35, '25 → 35 (40 아님)');
      const back = E.recommend(ext, { phase: 'overload', sessions: [S('2027-01-01', 'overload', [En(ext.id, 'lb', reps3(55, 15, 15, 15))])], painLogs: [], date: '2027-01-20' });
      t.eq(back.weight, 45, '55의 90% = 49.5 → 스택에 있는 45');
      const r = E.clone(E.DEFAULT_ROUTINE);
      E.findExercise(r, 'tue-leg-press').increment = 5;
      E.findExercise(r, 'thu-tbar').increment = 5;
      const changed = E.normalizeIncrements(r, E.DEFAULT_SETTINGS);
      t.eq([E.findExercise(r, 'tue-leg-press').increment, E.findExercise(r, 'thu-tbar').increment], [10, 5], '레그프레스 5 → 10, T바는 5 그대로');
      t.ok(changed.length === 1, 'changed list');
      t.eq(E.minPlateStep(E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith')), 2.5, 'kg 스미스 1.25×2');
    },
  },
  {
    id: '29a', name: '휴식: 한쪽씩 운동은 양쪽 끝난 뒤 더 짧게',
    run(E, t) {
      const R = (id) => E.restSecondsFor(E.resolveExercise(E.DEFAULT_ROUTINE, id), E.DEFAULT_SETTINGS, false);
      t.eq(R('mon-incline-smith'), 150, '복합 150s');
      t.eq(R('fri-bulgarian'), 105, '불가리안 105s');
      t.eq(R('thu-one-arm-lat'), 53, '원암 랫풀 53s');
      t.eq(R('mon-cuff-lateral'), 75, '커프 레터럴 75s');
      t.eq(R('sat-lying-lateral'), 75, '사이드 라잉 레터럴 75s');
      t.eq(R('thu-machine-lateral'), 105, '머신 레터럴(양팔) 105s');
      t.eq(R('alt-seated-db-lateral'), 105, '시티드 덤벨 레터럴(양팔) 105s');
      t.eq(R('mon-seated-row'), 150, '시티드 로우 150s');
      const old = E.migrate({ ...E.createInitialState(), settings: { ...E.DEFAULT_SETTINGS, rest: { compound: [120, 180], isolation: [60, 90], lateral: [90, 120], superset: [45, 60] } } });
      t.eq(old.settings.rest.uniLateral, [60, 90], 'migrate adds new keys');
    },
  },
  {
    id: '29b', name: '공백 복귀: 7일까지 평소, 8일+ 유지, 14일+ 90%, 28일+ 80% · 첫 바퀴 전체 적용',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'mon-incline-smith');
      const sessions = [S('2026-12-28', 'overload', [En(ex.id, 'kg', reps3(70, 10, 10, 10))])];
      const rec = (date, ss = sessions) => E.recommend(ex, { phase: 'overload', sessions: ss, painLogs: [], date });
      t.eq(rec('2027-01-04').weight, 72.5, '7일 → 정상 증량');
      const a = rec('2027-01-05');
      t.eq([a.weight, a.flags.includes('returnHold')], [70, true], '8일 → 유지');
      const b = rec('2027-01-11');
      t.eq([b.weight, b.flags.includes('returnReduce')], [62.5, true], '14일 → 90%');
      t.eq(rec('2027-01-25').weight, 55, '28일 → 80%');
      const back = [...sessions, S('2027-01-12', 'overload', [En('tue-hack', 'kg', reps3(100, 10, 10, 10))])];
      t.eq(rec('2027-01-14', back).weight, 62.5, '복귀 후 다른 세션을 했어도 이 종목 첫 회는 90%');
    },
  },
  {
    id: '29c', name: '로테이션: 빠지면 이어서, 2주+ Upper A부터, 4주+ 블록 1주차부터',
    run(E, t) {
      const mk = (date, day) => ({ id: date + day, date, templateDay: day, status: 'done', entries: [] });
      const st = E.DEFAULT_SETTINGS;
      const R = (ss, date, settings = st) => E.rotationState(ss, settings, date);
      t.eq(R([], '2026-12-10').pre, true, '블록 시작 전');
      const r0 = R([], '2026-12-14');
      t.eq([r0.next, r0.week, r0.phase], ['mon', 1, 'adapt'], '첫날 Upper A');
      const two = [mk('2026-12-14', 'mon'), mk('2026-12-15', 'tue')];
      const r1 = R(two, '2026-12-16');
      t.eq([r1.next, r1.restToday], ['thu', true], 'Lower A 다음 날은 휴식, 다음은 Upper B');
      const r2 = R([mk('2026-12-14', 'mon')], '2026-12-17');
      t.eq([r2.next, r2.restToday], ['tue', false], '빠진 Lower A부터 이어서');
      const cyc = (start, n) => {
        const out = [];
        for (let c = 0; c < n; c++) [0, 1, 3, 4, 5].forEach((o, i) => out.push(mk(E.addDays(start, c * 7 + o), E.ROTATION[i])));
        return out;
      };
      const one = cyc('2026-12-14', 1);
      const r3 = R(one, '2026-12-21');
      t.eq([r3.next, r3.week], ['mon', 2], '한 바퀴 끝 → 2주차');
      const late = R(one, '2026-12-28');
      t.eq([late.next, late.week], ['mon', 2], '요일과 무관하게 바퀴 단위로 진행');
      const r4 = R(two, '2026-12-30');
      t.eq([r4.next, r4.week, r4.restart], ['mon', 1, 'rotation'], '15일 공백 → Upper A부터, 같은 주차');
      const three = cyc('2026-12-14', 3);
      const r5 = R(three, E.addDays('2026-12-14', 14 + 5 + 30));
      t.eq([r5.next, r5.week, r5.restart], ['mon', 1, 'block'], '30일 공백 → 블록 1주차');
      const tagged = three.map((s) => ({ ...s }));
      E.recomputeSessionBlocks(tagged, st);
      t.eq([tagged[0].week, tagged[14].week, tagged[14].phase], [1, 3, 'overload'], '세션에 바퀴 기준 주차 기록');
      const skip = { ...st, cycleOverrides: { 0: 'skipSat' } };
      t.eq(R(one.slice(0, 4), '2026-12-19', skip).week, 2, 'Aesthetics 생략 바퀴는 4세션에 끝');
    },
  },
  {
    id: '30', name: '세션 요약: PR · 진전 · 하락 · 첫 기록',
    run(E, t) {
      const r = E.DEFAULT_ROUTINE;
      const p = S('2027-01-04', 'overload', [
        En('mon-incline-smith', 'kg', reps3(70, 10, 9, 9)),
        En('mon-neutral-lat', 'lb', reps3(140, 9, 9, 8)),
        En('mon-seated-row', 'lb', reps3(100, 12, 11, 11)),
      ]);
      const c = S('2027-01-11', 'overload', [
        En('mon-incline-smith', 'kg', reps3(72.5, 10, 9, 8)),
        En('mon-neutral-lat', 'lb', reps3(140, 9, 8, 8)),
        En('mon-seated-row', 'lb', reps3(100, 12, 11, 11)),
        En('mon-low-high-fly', 'lb', reps3(30, 12, 12, 11)),
      ]);
      const out = E.sessionSummary(c, [p, c], r);
      t.eq(out.map((x) => x.status), ['pr', 'down', 'same', 'first'], 'statuses');
      t.includes(out[0].before, '70', 'previous sets shown');
    },
  },
  {
    id: '31', name: '나눠서 올리기 중 (35×1 + 30×2) 가벼운 세트 반복이 줄어도 정체·하락 아님',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const ex = E.resolveExercise(R, 'thu-pec-deck');
      const sl = { rec: { flags: ['stepLoad'] } };
      const thu = (date, sets, extra) => S(date, 'overload', [En(ex.id, 'lb', sets, extra)], { day: 'thu' });
      const sessions = [
        thu('2027-01-07', [[30, 15, 2], [30, 15, 2], [30, 15, 2]]),
        thu('2027-01-14', [[35, 10, 2], [30, 15, 2], [30, 15, 2]], sl),
        thu('2027-01-21', [[35, 10, 2], [30, 14, 2], [30, 13, 2]], sl),
        thu('2027-01-28', [[35, 10, 2], [30, 12, 2], [30, 12, 2]], sl),
      ];
      const series = E.progressSeries(ex, sessions);
      t.eq(series.length, 1, '나눠서 올린 3회는 비교 대상에서 제외');
      t.eq([E.isDeclining(series), E.isStalled(series)], [false, false], '하락·정체 아님');
      const flags = E.diagnose(R, sessions, { date: '2027-01-29' });
      t.ok(!flags.some((f) => (f.exerciseIds || []).includes(ex.id)), '진단 플래그 없음');
      const sum = E.sessionSummary(sessions[3], sessions, R);
      t.eq(sum[0].status, 'step', '세션 요약: 하락 대신 나눠서 올리는 중');
      const plain = sessions.map((s) => ({ ...s, entries: s.entries.map((e) => ({ ...e, rec: null })) }));
      t.eq(E.progressSeries(ex, plain).length, 4, '일반 기록(같은 무게)은 그대로 비교');
      const done = [...sessions, thu('2027-02-04', [[35, 10, 2], [35, 10, 2], [35, 10, 2]])];
      t.eq(E.progressSeries(ex, done).length, 2, '전부 35lb로 옮긴 뒤부터 다시 비교');
    },
  },
  {
    id: '32', name: '스키마: 마이그레이션 여러 번 실행해도 결과 같음 · 기록 방식 필드 채움 · 더 높은 버전 거부',
    run(E, t) {
      const v1 = E.createInitialState();
      v1.schemaVersion = 1;
      for (const e of v1.routine.exercises) {
        for (const it of [e, ...(e.alternatives || [])]) { delete it.loadMode; delete it.plateSides; it.perSide = !!it.perSide && e.id === 'fri-bulgarian'; }
      }
      v1.settings.plates = { ...v1.settings.plates, lb: [40, 25, 10, 5] };
      const m1 = E.migrate(v1);
      t.eq(m1.schemaVersion, E.SCHEMA_VERSION, 'v1 → 최신');
      t.eq(JSON.stringify(E.migrate(m1)), JSON.stringify(m1), 'migrate(migrate(x)) = migrate(x)');
      t.eq(JSON.stringify(E.migrate(E.migrate(m1))), JSON.stringify(m1), '세 번째도 같음');
      const f = (id) => { const x = E.resolveExercise(m1.routine, id); return [x.loadMode, x.plateSides, x.perSide]; };
      t.eq(f('mon-incline-smith'), ['plates', 2, false], '스미스: 원판 양쪽');
      t.eq(f('thu-tbar'), ['plates', 1, false], 'T바: 원판 한쪽');
      t.eq(f('mon-cuff-lateral'), ['oneSide', 0, true], '커프 레터럴: 한쪽 (이전 데이터 perSide:false → 이름으로 채움)');
      t.eq(f('alt-incline-db-press'), ['dumbbell', 0, false], '대체 종목도 채움');
      t.eq(f('mon-neutral-lat'), ['stack', 0, false], '스택 머신');
      t.eq(m1.settings.plates.lb, [45, 25, 10, 5], '원판 40 → 45 (v1만)');
      E.findExercise(m1.routine, 'mon-cuff-lateral').perSide = false;
      t.eq(E.migrate(m1).routine.exercises.find((e) => e.id === 'mon-cuff-lateral').perSide, false, 'v2에서 직접 끈 값은 다시 켜지지 않음');
      const fresh = E.createInitialState();
      t.eq(JSON.stringify(E.migrate(fresh)), JSON.stringify(fresh), '새 v2 데이터는 그대로');
      let err = '';
      const higher = E.SCHEMA_VERSION + 1;
      try { E.migrate({ ...fresh, schemaVersion: higher }); } catch (e) { err = e.message; }
      t.includes(err, `v${higher}`, '더 높은 버전 백업은 거부');
    },
  },
  {
    id: '33', name: '기록 방식·한쪽씩·원판 종류는 이름이 아니라 종목 필드를 따름',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const lat = { ...E.resolveExercise(R, 'mon-neutral-lat'), name: '스미스 바벨 랫풀다운' };
      t.eq([E.plateBreakdown(lat, 100), E.minPlateStep(lat), E.loadGuide(lat)], [null, null, ''], '이름에 스미스·바벨이 있어도 스택 필드면 원판 아님');
      const smith = { ...E.resolveExercise(R, 'mon-incline-smith'), name: '인클라인 프레스' };
      t.includes(E.loadGuide(smith), '원판 양쪽 합계', '이름에 스미스가 없어도 원판 필드면 원판');
      const curl = { ...E.resolveExercise(R, 'fri-seated-curl'), name: '원암 레그 컬', perSide: false };
      t.eq(E.isPerSideReps(curl), false, '이름에 원암이 있어도 perSide:false면 양쪽');
      const curl2 = { ...curl, perSide: true };
      t.eq([E.isPerSideReps(curl2), E.loadGuide(curl2)], [true, '표시 무게 · 횟수는 한쪽 기준 (약한 쪽)'], 'perSide 필드면 한쪽씩');
      t.ok(E.restSecondsFor(curl2, E.DEFAULT_SETTINGS, false) < E.restSecondsFor(curl, E.DEFAULT_SETTINGS, false), '휴식도 필드 기준');
      const inf = (n, c) => { const x = E.inferLoadFields(n, c); return [x.loadMode, x.plateSides, x.perSide]; };
      t.eq(inf('원암 케이블 로우'), ['oneSide', 0, true], '새 종목 추천: 원암');
      t.eq(inf('바벨 컬'), ['plates', 2, false], '새 종목 추천: 바벨');
      t.eq(inf('덤벨 컬'), ['dumbbell', 0, false], '새 종목 추천: 덤벨');
      t.eq(inf('레그 컬'), ['stack', 0, false], '새 종목 추천: 머신');
      t.eq(inf('풀업', 'bodyweight'), ['none', 0, false], '새 종목 추천: 맨몸');
    },
  },
  {
    id: '34', name: '이번 바퀴를 디로드로: 누른 날부터만 적용 · 진단 문구는 세션 이름',
    run(E, t) {
      const mk = (date, day) => ({ id: date + day, date, templateDay: day, status: 'done', entries: [] });
      const st = { ...E.DEFAULT_SETTINGS, weekOffset: 2, cycleOverrides: { 0: { mode: 'deload', block: 1, week: 3, from: '2026-12-17' } } };
      const two = [mk('2026-12-14', 'mon'), mk('2026-12-15', 'tue')];
      t.eq(E.rotationState(two, { ...st, cycleOverrides: {} }, '2026-12-17').phase, 'overload', '설정 전: W3 overload');
      t.eq(E.rotationState(two, st, '2026-12-16').phase, 'overload', '누르기 전날은 그대로');
      const r = E.rotationState(two, st, '2026-12-17');
      t.eq([r.phase, r.examMode, r.week], ['deload', 'deload', 3], '누른 날부터 디로드');
      const tagged = [...two, mk('2026-12-17', 'thu')].map((s) => ({ ...s }));
      E.recomputeSessionBlocks(tagged, st);
      t.eq(tagged.map((s) => s.phase), ['overload', 'overload', 'deload'], '이미 한 세션은 overload 유지');
      const next = E.rotationState([...two, mk('2026-12-17', 'thu'), mk('2026-12-18', 'fri'), mk('2026-12-19', 'sat')], st, '2026-12-21');
      t.eq([next.phase, next.week], ['overload', 4], '다음 바퀴는 원래대로');

      const five = (w, r) => Array.from({ length: 5 }, () => [w, r, 1]);
      const ss = ['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14'].map((d) => S(d, 'overload', [En('thu-machine-lateral', 'lb', five(50, 12))], { day: 'thu' }));
      ss.push(S('2027-01-09', 'overload', [En('sat-lying-lateral', 'lb', [[20, 14, 1], [20, 14, 1], [20, 14, 1], [20, 14, 1]])], { day: 'sat' }));
      ss.push(S('2027-01-16', 'overload', [En('sat-lying-lateral', 'lb', [[20, 15, 1], [20, 14, 1], [20, 14, 1], [20, 14, 1]])], { day: 'sat' }));
      const msg = E.diagnose(E.DEFAULT_ROUTINE, ss, { date: '2027-01-17' }).find((f) => f.type === 'sitA').message;
      t.ok(msg.includes('Aesthetics') && msg.includes('Upper B'), '세션 이름 사용');
      t.ok(!/[월화수목금토일]요일/.test(msg), '요일 이름 없음');
      const custom = E.clone(E.DEFAULT_ROUTINE);
      custom.days.thu.title = 'Push';
      t.includes(E.diagnose(custom, ss, { date: '2027-01-17' }).find((f) => f.type === 'sitA').message, 'Push', '세션 이름을 바꾸면 따라감');
      t.ok(!JSON.stringify(E.DEFAULT_ROUTINE).match(/[월화수목금토일]요일/), '기본 루틴 메모에도 요일 없음');
    },
  },
  {
    id: '35', name: '전완 선택 운동: Lower A 날만 · 기존 v2 데이터에 추가 · 주간 목표 제외',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const fa = ['extra-reverse-curl', 'extra-finger-hammer', 'extra-reverse-wrist-curl'];
      t.eq(E.extrasFor(R, 'tue').map((e) => e.id), ['extra-ab-crunch', 'extra-torso-rotation', ...fa], 'Lower A: 복근 2 + 전완 3 (리버스 컬 → 핑거 해머 → 리버스 리스트컬)');
      for (const d of ['mon', 'thu', 'fri', 'sat']) t.ok(!E.extrasFor(R, d).some((e) => fa.includes(e.id)), `${d}: 전완 없음`);
      t.eq(Object.values(E.weeklyTargets(R)).reduce((a, b) => a + b, 0), 104, '주간 목표 104 그대로');
      const v = (id) => E.resolveExercise(R, id);
      t.eq([v('extra-finger-hammer').loadMode, v('extra-reverse-curl').loadMode], ['dumbbell', 'stack'], '해머는 덤벨 1개, EZ바는 총 무게');
      t.eq(E.restSecondsFor(v('extra-finger-hammer'), E.DEFAULT_SETTINGS, false), 53, '짧은 휴식 (45~60초)');
      t.ok(!E.isPerSideReps(v('extra-reverse-wrist-curl')), '양손 동시');
      const v2 = E.createInitialState();
      v2.schemaVersion = 2;
      v2.routine.exercises = v2.routine.exercises.filter((e) => !fa.includes(e.id));
      const m = E.migrate(v2);
      t.eq(E.extrasFor(m.routine, 'tue').map((e) => e.id).slice(2), fa, 'v2 → v3 마이그레이션으로 추가');
      t.eq(JSON.stringify(E.migrate(m)), JSON.stringify(m), '다시 실행해도 같음');
      const r = E.recommend(v('extra-reverse-curl'), { phase: 'overload', painLogs: [], date: '2027-01-12', sessions: [S('2027-01-05', 'overload', [En('extra-reverse-curl', 'lb', reps3(40, 15, 15, 15))], { day: 'tue' })] });
      t.eq(r.setWeights, [45, 40, 40], '상단 15회 채우면 증량 (40 → 45는 +12.5%라 첫 세트부터)');
    },
  },
  {
    id: '36', name: '무게를 올려가며 한 날: 워밍업 세트 제외, 가장 무거운 작업 세트 기준 · 추정 1RM으로 다음 무게',
    run(E, t) {
      const R = E.DEFAULT_ROUTINE;
      const rec = (id, day, sets, phase = 'adapt', date = '2026-12-24') => {
        const ex = E.resolveExercise(R, id);
        return E.recommend(ex, { phase, painLogs: [], date, sessions: [S('2026-12-17', 'adapt', [En(ex.id, ex.unit, sets)], { day, week: 1 })] });
      };
      const tbar = rec('thu-tbar', 'thu', [[90, 12, 3], [115, 12, 2], [125, 12, 1]]);
      t.eq([tbar.weight, tbar.flags.includes('calibrated')], [125, true], 'T바 90→115→125 → 125 (90 아님)');
      t.includes(tbar.reason, '워밍업', '이유: 가벼운 세트는 워밍업');
      t.ok(tbar.targetReps[0] >= 8 && tbar.targetReps[0] <= 12, `목표 범위 안 (${tbar.targetReps})`);
      const hack = rec('tue-pendulum', 'tue', [[270, 11, 2], [320, 8, 2], [320, 10, 1]], 'adapt', '2026-12-22');
      t.eq(hack.weight, 320, '핵스쿼트 270→320→320 → 320');
      const lat = rec('thu-one-arm-lat', 'thu', [[15, 12, 3], [20, 12, 3], [20, 13, 3]]);
      t.eq(lat.weight, 20, '원암 랫풀 15→20→20 → 20');
      const drop = E.recommend(E.resolveExercise(R, 'alt-cable-lateral'), { phase: 'adapt', painLogs: [], date: '2026-12-24', sessions: [S('2026-12-17', 'adapt', [En('alt-cable-lateral', 'lb', [[12.5, 13, 1], [12.5, 12, 1], [7.5, 18, 2], [7.5, 16, 1], [7.5, 14, 1]])], { day: 'thu' })] });
      t.eq(drop.weight, 12.5, '드롭 세트(뒤쪽 7.5lb)는 제외 → 12.5');
      t.includes(drop.reason, '낮춘 세트', '이유: 뒤쪽 세트 제외');
      const ex = E.resolveExercise(R, 'thu-tbar');
      const sum = E.summarize({ entry: En(ex.id, 'lb', [[90, 12, 3], [115, 12, 2], [125, 12, 1]]), session: { date: '2026-12-17', phase: 'adapt' } }, ex);
      t.eq([sum.weight, sum.reps, sum.ramp.length], [125, [12], 2], '요약: 작업 세트만');
      const same = rec('thu-chest-press', 'thu', [[100, 12, 2], [100, 12, 2], [100, 12, 2]]);
      t.eq([same.weight, same.flags.includes('calibrated')], [105, false], '같은 무게면 기존 이중 진행 (+5lb)');
    },
  },
  {
    id: '37', name: '상단을 RIR 여유 크게 채우면 추정 1RM으로 두 칸까지 증량',
    run(E, t) {
      const ex = E.resolveExercise(E.DEFAULT_ROUTINE, 'thu-chest-press');
      const R = (rirs) => E.recommend(ex, { phase: 'overload', painLogs: [], date: '2027-01-14', sessions: [S('2027-01-07', 'overload', [En(ex.id, 'lb', rirs.map((r) => [100, 12, r]))], { day: 'thu' })] });
      const easy = R([5, 5, 5]);
      t.eq([easy.weight, easy.flags.includes('calibrated')], [110, true], '12회 @RIR5 (목표 1~2) → +10lb');
      t.ok(easy.targetReps[0] >= 8 && easy.targetReps[0] <= 12, `목표 범위 안 (${easy.targetReps})`);
      t.eq(R([2, 2, 2]).weight, 105, 'RIR 2면 평소대로 +5lb');
      t.eq(R([3, 3, 3]).weight, 105, 'RIR 3도 +5lb (여유 2 이상 넘을 때만)');
    },
  },
  {
    id: '38', name: '줄자 기록 전에는 체중 추세로만 판단한다고 표시',
    run(E, t) {
      const today = '2027-01-31';
      const body = { weights: dailyWeights(today, 28, 75, 0.002, E), tape: [], calorieAdjustments: [] };
      const r = E.dietSuggestion(body, today);
      t.eq(r.action, '+150', '느린 증가 → +150');
      t.includes(r.message, '허리 기록 전', '허리 기록 없음 안내');
      t.eq(E.DEFAULT_SETTINGS.measureStartDate, '', '측정 시작일 기본값 없음');
    },
  },
];

export function runAll(E) {
  return cases.map((c) => {
    const errors = [];
    const notes = [];
    const t = {
      eq(a, b, label) {
        if (JSON.stringify(a) !== JSON.stringify(b)) errors.push(`${label}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
      },
      ok(v, label) { if (!v) errors.push(`${label}: false`); },
      includes(s, sub, label) { if (!String(s).includes(sub)) errors.push(`${label}: "${s}"에 "${sub}" 없음`); },
      note(m) { notes.push(m); },
    };
    try { c.run(E, t); } catch (err) { errors.push(`예외: ${err && err.stack ? err.stack : err}`); }
    return { id: c.id, name: c.name, pass: errors.length === 0, errors, notes };
  });
}
