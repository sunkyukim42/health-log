// Pure logic shared by index.html and Node tests. No DOM access here.

export const SCHEMA_VERSION = 3;
export const ROUTINE_VERSION = 'v4';
export const PAIN_WINDOW_DAYS = 7;
export const RED_FLAG_WINDOW_DAYS = 14;
export const BIG_JUMP_RATIO = 0.10;
// Longest workout-free stretch: 8+ days hold, 14+ about 90%, 28+ about 80%.
export const RETURN_HOLD_DAYS = 8;
export const RETURN_REDUCE_DAYS = 14;
export const RETURN_DEEP_DAYS = 28;
export const LB_PER_KG = 2.20462;

/* ---------------- dates (always local time, never toISOString) ---------------- */

const pad2 = (n) => String(n).padStart(2, '0');

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseLocalDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dayDiff(a, b) {
  return Math.round((parseLocalDate(b) - parseLocalDate(a)) / 86400000);
}

export function addDays(s, n) {
  const d = parseLocalDate(s);
  d.setDate(d.getDate() + n);
  return localDate(d);
}

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_LABEL = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
export const TRAINING_DAYS = ['mon', 'tue', 'thu', 'fri', 'sat'];

export function dayKeyOf(s) {
  return DAY_KEYS[parseLocalDate(s).getDay()];
}

export function weekStartOf(s) {
  const dow = parseLocalDate(s).getDay();
  return addDays(s, -((dow + 6) % 7));
}

/* ---------------- block / phase ---------------- */

export const PHASE_LABEL = { pre: '블록 전', adapt: '적응기', overload: '과부하', deload: '디로드' };

export function blockInfo(date, settings) {
  const pre = { pre: true, block: 0, week: 0, phase: 'pre', weekStart: weekStartOf(date), examMode: null };
  const days = dayDiff(settings.blockStartDate, date);
  if (days < 0) return pre;
  const idx = Math.floor(days / 7) + (settings.weekOffset || 0);
  if (idx < 0) return pre;
  const block = Math.floor(idx / 8) + 1;
  const week = (idx % 8) + 1;
  let phase = week <= 2 ? 'adapt' : week <= 7 ? 'overload' : 'deload';
  const weekStart = weekStartOf(date);
  const exam = (settings.examWeeks || []).find((e) => e.weekStart === weekStart);
  const examMode = exam ? exam.mode : null;
  let deloadSkipped = false;
  if (examMode === 'deload') phase = 'deload';
  else if (week === 8 && (settings.skippedDeloads || []).includes(block)) {
    phase = 'overload';
    deloadSkipped = true;
  }
  return { pre: false, block, week, phase, weekStart, examMode, deloadSkipped };
}

/* ---------------- rotation ---------------- */

// Sessions repeat in this order regardless of weekday; a full pass is one block week.
export const ROTATION = TRAINING_DAYS;
// A rest day is planned after these; any unplanned day off counts as that rest.
export const REST_AFTER = ['tue', 'sat'];
export const RESTART_ROTATION_DAYS = 14;
export const RESTART_BLOCK_DAYS = 28;

// `n` counts cycles and never goes back, so overrides stay attached to the cycle they were set on.
// `weekIdx` is the block-week position and resets on long gaps.
// A deload override set mid-cycle (`from`) only applies from that date, so sessions already done stay overload.
export const overrideMode = (settings, n, date) => {
  const ov = settings.cycleOverrides?.[n];
  const mode = (typeof ov === 'string' ? ov : ov?.mode) || null;
  if (mode === 'deload' && date && ov?.from && date < ov.from) return null;
  return mode;
};

export function cyclePhase(weekIdx, settings, n = weekIdx, date) {
  const i = Math.max(0, weekIdx + (settings.weekOffset || 0));
  const block = Math.floor(i / 8) + 1;
  const week = (i % 8) + 1;
  let phase = week <= 2 ? 'adapt' : week <= 7 ? 'overload' : 'deload';
  const examMode = overrideMode(settings, n, date);
  let deloadSkipped = false;
  if (examMode === 'deload') phase = 'deload';
  else if (week === 8 && (settings.skippedDeloads || []).includes(block)) {
    phase = 'overload';
    deloadSkipped = true;
  }
  return { pre: false, block, week, phase, examMode, deloadSkipped };
}

export const cycleSessions = (n, settings) =>
  ROTATION.filter((k) => !(k === 'sat' && overrideMode(settings, n) === 'skipSat'));

function gapReset(st, date, settings) {
  if (!st.last) return null;
  const gap = dayDiff(st.last, date);
  const had = st.done.size > 0;
  if (gap >= RESTART_BLOCK_DAYS) {
    st.weekIdx -= (st.weekIdx + (settings.weekOffset || 0)) % 8;
    if (had) st.n++;
    st.done = new Set();
    return 'block';
  }
  if (gap >= RESTART_ROTATION_DAYS && had) {
    st.n++;
    st.done = new Set();
    return 'rotation';
  }
  return null;
}

// Replays completed block sessions in date order. `tag(session, phaseInfo)` is called for each.
function walkRotation(sessions, settings, untilDate, tag) {
  const st = { n: 0, weekIdx: 0, done: new Set(), last: null, lastDay: null, cycleStart: null };
  const list = sortedSessions(sessions).reverse().filter((s) => s.status === 'done'
    && dayDiff(settings.blockStartDate, s.date) >= 0 && (!untilDate || dayDiff(s.date, untilDate) >= 0));
  for (const s of list) {
    gapReset(st, s.date, settings);
    if (tag) tag(s, cyclePhase(st.weekIdx, settings, st.n, s.date));
    const need = cycleSessions(st.n, settings);
    if (!st.done.size) st.cycleStart = s.date;
    if (need.includes(s.templateDay)) st.done.add(s.templateDay);
    if (need.every((k) => st.done.has(k))) { st.n++; st.weekIdx++; st.done = new Set(); }
    st.last = s.date;
    st.lastDay = s.templateDay;
  }
  return st;
}

// Where the rotation stands on `date`: phase info, the next session, and whether today is a rest slot.
// `idx` is the cycle number used as the cycleOverrides key.
export function rotationState(sessions, settings, date) {
  if (dayDiff(settings.blockStartDate, date) < 0) {
    return { pre: true, block: 0, week: 0, phase: 'pre', examMode: null, next: null, upcoming: [], done: [], restToday: false };
  }
  const st = walkRotation(sessions, settings, date);
  const doneToday = st.last === date;
  const gap = st.last ? dayDiff(st.last, date) : null;
  const restart = doneToday ? null : gapReset(st, date, settings);
  const need = cycleSessions(st.n, settings);
  const upcoming = need.filter((k) => !st.done.has(k));
  return {
    ...cyclePhase(st.weekIdx, settings, st.n, date),
    idx: st.n,
    next: upcoming[0] || null,
    upcoming,
    done: [...st.done],
    cycleStart: st.done.size ? st.cycleStart : null,
    doneToday,
    gap,
    restart,
    lastDay: st.lastDay,
    restToday: !doneToday && gap === 1 && REST_AFTER.includes(st.lastDay),
  };
}


export function canSkipDeload(block, settings) {
  return block >= 3 && (settings.injuryFreeBlocks || 0) >= 2;
}

export function targetRIR(category, phase) {
  if (phase === 'deload') return [3, 4];
  if (phase === 'adapt' || phase === 'pre') return [2, 3];
  return category === 'compound' ? [1, 2] : [0, 2];
}

export function plannedSetCount(ex, phase) {
  return phase === 'deload' ? Math.max(1, Math.round(ex.sets / 2)) : ex.sets;
}

/* ---------------- routine v4 seed ---------------- */

// How a lift is logged, stored on each exercise:
//   loadMode: 'stack' (machine/cable, total) | 'plates' (loaded plates) | 'dumbbell' (one dumbbell) | 'oneSide' (one arm's load) | 'none'
//   perSide: reps counted per side (weaker side) · plateSides: 2 both sleeves, 1 one sleeve (T-bar), 0 no plates
// Name patterns only suggest defaults for new exercises and fill fields on old data.
const PER_SIDE_NAME = /불가리안|원암|한 팔|사이드 라잉|커프/;
const TWO_SIDED_NAME = /스미스|핵스쿼트|펜듈럼|레그프레스|루마니안|데드리프트|바벨/;
const ONE_SIDED_NAME = /T바/;
export const LOAD_MODES = { stack: '머신·케이블 (표시 무게)', plates: '원판 합계', dumbbell: '덤벨 1개', oneSide: '한쪽 무게' };

export function inferLoadFields(name = '', category) {
  if (category === 'bodyweight') return { loadMode: 'none', perSide: false, plateSides: 0 };
  const dumbbell = /덤벨/.test(name);
  const perSide = PER_SIDE_NAME.test(name);
  const plateSides = dumbbell ? 0 : TWO_SIDED_NAME.test(name) ? 2 : ONE_SIDED_NAME.test(name) ? 1 : 0;
  const loadMode = perSide ? (/불가리안/.test(name) || dumbbell ? 'dumbbell' : 'oneSide')
    : dumbbell ? 'dumbbell' : plateSides ? 'plates' : 'stack';
  return { loadMode, perSide, plateSides };
}

// Fills load fields on items saved before they existed. Items that already have loadMode are left alone,
// so a later manual change (e.g. perSide off) is never overwritten.
export function fillLoadFields(item, category) {
  if (!item || item.loadMode !== undefined) return item;
  const inf = inferLoadFields(item.name, category);
  item.loadMode = inf.loadMode;
  item.plateSides = item.plateSides ?? inf.plateSides;
  item.perSide = !!item.perSide || inf.perSide;
  return item;
}

const alt = (id, name, rank, unit = 'lb', increment = 5, extra = {}) => ({ id, name, rank, unit, increment, ...inferLoadFields(name), ...extra });

function ex(id, day, order, name, sets, lo, hi, category, muscle, opts = {}) {
  const lowerCompound = category === 'compound' && ['quads', 'hamstrings'].includes(muscle);
  const unit = opts.unit || 'lb';
  const defaultInc = unit === 'kg' ? (lowerCompound ? 5 : 2.5) : lowerCompound ? 10 : 5;
  const inf = inferLoadFields(name, category);
  return {
    id, day, order, name, sets, repRange: [lo, hi], category, muscle,
    unit, increment: opts.increment ?? defaultInc,
    strictProgression: !!opts.strict, partialsAllowed: !!opts.partials,
    supersetGroup: opts.ss, supersetRequiresCable: !!opts.ssCable,
    cue: opts.cue || '', setupNote: '', warmup: !!opts.warmup, benchmark: !!opts.benchmark,
    cable: !!opts.cable, restKey: opts.restKey,
    loadMode: opts.loadMode ?? inf.loadMode, perSide: opts.perSide ?? inf.perSide, plateSides: opts.plateSides ?? inf.plateSides,
    alternatives: opts.alts || [], bodyweightLevels: opts.levels,
    ...(opts.onlyDays ? { onlyDays: [...opts.onlyDays] } : {}),
  };
}

export const EXTRA_DAY = 'extra';
const FOREARM_DAYS = ['tue'];
const EXTRA_CRUNCH_CUE = '팔로 당기지 말고 갈비뼈를 골반 쪽으로 말기. 내릴 때 2초';
const EXTRA_TORSO_CUE = '가볍게, 고반복. 골반·무릎 고정, 천천히 돌리고 끝에서 1초. 반동 금지. 좌우 각각, 횟수는 약한 쪽';

export const DEFAULT_ROUTINE = {
  version: ROUTINE_VERSION,
  days: {
    mon: { title: 'Upper A', focus: '상부가슴 · 광배 · 측면삼각 · 팔' },
    tue: { title: 'Lower A', focus: '종아리 · 대퇴사두 · 복근 · 전완' },
    wed: { title: '휴식', focus: '걷기', cardio: 'Zone 2 25~30분 (필수)' },
    thu: { title: 'Upper B', focus: '등 두께 · 가슴 · 측면/후면삼각' },
    fri: { title: 'Lower B', focus: '종아리 · 햄스트링/둔근 · 대퇴직근 · 복근' },
    sat: { title: 'Aesthetics', focus: '어깨 너비 · 팔 · 전완' },
    sun: { title: '휴식', focus: '걷기', cardio: 'Zone 2 20~30분 (선택)' },
    extra: { title: '추가 (선택)', focus: '세션 끝나고 시간 여유 있을 때' },
  },
  exercises: [
    ex('mon-incline-smith', 'mon', 1, '인클라인 스미스 프레스 (20~30°)', 3, 6, 10, 'compound', 'chest', {
      unit: 'kg', warmup: true, benchmark: true,
      cue: '손목·팔꿈치가 정렬되고 어깨 앞이 편한 벤치 위치를 찾아 기록',
      alts: [alt('alt-incline-db-press', '인클라인 덤벨 프레스', 1)],
    }),
    ex('mon-neutral-lat', 'mon', 2, '중립그립 랫풀다운', 3, 6, 10, 'compound', 'back', {
      warmup: true, benchmark: true, cable: true,
      cue: '무겁게. 첫날 6~10회에 RIR 2 정도 되는 무게로 시작. 스트랩 사용',
    }),
    ex('mon-low-high-fly', 'mon', 3, '로우투하이 케이블 플라이', 2, 10, 15, 'isolation', 'chest', { cable: true }),
    ex('mon-seated-row', 'mon', 4, '시티드 케이블 로우 (좁은 중립그립)', 3, 10, 12, 'compound', 'back', {
      cable: true, cue: '팔꿈치 몸통에 붙여. 스트랩 사용',
    }),
    ex('mon-cuff-lateral', 'mon', 5, '커프 케이블 레터럴 (몸 뒤에서 시작)', 4, 10, 15, 'isolation', 'sideDelt', {
      strict: true, partials: true, cable: true, restKey: 'lateral',
      cue: '반동으로 어깨를 으쓱하며 시작하지 않기',
    }),
    ex('mon-oh-tri', 'mon', 6, '오버헤드 케이블 트라이셉스 익스텐션', 3, 10, 15, 'isolation', 'triceps', {
      ss: 'mon-ss', cable: true, cue: '머리 뒤에서 충분히 늘림',
    }),
    ex('mon-bayesian', 'mon', 7, '베이지안 케이블 컬', 3, 10, 15, 'isolation', 'biceps', { ss: 'mon-ss', cable: true }),

    ex('tue-standing-calf', 'tue', 1, '스탠딩 카프 레이즈 (무릎 편 상태)', 4, 8, 12, 'isolation', 'calves', {
      partials: true, cue: '바닥에서 1.5~2초 정지',
    }),
    ex('tue-seated-curl', 'tue', 2, '시티드 레그컬', 3, 10, 15, 'isolation', 'hamstrings', { cue: '하강 2~3초' }),
    ex('tue-pendulum', 'tue', 3, '펜듈럼 스쿼트 또는 핵스쿼트', 3, 6, 10, 'compound', 'quads', {
      warmup: true,
      alts: [alt('alt-hack-pendulum', '핵스쿼트 ↔ 펜듈럼 (다른 쪽 기구)', 1, 'lb', 10), alt('alt-smith-squat', '스미스 스쿼트 (발 약간 앞으로)', 2, 'lb', 10)],
    }),
    ex('tue-leg-press', 'tue', 4, '레그프레스 (발 낮게, 좁은~중간 보폭)', 3, 10, 15, 'compound', 'quads', {
      cue: '골반이 말리지 않는 깊이까지',
    }),
    ex('tue-cable-crunch', 'tue', 5, '케이블 크런치', 4, 10, 15, 'isolation', 'abs', {
      ss: 'tue-ss', cable: true, cue: '고관절 말고 척추만 말기',
    }),
    ex('tue-wrist-curl', 'tue', 6, '케이블 리스트 컬 (같은 케이블에서)', 3, 12, 20, 'isolation', 'forearms', {
      ss: 'tue-ss', cable: true, cue: '케이블 크런치와 교대. 덤벨로 할 거면 일반 세트로',
    }),

    ex('thu-tbar', 'thu', 1, '체스트서포티드 T바 로우', 3, 8, 12, 'compound', 'back', {
      warmup: true, benchmark: true, cue: '팔꿈치 45~60°, 상부등 두께. 스트랩 사용',
      alts: [alt('alt-incline-db-row', '인클라인 벤치에 엎드린 덤벨 로우', 1), alt('alt-cs-row-machine', '체스트서포티드 로우 머신', 2)],
    }),
    ex('thu-chest-press', 'thu', 2, '컨버징 체스트프레스 머신', 3, 8, 12, 'compound', 'chest', {
      warmup: true,
      alts: [alt('alt-flat-db-press', '플랫~15° 덤벨 프레스', 1), alt('alt-smith-flat', '스미스 플랫 프레스', 2, 'kg', 2.5)],
    }),
    ex('thu-one-arm-lat', 'thu', 3, '원암 케이블 랫풀다운', 3, 10, 15, 'isolation', 'back', {
      cable: true, cue: '위에서 충분히 늘린 뒤 골반 옆으로 당김. 스트랩 사용',
    }),
    ex('thu-pec-deck', 'thu', 4, '펙덱', 3, 10, 15, 'isolation', 'chest', {
      cue: '편한 가동범위까지만',
      alts: [alt('alt-cable-fly-chest', '케이블 플라이 (가슴 높이)', 1, 'lb', 5, { cable: true }), alt('alt-db-fly', '덤벨 플라이', 2)],
    }),
    ex('thu-pullover', 'thu', 5, '스트레이트암 케이블 풀오버', 2, 12, 15, 'isolation', 'back', { cable: true }),
    ex('thu-machine-lateral', 'thu', 6, '머신 레터럴', 5, 10, 15, 'isolation', 'sideDelt', {
      strict: true, ss: 'thu-ss', ssCable: true, restKey: 'lateral', cue: '일반 세트',
      alts: [alt('alt-cable-lateral', '케이블 레터럴 (한 팔씩, 몸 뒤에서 시작)', 1, 'lb', 5, { cable: true }), alt('alt-seated-db-lateral', '시티드 덤벨 레터럴', 2)],
    }),
    ex('thu-reverse-pec', 'thu', 7, '리버스 펙덱', 3, 12, 20, 'isolation', 'rearDelt', {
      ss: 'thu-ss', ssCable: true, cue: '일반 세트. 6·7이 둘 다 케이블이면 슈퍼세트 가능',
      alts: [alt('alt-cable-rear-fly', '케이블 리어델트 플라이 (교차해서 잡기)', 1, 'lb', 5, { cable: true }), alt('alt-facepull-thu', '페이스풀', 2, 'lb', 5, { cable: true })],
    }),

    ex('fri-lp-calf', 'fri', 1, '레그프레스 카프 레이즈 (무릎 편 상태)', 4, 10, 15, 'isolation', 'calves', {
      partials: true, increment: 10, cue: '바닥에서 1.5~2초 정지',
      alts: [alt('alt-smith-calf', '스미스 스탠딩 카프', 1, 'lb', 10), alt('alt-standing-calf-machine', '스탠딩 카프 머신', 2)],
    }),
    ex('fri-rdl', 'fri', 2, '루마니안 데드리프트', 3, 6, 10, 'compound', 'hamstrings', {
      warmup: true, cue: '허리 중립, 스트랩 사용',
    }),
    ex('fri-seated-curl', 'fri', 3, '시티드 레그컬', 3, 8, 12, 'isolation', 'hamstrings', { cue: 'Lower A보다 무겁게' }),
    ex('fri-bulgarian', 'fri', 4, '불가리안 스플릿 스쿼트', 2, 8, 12, 'compound', 'quads', { perSide: true, increment: 5 }),
    ex('fri-leg-ext', 'fri', 5, '레그 익스텐션', 3, 12, 15, 'isolation', 'quads', {
      cue: '무릎과 기구 회전축이 맞고 골반이 뜨지 않는 범위에서 등받이를 뒤로',
    }),
    ex('fri-hlr', 'fri', 6, '행잉 레그레이즈 (스트랩)', 4, 10, 20, 'bodyweight', 'abs', {
      cue: '꼬리뼈를 말아 올림. 캡틴스 체어 가능',
      levels: ['기본 (무릎 굽힘)', '템포 (내릴 때 3초 + 위에서 1초 정지)', '무릎 편 채로'],
    }),

    ex('sat-lying-lateral', 'sat', 1, '인클라인 사이드 라잉 덤벨 레터럴', 4, 12, 18, 'isolation', 'sideDelt', {
      strict: true, benchmark: true, restKey: 'lateral', cue: '첫 종목',
    }),
    ex('sat-shoulder-press', 'sat', 2, '머신 숄더프레스 (전방 30°)', 2, 6, 10, 'compound', 'frontDelt', {
      warmup: true,
      alts: [alt('alt-seated-db-press', '시티드 덤벨 숄더프레스', 1), alt('alt-smith-ohp', '스미스 숄더프레스', 2, 'kg', 2.5)],
    }),
    ex('sat-facepull', 'sat', 3, '페이스풀 (외회전)', 2, 15, 20, 'isolation', 'rearDelt', { cable: true }),
    ex('sat-ez-tri', 'sat', 4, 'EZ바 라잉 트라이셉스 익스텐션 (머리 뒤로)', 3, 8, 12, 'isolation', 'triceps', { cue: '일반 세트' }),
    ex('sat-preacher', 'sat', 5, '프리처 컬 (머신 또는 EZ바)', 3, 8, 12, 'isolation', 'biceps', {
      cue: '일반 세트',
      alts: [alt('alt-ez-preacher', 'EZ바 프리처', 1), alt('alt-cable-preacher', '케이블 프리처 (벤치를 케이블 앞에)', 2, 'lb', 5, { cable: true })],
    }),
    ex('sat-pushdown', 'sat', 6, '싱글암 케이블 푸시다운', 3, 12, 15, 'isolation', 'triceps', { ss: 'sat-ss', cable: true }),
    ex('sat-reverse-curl', 'sat', 7, '케이블 리버스 컬 (EZ 손잡이, 같은 케이블에서)', 3, 10, 15, 'isolation', 'biceps', { ss: 'sat-ss', cable: true }),
    ex('sat-wrist-ext', 'sat', 8, '지지 리스트 익스텐션', 2, 15, 25, 'isolation', 'forearms', {
      cue: '손목 펴는 쪽. 가벼운 무게로 천천히, RIR 1~2, 실패·반동 금지',
    }),

    ...EXTRA_EXERCISES(),
  ],
};

// Optional finishers: added from the session screen when there's time. Not part of weekly targets.
function EXTRA_EXERCISES() {
  return [
    ex('extra-ab-crunch', 'extra', 1, '앱도미널 크런치 머신', 2, 10, 15, 'isolation', 'abs', {
      cue: EXTRA_CRUNCH_CUE,
    }),
    ex('extra-torso-rotation', 'extra', 2, '토르소 로테이션 머신', 2, 12, 15, 'isolation', 'abs', {
      perSide: true, loadMode: 'stack', cue: EXTRA_TORSO_CUE,
    }),
    ...FOREARM_EXTRAS(),
  ];
}

// Forearm finisher (Lower A only: the next day is rest, and Lower B is followed by Aesthetics' forearm/grip work).
function FOREARM_EXTRAS() {
  return [
    ex('extra-reverse-curl', 'extra', 3, '리버스 컬 (EZ바, 손등 위)', 3, 10, 15, 'isolation', 'forearms', {
      loadMode: 'stack', restKey: 'superset', onlyDays: FOREARM_DAYS,
      cue: '바 포함 총 무게로 기록. 12회 가능한 무게. 끝나면 쉬지 말고 바로 핑거 해머컬',
    }),
    ex('extra-finger-hammer', 'extra', 4, '핑거 해머컬 (덤벨)', 3, 15, 20, 'isolation', 'forearms', {
      restKey: 'superset', onlyDays: FOREARM_DAYS,
      cue: '손가락 마디까지 꽉 쥐고. 타는 느낌이 와도 몇 개 더. 다음 리버스 컬까지 40초',
    }),
    ex('extra-reverse-wrist-curl', 'extra', 5, '리버스 리스트컬 (엄지 빼고)', 2, 15, 20, 'isolation', 'forearms', {
      loadMode: 'stack', restKey: 'superset', onlyDays: FOREARM_DAYS,
      cue: '엄지 빼고 잡기. 무게 욕심 내지 말고 끝까지 젖히기. 팔꿈치가 찌릿하면 그날은 중단',
    }),
  ];
}

// Optional finishers offered after a session of this template day.
export function extrasFor(routine, day) {
  return dayExercises(routine, EXTRA_DAY).filter((x) => !x.onlyDays?.length || x.onlyDays.includes(day));
}

export const MUSCLE_LABEL = {
  sideDelt: '측면 삼각', rearDelt: '후면 삼각', frontDelt: '전면 삼각', back: '등', chest: '가슴',
  triceps: '삼두', biceps: '이두·상완근', quads: '대퇴사두', hamstrings: '햄스트링', calves: '종아리', abs: '복근', forearms: '전완',
};
export const MUSCLE_ORDER = Object.keys(MUSCLE_LABEL);
export const FILE_WEEKLY_TARGETS = {
  sideDelt: 13, rearDelt: 5, frontDelt: 2, back: 14, chest: 11, triceps: 9, biceps: 9, quads: 11, hamstrings: 9, calves: 8, abs: 8, forearms: 5,
};

export const CARDIO_KIND = { walkIncline: '인클라인 걷기', bike: '사이클', other: '기타' };
export const PAIN_AREAS = { shoulder: '어깨', elbow: '팔꿈치', wrist: '손목', knee: '무릎', lowBack: '허리', hip: '고관절', other: '기타' };
const MUSCLE_AREAS = {
  sideDelt: ['shoulder'], rearDelt: ['shoulder'], frontDelt: ['shoulder'], chest: ['shoulder'],
  back: ['shoulder', 'elbow'], triceps: ['elbow', 'shoulder'], biceps: ['elbow'], forearms: ['wrist', 'elbow'],
  quads: ['knee', 'hip'], hamstrings: ['hip', 'lowBack', 'knee'], calves: ['other'], abs: ['lowBack', 'hip'],
};

export const DEFAULT_SETTINGS = {
  blockStartDate: '2026-12-14',
  weekOffset: 0,
  injuryFreeBlocks: 0,
  examWeeks: [],
  cycleOverrides: {},
  skippedDeloads: [],
  blockOverrides: {},
  measureStartDate: '',
  rest: {
    compound: [120, 180], isolation: [60, 90], lateral: [90, 120], superset: [45, 60],
    uniCompound: [90, 120], uniIsolation: [45, 60], uniLateral: [60, 90],
  },
  sound: true,
  keepAwake: true,
  lastBackupAt: null,
  onboardingDone: false,
  profile: { heightCm: 179, birthYear: 2003 },
  plates: { lb: [45, 25, 10, 5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] },
};

/* ---------------- state ---------------- */

export const clone = (o) => JSON.parse(JSON.stringify(o));

export function createInitialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    routine: clone(DEFAULT_ROUTINE),
    sessions: [],
    painLogs: [],
    cardio: [],
    body: { weights: [], tape: [], inbody: [], photos: [], protein: {}, calorieAdjustments: [] },
    settings: clone(DEFAULT_SETTINGS),
  };
}

const OLD_TORSO_CUE = '골반·무릎 고정, 천천히 돌리고 끝에서 1초. 반동 금지. 좌우 각각, 횟수는 약한 쪽';

// Each step runs once, from version n to n+1.
const MIGRATIONS = {
  // v1 → v2: load fields on exercises, finisher order, plate default, weekday wording in cues.
  1: (s) => {
    const r = s.routine;
    if (r?.exercises) {
      for (const e of r.exercises) {
        fillLoadFields(e, e.category);
        for (const a of e.alternatives || []) fillLoadFields(a, e.category);
      }
      if (!r.days) r.days = clone(DEFAULT_ROUTINE.days);
      if (!r.days[EXTRA_DAY]) r.days[EXTRA_DAY] = clone(DEFAULT_ROUTINE.days[EXTRA_DAY]);
      for (const e of EXTRA_EXERCISES()) if (!findExercise(r, e.id)) r.exercises.push(e);
      const crunch = findExercise(r, 'extra-ab-crunch');
      const torso = findExercise(r, 'extra-torso-rotation');
      if (crunch && torso && crunch.order > torso.order) [crunch.order, torso.order] = [torso.order, crunch.order];
      if (torso && torso.cue === OLD_TORSO_CUE) torso.cue = EXTRA_TORSO_CUE;
      const curl = findExercise(r, 'fri-seated-curl');
      if (curl && curl.cue === '화요일보다 무겁게') curl.cue = 'Lower A보다 무겁게';
    }
    if (s.settings?.plates?.lb?.join() === '40,25,10,5') s.settings.plates.lb = [45, 25, 10, 5];
    s.schemaVersion = 2;
    return s;
  },
  // v2 → v3: forearm finishers for Lower A.
  2: (s) => {
    const r = s.routine;
    if (r?.exercises) for (const e of FOREARM_EXTRAS()) if (!findExercise(r, e.id)) r.exercises.push(e);
    s.schemaVersion = 3;
    return s;
  },
};

export function migrate(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('잘못된 데이터 형식');
  let s = clone(raw);
  const v = s.schemaVersion || 1;
  if (v > SCHEMA_VERSION) throw new Error(`이 앱보다 새로운 데이터 버전입니다 (v${v})`);
  s.schemaVersion = v;
  while (s.schemaVersion < SCHEMA_VERSION) {
    const m = MIGRATIONS[s.schemaVersion];
    if (!m) throw new Error(`마이그레이션 없음: v${s.schemaVersion}`);
    s = m(s);
  }
  const base = createInitialState();
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  s.settings = {
    ...base.settings, ...s.settings,
    rest: { ...base.settings.rest, ...(s.settings.rest || {}) },
    plates: { ...base.settings.plates, ...(s.settings.plates || {}) },
  };
  s.body = { ...base.body, ...s.body };
  // Below this line everything must be idempotent: migrate(migrate(x)) equals migrate(x).
  normalizeIncrements(s.routine, s.settings);
  return s;
}

/* ---------------- exercise lookup ---------------- */

export function findExercise(routine, id) {
  return routine.exercises.find((e) => e.id === id) || null;
}

// The stored routine object for a base exercise or an alternative (for editing).
export function findRoutineItem(routine, id) {
  return findExercise(routine, id)
    || routine.exercises.flatMap((p) => p.alternatives || []).find((a) => a.id === id) || null;
}

// Returns an exercise-shaped view for a base exercise id or an alternative id.
export function resolveExercise(routine, id) {
  const base = findExercise(routine, id);
  if (base) return { ...base, originalId: null };
  for (const parent of routine.exercises) {
    const a = (parent.alternatives || []).find((x) => x.id === id);
    if (a) {
      return {
        ...parent,
        id: a.id, name: a.name, unit: a.unit, increment: a.increment, cable: !!a.cable, baseWeight: a.baseWeight || 0,
        loadMode: a.loadMode ?? 'stack', perSide: !!a.perSide, plateSides: a.plateSides || 0,
        strictProgression: a.strict ?? parent.strictProgression,
        partialsAllowed: false, benchmark: false, alternatives: [], setupNote: a.setupNote || '',
        originalId: parent.id,
      };
    }
  }
  return null;
}

export function dayExercises(routine, day) {
  return routine.exercises.filter((e) => e.day === day).sort((a, b) => a.order - b.order);
}

export function sessionPlan(routine, day, settings, block) {
  const overrides = (settings.blockOverrides || {})[block] || {};
  return dayExercises(routine, day).map((e) => {
    const altId = overrides[e.id];
    if (altId) {
      const v = resolveExercise(routine, altId);
      if (v) return { ...v, promoted: true };
    }
    return { ...e, originalId: null };
  });
}

// One-side-at-a-time exercises: the first side already rests while the other works,
// so the timer after both sides is shorter.
export function restKeyFor(ex, supersetActive) {
  if (supersetActive || ex.restKey === 'superset') return 'superset';
  const kind = ex.restKey === 'lateral' ? 'lateral' : ex.category === 'compound' ? 'compound' : 'isolation';
  if (!isPerSideReps(ex)) return kind;
  return { lateral: 'uniLateral', compound: 'uniCompound', isolation: 'uniIsolation' }[kind];
}

export function restSecondsFor(ex, settings, supersetActive) {
  const key = restKeyFor(ex, supersetActive);
  const range = settings.rest[key] || DEFAULT_SETTINGS.rest[key];
  return Math.round((range[0] + range[1]) / 2);
}

/* ---------------- history helpers ---------------- */

export const doneSets = (entry) => (entry.sets || []).filter((s) => s.done && s.reps > 0);

export function sortedSessions(sessions) {
  return [...sessions].sort((a, b) => (a.date === b.date ? (b.startedAt || 0) - (a.startedAt || 0) : a.date < b.date ? 1 : -1));
}

export function isCountable(session) {
  return session.status === 'done' && session.phase !== 'pre';
}

// Newest first. Only completed, non-pre sessions with at least one done set.
// Entries logged in the other unit are converted to `unit`, rounded to `inc`.
export function getHistory(exId, unit, sessions, inc) {
  const out = [];
  for (const s of sortedSessions(sessions)) {
    if (!isCountable(s)) continue;
    for (const e of s.entries || []) {
      if (e.exerciseId !== exId) continue;
      if (!doneSets(e).length) continue;
      out.push({ session: s, entry: unit && e.unit !== unit ? convertEntry(e, unit, inc) : e });
    }
  }
  return out;
}

export const otherUnit = (u) => (u === 'kg' ? 'lb' : 'kg');
export const convertIncrement = (inc, to) => (to === 'kg' ? inc / 2 : inc * 2);

export function convertEntry(e, to, inc) {
  const step = inc || (to === 'kg' ? 0.5 : 1);
  const conv = (w) => (w == null ? w : roundTo(convertUnit(w, e.unit, to), step));
  return {
    ...e, unit: to, convertedFrom: e.unit, original: e,
    base: e.base ? Math.round(convertUnit(e.base, e.unit, to) * 10) / 10 : e.base,
    sets: e.sets.map((s) => ({ ...s, weight: conv(s.weight) })),
    rec: e.rec ? { ...e.rec, weight: conv(e.rec.weight) } : e.rec,
  };
}

// Splits logged sets by weight: lighter sets before the first top-weight set are ramp-up (warm-up),
// lighter sets after it are back-off/drop sets. Only sets at the top weight drive progression.
// A staged increase (two planned weights) is not split; it has its own rules.
export function workingSets(entry) {
  const sets = doneSets(entry);
  const weighted = sets.filter((s) => s.weight != null);
  if (!weighted.length || stepLoadState(entry)) return { work: sets, ramp: [], backoff: [], top: weighted[0]?.weight ?? null };
  const top = Math.max(...weighted.map((s) => s.weight));
  const first = sets.findIndex((s) => s.weight === top);
  return {
    top,
    work: sets.filter((s) => s.weight === top),
    ramp: sets.slice(0, first).filter((s) => s.weight != null),
    backoff: sets.slice(first).filter((s) => s.weight != null && s.weight !== top),
  };
}

export function summarize(h, ex) {
  const staged = !!stepLoadState(h.entry);
  const ws = workingSets(h.entry);
  const sets = staged ? doneSets(h.entry) : ws.work;
  const weights = sets.map((s) => s.weight).filter((w) => w != null);
  return {
    weight: weights.length ? weights[0] : null,
    reps: sets.map((s) => s.reps),
    rirs: sets.map((s) => (s.rir == null ? null : s.rir)),
    total: sets.reduce((t, s) => t + s.reps, 0),
    planned: h.entry.rec?.sets ?? ex.sets,
    level: h.entry.level ?? 0,
    date: h.session.date,
    phase: h.session.phase,
    ramp: staged ? [] : ws.ramp,
    backoff: staged ? [] : ws.backoff,
    workSets: sets,
  };
}

export function roundTo(w, inc) {
  if (!inc) return w;
  return Math.round(Math.round(w / inc) * inc * 1000) / 1000;
}
// Steps down from a weight that was actually used, so stacks that start at an offset (15, 25, 35…) stay on the stack.
export function stepDown(from, target, inc) {
  if (!inc || target >= from) return Math.min(from, target);
  const k = Math.ceil((from - target) / inc - 1e-9);
  return Math.max(0, Math.round((from - k * inc) * 1000) / 1000);
}
export const stepBy = (from, inc, n = 1) => Math.max(0, Math.round((from + inc * n) * 1000) / 1000);
export function roundDown(w, inc) {
  if (!inc) return w;
  return Math.round(Math.floor(w / inc + 1e-9) * inc * 1000) / 1000;
}
export const fmtW = (w) => (w == null ? '–' : String(Math.round(w * 100) / 100));

export function convertUnit(w, from, to) {
  if (from === to) return w;
  return from === 'lb' ? w / LB_PER_KG : w * LB_PER_KG;
}

/* ---------------- pain ---------------- */

export function painStatus(ex, painLogs, date) {
  const areas = MUSCLE_AREAS[ex.muscle] || [];
  const ids = [ex.id, ex.originalId].filter(Boolean);
  let exactSeverity = 0;
  let areaSeverity = 0;
  let redFlag = false;
  const notes = [];
  for (const p of painLogs || []) {
    const age = dayDiff(p.date, date);
    if (age < 0) continue;
    const exact = p.exerciseId && ids.includes(p.exerciseId);
    const areaHit = !p.exerciseId && areas.includes(p.area);
    const flagged = p.swelling || p.kneeLock || p.gripLoss;
    if (flagged && age < RED_FLAG_WINDOW_DAYS && (exact || areas.includes(p.area))) {
      redFlag = true;
      notes.push(`${p.date} ${PAIN_AREAS[p.area] || p.area}`);
    }
    if (age >= PAIN_WINDOW_DAYS) continue;
    if (exact) exactSeverity = Math.max(exactSeverity, p.severity);
    else if (areaHit) areaSeverity = Math.max(areaSeverity, p.severity);
  }
  return { exactSeverity, areaSeverity, redFlag, notes };
}

/* ---------------- recommendation engine ---------------- */

// A staged increase in progress: the last entry was recommended split across two weights and logged that way.
function stepLoadState(entry) {
  if (!entry?.rec?.flags?.includes('stepLoad')) return null;
  const sets = doneSets(entry).filter((s) => s.weight != null);
  if (!sets.length) return null;
  const heavy = Math.max(...sets.map((s) => s.weight));
  const light = Math.min(...sets.map((s) => s.weight));
  if (heavy === light) return null;
  return { heavy, light, heavySets: sets.filter((s) => s.weight === heavy), lightSets: sets.filter((s) => s.weight !== heavy) };
}

function stepLoadRec(heavy, light, n, planned, lo, top, heavyReps, lightReps) {
  const setWeights = Array.from({ length: planned }, (_, i) => (i < n ? heavy : light));
  const lightFill = lightReps.length ? lightReps[lightReps.length - 1] : top;
  const tail = lightReps.slice(Math.max(0, lightReps.length - (planned - n)));
  const targetReps = setWeights.map((w, i) => (i < n
    ? Math.max(lo, heavyReps[i] ?? lo)
    : Math.min(top, tail[i - n] ?? lightFill)));
  return { weight: heavy, setWeights, targetReps, minReps: lo };
}

export function recWeightLabel(r, u) {
  if (r.weight == null) return '–';
  const sw = r.setWeights;
  if (!sw || new Set(sw).size < 2) return `${fmtW(r.weight)}${u}`;
  const heavyN = sw.filter((w) => w === sw[0]).length;
  return `${fmtW(sw[0])}${u}×${heavyN}세트 + ${fmtW(sw[sw.length - 1])}${u}×${sw.length - heavyN}세트`;
}

function weakestPlusOne(reps, planned, cap, fill) {
  const t = Array.from({ length: planned }, (_, i) => (reps[i] != null ? reps[i] : fill));
  let idx = 0;
  for (let i = 1; i < t.length; i++) if (t[i] < t[idx]) idx = i;
  t[idx] = Math.min(cap, t[idx] + 1);
  return { target: t, idx };
}

// Reps to failure predicted at a load from an RIR-adjusted Epley estimate: e1RM = w·(1 + (reps + RIR)/30).
// Reps above 20 are capped in the estimate, where Epley drifts most.
export function estimateE1rm(sets, base = 0) {
  let best = 0;
  for (const s of sets) {
    if (s.weight == null) continue;
    const v = e1rm(s.weight + base, Math.min(s.reps, 20), s.rir ?? 2);
    if (v > best) best = v;
  }
  return best || null;
}
export const repsAt = (est, load) => (load > 0 ? 30 * (est / load - 1) : Infinity);

// Picks the stack/plate step whose predicted reps at the target RIR land closest to the middle of the range.
// Used when the last session can't be read with double progression (ramped or dropped weights, or far easier than planned).
function calibrateLoad(ex, sets, top, planned, rirAim, maxUp) {
  const [lo, hi] = ex.repRange;
  const inc = ex.increment;
  const base = ex.baseWeight || 0;
  const est = estimateE1rm(sets, base);
  if (!est || !inc) return null;
  const goal = Math.round((lo + hi) / 2);
  let best = null;
  for (let k = -8; k <= maxUp; k++) {
    const w = stepBy(top, inc, k);
    if (k < 0 && w <= 0) continue;
    const r = repsAt(est, w + base) - rirAim;
    const miss = r < lo ? lo - r : r > hi ? r - hi : 0;
    const score = miss * 100 + Math.abs(r - goal);
    if (!best || score < best.score) best = { w, r, score };
  }
  const first = Math.max(lo, Math.min(hi, Math.round(best.r)));
  return {
    weight: best.w, est,
    targetReps: Array.from({ length: planned }, (_, i) => (i === 0 ? first : Math.max(lo, first - 1))),
  };
}

// Longest stretch without any workout since this exercise (or its substitute) was last done.
// Covers the whole first rotation after a break, not just the first session back.
function breakSinceTrained(ex, sessions, date) {
  const ids = [ex.id, ex.originalId].filter(Boolean);
  const hit = (e) => doneSets(e).length && (ids.includes(e.exerciseId) || ids.includes(e.substitutedFor));
  const past = sortedSessions(sessions).filter((x) => isCountable(x) && dayDiff(x.date, date) >= 0);
  const lastHit = past.find((x) => (x.entries || []).some(hit));
  if (!lastHit) return 0;
  const dates = [...new Set(past.filter((x) => dayDiff(lastHit.date, x.date) >= 0).map((x) => x.date))].sort();
  dates.push(date);
  let max = 0;
  for (let i = 1; i < dates.length; i++) max = Math.max(max, dayDiff(dates[i - 1], dates[i]));
  return max;
}

export function recommend(ex, ctx) {
  const { phase, sessions = [], painLogs = [], date } = ctx;
  const [lo, hi] = ex.repRange;
  const inc = ex.increment;
  const u = ex.unit;
  const rir = targetRIR(ex.category, phase);
  const planned = plannedSetCount(ex, phase);
  const rec = {
    weight: null, targetReps: Array(planned).fill(lo), minReps: lo, rir, sets: planned,
    reason: '', mode: 'normal', flags: [], hint: '',
    partialsEnabled: ex.partialsAllowed && phase === 'overload', level: 0,
  };
  const out = (patch) => ({ ...rec, ...patch, flags: [...rec.flags, ...(patch.flags || [])] });

  const hist = getHistory(ex.id, u, sessions, inc);
  const work = hist.filter((h) => h.session.phase !== 'deload');
  const pain = painStatus(ex, painLogs, date);
  const last = work[0] ? summarize(work[0], ex) : null;
  // Mid staged increase: pain, gap, and deload rules work from the lighter weight.
  const step = last && ex.category !== 'bodyweight' ? stepLoadState(work[0].entry) : null;
  if (step) last.weight = step.light;

  if (ex.category === 'bodyweight') rec.mode = 'bodyweight';
  const from = work[0]?.entry.convertedFrom;
  if (from && ex.category !== 'bodyweight') {
    const o = doneSets(work[0].entry.original)[0]?.weight;
    rec.flags.push('unitConverted');
    rec.hint = `지난 기록 ${fmtW(o)}${from} → ${fmtW(last.weight)}${u}로 환산해 계산`;
  }

  if (pain.redFlag) {
    return out({
      weight: last ? last.weight : null,
      targetReps: last ? Array.from({ length: planned }, (_, i) => last.reps[i] ?? lo) : rec.targetReps,
      level: last ? last.level : 0,
      flags: ['redFlag', 'noIncrease'],
      reason: `붓기·잠김·악력 저하 기록 (${pain.notes.join(', ')}) → 증량 중지, 진료 먼저`,
    });
  }

  if (!last) {
    if (ex.category === 'bodyweight') {
      return out({ mode: 'bodyweight', reason: `시작: ${ex.bodyweightLevels?.[0] || '기본'}으로 ${lo}~${hi}회, RIR 2 정도` });
    }
    return out({
      mode: 'startFinder',
      reason: `시작 무게 찾기: ${lo}~${hi}회에 RIR 2가 되는 무게`,
    });
  }

  if (phase === 'deload') {
    if (ex.category === 'bodyweight') {
      return out({ level: last.level, reason: '디로드: 세트 절반, RIR 3~4' });
    }
    const base = ex.baseWeight || 0;
    return out({
      mode: 'deload', weight: stepDown(last.weight, (last.weight + base) * 0.875 - base, inc),
      reason: `디로드: 작업 중량 ${fmtW(last.weight + base)}${u}${base ? ' (기본 무게 포함)' : ''}의 약 87%, 세트 절반, RIR 3~4`,
    });
  }

  if (pain.exactSeverity >= 2 && ex.category !== 'bodyweight') {
    return out({
      weight: stepBy(last.weight, inc, -1),
      targetReps: Array(planned).fill(Math.max(lo, hi - 2)),
      flags: ['pain', 'painReduce'],
      reason: `최근 ${PAIN_WINDOW_DAYS}일 통증 기록 (강도 ${pain.exactSeverity}) → 한 단계 감량 (-${inc}${u})`,
    });
  }
  if (pain.exactSeverity >= 1 || pain.areaSeverity >= 1) {
    return out({
      weight: last.weight, level: last.level,
      targetReps: Array.from({ length: planned }, (_, i) => Math.min(hi, last.reps[i] ?? lo)),
      flags: ['pain', 'noIncrease'],
      reason: `최근 ${PAIN_WINDOW_DAYS}일 통증 기록 → 무게 유지, 통증 없을 때만 진행`,
    });
  }

  const gap = breakSinceTrained(ex, sessions, date);
  if (gap >= RETURN_HOLD_DAYS) {
    const holdReps = Array.from({ length: planned }, (_, i) => Math.min(hi, last.reps[i] ?? lo));
    if (ex.category === 'bodyweight' || gap < RETURN_REDUCE_DAYS) {
      return out({
        weight: last.weight, level: last.level, targetReps: holdReps, flags: ['returnHold'],
        reason: `${gap}일 공백 후 첫 바퀴: 마지막 무게 그대로, 이번엔 증량 없음`,
      });
    }
    const base = ex.baseWeight || 0;
    const ratio = gap >= RETURN_DEEP_DAYS ? 0.8 : 0.9;
    return out({
      weight: stepDown(last.weight, (last.weight + base) * ratio - base, inc),
      targetReps: Array(planned).fill(Math.max(lo, hi - 2)), flags: ['returnReduce'],
      reason: `${gap}일 공백: 마지막 무게 ${fmtW(last.weight)}${u}의 약 ${Math.round(ratio * 100)}%로 복귀, 다음 세션부터 정상 진행`,
    });
  }

  if (hist[0] && hist[0].session.phase === 'deload') {
    return out({
      weight: last.weight, level: last.level,
      targetReps: Array.from({ length: planned }, (_, i) => Math.min(hi, last.reps[i] ?? lo)),
      flags: ['postDeload'],
      reason: `디로드 후 복귀: 디로드 전 작업 중량 ${fmtW(last.weight)}${u}, 이번엔 증량 없음`,
    });
  }

  if (ex.category === 'bodyweight') return bodyweightRec(ex, last, planned, out);

  if (step) {
    const n = step.heavySets.length;
    const ok = step.heavySets.every((s) => s.reps >= lo);
    const heavyReps = step.heavySets.map((s) => s.reps);
    const lightReps = step.lightSets.map((s) => s.reps);
    const H = `${fmtW(step.heavy)}${u}`;
    if (ok && n + 1 >= planned) {
      return out({
        weight: step.heavy, targetReps: Array.from({ length: planned }, (_, i) => Math.max(lo, heavyReps[i] ?? lo)), minReps: lo,
        flags: ['stepDone', 'increase'],
        reason: `나눠서 올리기 마지막: 이번엔 ${planned}세트 모두 ${H}. 다음부터 이 무게에서 횟수 늘리기`,
      });
    }
    const nn = ok ? n + 1 : n;
    return out({
      ...stepLoadRec(step.heavy, step.light, nn, planned, lo, hi, heavyReps, lightReps),
      flags: ['stepLoad', ok ? 'increase' : 'hold'],
      reason: ok
        ? `${H} ${n}세트 모두 ${lo}회 이상 → 이번엔 앞 ${nn}세트를 ${H}로`
        : `${H} 세트가 ${lo}회 미만 → 같은 배분으로 한 번 더 (앞 ${nn}세트만 ${H})`,
    });
  }

  const rirAim = Math.round((rir[0] + rir[1]) / 2);
  if (last.ramp.length || last.backoff.length) {
    const c = calibrateLoad(ex, last.workSets, last.weight, planned, rirAim, 1);
    if (c) {
      const seq = [...last.ramp, ...last.workSets.slice(0, 1)].map((s) => fmtW(s.weight)).join('→');
      const best = last.workSets.reduce((a, s) => (e1rm(s.weight, s.reps, s.rir ?? 2) > e1rm(a.weight, a.reps, a.rir ?? 2) ? s : a));
      const what = last.ramp.length ? `무게를 올려가며 함 (${seq}${u}), 가벼운 세트는 워밍업으로 봄` : `뒤쪽 ${last.backoff.length}세트는 무게를 낮춘 세트라 제외`;
      return out({
        ...c, minReps: lo, flags: ['calibrated', c.weight > last.weight ? 'increase' : c.weight < last.weight ? 'reduce' : 'hold'],
        reason: `${what} → ${fmtW(best.weight)}${u}×${best.reps} @RIR${best.rir ?? '?'} 기준 추정 1RM ${fmtW(Math.round(c.est))}${u}${ex.baseWeight ? ' (기본 무게 포함)' : ''} → ${fmtW(c.weight)}${u}로 ${c.targetReps[0]}회 (RIR ${rirAim})`,
      });
    }
  }

  const bigJump = last.weight > 0 && inc / last.weight > BIG_JUMP_RATIO;
  // A big jump is split across sets when there are 2+ sets, so the normal top is enough.
  // With a single set there's no split, so it still needs top+2 first.
  const staged = bigJump && planned > 1;
  const top = bigJump && !staged ? hi + 2 : hi;
  const repsTop = (s) => s.reps.length >= s.planned && s.reps.every((r) => r >= top);
  const rirOk = (s) => s.rirs.every((r) => r == null || r >= rir[0]);
  const prev = work[1] ? summarize(work[1], ex) : null;
  const prevTop = !!(prev && prev.weight === last.weight && repsTop(prev));
  const missingRir = last.rirs.some((r) => r == null);
  const rirNote = missingRir ? ' (RIR 미입력 세트 있음)' : '';
  const flags = [];
  if (bigJump) flags.push('bigJump');
  if (missingRir) flags.push('rirMissing');

  if (repsTop(last)) {
    const clean = rirOk(last);
    if (!clean && !prevTop) {
      const minR = Math.min(...last.rirs.filter((r) => r != null));
      return out({
        weight: last.weight, targetReps: Array(planned).fill(top), flags: [...flags, 'rirOvershoot'],
        reason: `상단 달성했지만 RIR ${minR} < 목표 ${rir[0]}. 같은 무게로 한 번 더 채우면 증량`,
      });
    }
    if (ex.strictProgression && !prevTop) {
      return out({
        weight: last.weight, targetReps: Array(planned).fill(top), flags: [...flags, 'strictWait'],
        reason: `상단 1회 달성. 한 번 더 채우면 증량 (자세 엄격 종목)${rirNote}`,
      });
    }
    const newTarget = bigJump ? lo : Math.max(lo, hi - 2);
    const known = last.rirs.filter((r) => r != null);
    const minR = known.length ? Math.min(...known) : '?';
    // Every set at the top with RIR well above target: one step under-loads, so size the jump from e1RM (up to 2 steps).
    if (!bigJump && known.length === last.reps.length && known.length && minR >= rir[1] + 2) {
      const c = calibrateLoad(ex, last.workSets, last.weight, planned, rirAim, 2);
      if (c && c.weight > stepBy(last.weight, inc)) {
        return out({
          ...c, minReps: lo, flags: [...flags, 'increase', 'calibrated'],
          reason: `상단 ${top}회를 RIR ${minR}로 여유 있게 채움 → 추정 1RM ${fmtW(Math.round(c.est))}${u} 기준 +${fmtW(c.weight - last.weight)}${u} (${c.targetReps[0]}회 @RIR ${rirAim})`,
        });
      }
    }
    const why = prevTop ? `2회 연속 상단 ${top}회` : `지난 ${last.reps.length}세트 모두 ${top}회 이상 @RIR${minR}`;
    if (staged) {
      const heavy = stepBy(last.weight, inc);
      return out({
        ...stepLoadRec(heavy, last.weight, 1, planned, lo, top, [], last.reps),
        flags: [...flags, 'increase', 'stepLoad'],
        reason: `${why} → +${fmtW(inc)}${u}는 ${Math.round((inc / last.weight) * 100)}% 증량이라 나눠서 올리기: 첫 세트만 ${fmtW(heavy)}${u}, 나머지는 ${fmtW(last.weight)}${u}${rirNote}`,
      });
    }
    return out({
      weight: stepBy(last.weight, inc), targetReps: Array(planned).fill(newTarget), minReps: lo,
      flags: [...flags, 'increase'],
      reason: `${why} → +${fmtW(inc)}${u}${rirNote}`,
    });
  }

  if (last.reps[0] < lo && work[0].entry.movedLater) {
    return out({
      weight: last.weight, targetReps: Array(planned).fill(lo), flags: [...flags, 'hold', 'movedLater'],
      reason: `지난번엔 기구가 비지 않아 순서가 밀려서 ${last.reps[0]}회 → 감량 대신 같은 무게로 한 번 더 (원래 순서로)`,
    });
  }
  if (last.reps[0] < lo) {
    return out({
      weight: stepBy(last.weight, inc, -1), targetReps: Array(planned).fill(lo),
      flags: [...flags, 'reduceSuggested'], holdWeight: last.weight,
      reason: `첫 세트 ${last.reps[0]}회 < 하단 ${lo}회 → 한 단계 감량 제안 (유지하려면 ${fmtW(last.weight)}${u})`,
    });
  }

  const { target, idx } = weakestPlusOne(last.reps, planned, top, lo);
  const bigNote = !bigJump ? '' : staged
    ? ` · 상단 ${top}회 채우면 첫 세트부터 나눠서 증량`
    : ` · 증량 폭이 커서 상단 ${top}회까지 채운 뒤 증량`;
  return out({
    weight: last.weight, targetReps: target, flags: [...flags, 'hold'],
    reason: `총 ${last.total}회 → ${last.total + 1}회 이상 목표 (${idx + 1}세트 +1)${bigNote}${rirNote}`,
  });
}

function bodyweightRec(ex, last, planned, out) {
  const [lo, hi] = ex.repRange;
  const names = ex.bodyweightLevels || ['기본', '템포', '어려운 변형'];
  const level = last.level || 0;
  const complete = last.reps.length >= last.planned;
  if (level === 0 && complete && last.reps.every((r) => r >= 16)) {
    return out({ mode: 'bodyweight', level: 1, targetReps: Array(planned).fill(lo), flags: ['levelUp'],
      reason: `모든 세트 15회 초과 → 다음 단계: ${names[1]}, ${lo}회부터` });
  }
  if (level === 1 && complete && last.reps.every((r) => r >= hi)) {
    return out({ mode: 'bodyweight', level: 2, targetReps: Array(planned).fill(lo), flags: ['levelUp'],
      reason: `템포로 모든 세트 ${hi}회 → 다음 단계: ${names[2]}, ${lo}회부터` });
  }
  const { target, idx } = weakestPlusOne(last.reps, planned, hi, lo);
  return out({ mode: 'bodyweight', level, targetReps: target, flags: ['hold'],
    reason: `${names[level]}: 총 ${last.total}회 → ${last.total + 1}회 이상 (${idx + 1}세트 +1)` });
}

/* ---------------- substitution ---------------- */

export function consecutiveSubs(origId, sessions) {
  let count = 0;
  let altId = null;
  for (const s of sortedSessions(sessions)) {
    if (!isCountable(s)) continue;
    const e = (s.entries || []).find((x) => x.exerciseId === origId || x.substitutedFor === origId);
    if (!e) continue;
    if (e.substitutedFor === origId && !e.promoted) {
      count++;
      altId = altId || e.exerciseId;
    } else break;
  }
  return { count, altId, suggest: count >= 3 };
}

/* ---------------- superset ---------------- */

export function supersetOrder(aSets, bSets, mode = 'superset') {
  const out = [];
  if (mode === 'straight') {
    for (let i = 1; i <= aSets; i++) out.push(`A${i}`);
    for (let i = 1; i <= bSets; i++) out.push(`B${i}`);
    return out;
  }
  for (let i = 0; i < Math.max(aSets, bSets); i++) {
    if (i < aSets) out.push(`A${i + 1}`);
    if (i < bSets) out.push(`B${i + 1}`);
  }
  return out;
}

/* ---------------- progress metrics ---------------- */

export function e1rm(weight, reps, rir = 0) {
  if (weight == null) return null;
  return weight * (1 + (reps + (rir || 0)) / 30);
}

// Logged weight is what was loaded; entry.base adds the bar/sled of plate-loaded machines.
export function entryBestE1rm(entry) {
  let best = 0;
  for (const s of doneSets(entry)) {
    const v = e1rm(s.weight == null ? null : s.weight + (entry.base || 0), s.reps, s.rir);
    if (v && v > best) best = v;
  }
  return best || null;
}

export function entryVolume(entry) {
  return doneSets(entry).reduce((t, s) => t + (s.weight == null ? 0 : s.weight + (entry.base || 0)) * s.reps, 0);
}

/* ---------------- load guide · plates ---------------- */

export const plateSides = (v) => (!v || v.category === 'bodyweight' || v.loadMode !== 'plates' ? 0 : v.plateSides || 0);

// Smallest possible change for plate-loaded lifts: smallest plate on each loaded side.
export function minPlateStep(v, plates = DEFAULT_SETTINGS.plates) {
  const sides = plateSides(v);
  const list = plates?.[v?.unit];
  return sides && list?.length ? Math.min(...list) * sides : null;
}

// Raises increments that the available plates can't produce (e.g. 5lb on a two-sided machine with 5lb plates).
export function normalizeIncrements(routine, settings) {
  const changed = [];
  const items = (routine?.exercises || []).flatMap((e) => [e, ...(e.alternatives || [])]);
  for (const it of items) {
    const step = minPlateStep(it, settings?.plates);
    if (!step || !it.increment) continue;
    const ok = Math.ceil(it.increment / step - 1e-9) * step;
    if (ok !== it.increment) { it.increment = ok; changed.push(it.name); }
  }
  return changed;
}

// How the weight of this exercise is logged: 'single' (one side / one dumbbell), 'plates' (loaded plates), or null.
export function loadType(v) {
  if (!v || v.category === 'bodyweight') return null;
  if (v.loadMode === 'oneSide' || v.loadMode === 'dumbbell') return 'single';
  if (v.loadMode === 'plates') return 'plates';
  return null;
}

export function loadGuide(v) {
  if (!v || v.category === 'bodyweight') return '';
  const side = ['quads', 'hamstrings', 'calves'].includes(v.muscle) ? '한쪽 다리' : '약한 쪽';
  if (v.loadMode === 'dumbbell') return v.perSide ? `덤벨 1개 무게 · 횟수는 ${side === '한쪽 다리' ? '한쪽 다리 (약한 쪽)' : '약한 쪽'}` : '덤벨 1개 무게';
  if (v.loadMode === 'oneSide') return '한쪽 무게 · 횟수는 약한 쪽';
  if (v.loadMode === 'plates') return `${plateSides(v) === 1 ? '끼운 원판 합계' : '원판 양쪽 합계'}${v.baseWeight ? ` · 기본 ${fmtW(v.baseWeight)}${v.unit} 별도` : ' · 기본 무게는 기록·세팅에서'}`;
  if (v.perSide) return '표시 무게 · 횟수는 한쪽 기준 (약한 쪽)';
  return '';
}

export const isPerSideReps = (v) => !!v?.perSide;

// Plates per loaded side, given the logged plate total. Uses the gym's plate list from settings.
export function plateBreakdown(v, total, plates = DEFAULT_SETTINGS.plates) {
  const sides = plateSides(v);
  if (!sides || total == null || total <= 0) return null;
  const list = [...(plates?.[v.unit] || DEFAULT_SETTINGS.plates[v.unit] || [])].sort((a, b) => b - a);
  let left = total / sides;
  const out = [];
  for (const p of list) {
    while (left >= p - 1e-9) { out.push(p); left = Math.round((left - p) * 1000) / 1000; }
  }
  return { sides, perSide: total / sides, plates: out, rest: left };
}

/* ---------------- session summary ---------------- */

export function sessionSummary(session, sessions, routine) {
  const before = (s) => s.date < session.date || (s.date === session.date && (s.startedAt || 0) < (session.startedAt || 0));
  const prev = sortedSessions(sessions).filter((s) => s.id !== session.id && s.status === 'done' && before(s));
  const out = [];
  for (const e of session.entries || []) {
    const sets = doneSets(e);
    if (!sets.length) continue;
    const v = resolveExercise(routine, e.exerciseId);
    const item = { name: v?.name || e.exerciseId, now: sets.map(setString).join(' / '), unit: e.unit };
    const past = [];
    for (const s of prev) {
      for (const pe of s.entries || []) {
        if (pe.exerciseId !== e.exerciseId || !doneSets(pe).length) continue;
        past.push({ session: s, entry: pe.unit === e.unit ? pe : convertEntry(pe, e.unit) });
      }
    }
    if (session.phase === 'deload') { out.push({ ...item, status: 'deload' }); continue; }
    if (stepLoadState(e)) {
      const pr = !!entryBestE1rm(e) && entryBestE1rm(e) > Math.max(0, ...past.map((p) => entryBestE1rm(p.entry) || 0)) + 1e-6;
      out.push({ ...item, status: pr ? 'pr' : 'step' });
      continue;
    }
    const last = past.find((p) => p.session.phase !== 'deload');
    if (!last) { out.push({ ...item, status: 'first' }); continue; }
    item.before = doneSets(last.entry).map(setString).join(' / ');
    const cur = summarize({ session, entry: e }, v || {});
    const old = summarize(last, v || {});
    const bw = v?.category === 'bodyweight';
    const curBest = bw ? null : entryBestE1rm(e);
    const pastBest = bw ? 0 : Math.max(0, ...past.map((p) => entryBestE1rm(p.entry) || 0));
    let status;
    if (curBest && curBest > pastBest + 1e-6) status = 'pr';
    else if (bw ? cur.level > old.level || (cur.level === old.level && cur.total > old.total) : progressed(old, cur)) status = 'up';
    else if (bw ? cur.level < old.level || (cur.level === old.level && cur.total < old.total) : declined(old, cur)) status = 'down';
    else status = 'same';
    out.push({ ...item, status });
  }
  return out;
}

/* ---------------- stall diagnosis ---------------- */

// Oldest first, overload weeks only (adapt, deload, pre excluded).
// Staged-increase sessions (two weights) are skipped: lighter sets doing fewer reps there isn't a decline.
export function progressSeries(ex, sessions) {
  return getHistory(ex.id, ex.unit, sessions)
    .filter((h) => h.session.phase === 'overload' && !stepLoadState(h.entry))
    .map((h) => summarize(h, ex))
    .reverse();
}

export const progressed = (a, b) => b.weight > a.weight || (b.weight === a.weight && b.total > a.total);
const declined = (a, b) => b.weight < a.weight || (b.weight === a.weight && b.total < a.total);

// Stalled: none of the last 3 sessions beat the best performance before them.
export function isStalled(series) {
  if (series.length < 4) return false;
  const t = series.slice(-4);
  let best = t[0];
  for (let i = 1; i < t.length; i++) {
    if (progressed(best, t[i])) return false;
  }
  return true;
}

export function isDeclining(series) {
  if (series.length < 3) return false;
  const t = series.slice(-3);
  return declined(t[0], t[1]) && declined(t[1], t[2]);
}

export function isProgressing(series) {
  if (series.length < 2) return false;
  return progressed(series[series.length - 2], series[series.length - 1]);
}

export function avg7(weights, endDate) {
  const xs = weights.filter((w) => {
    const d = dayDiff(w.date, endDate);
    return d >= 0 && d < 7;
  });
  if (!xs.length) return null;
  return xs.reduce((t, w) => t + w.kg, 0) / xs.length;
}

export function diagnose(routine, sessions, opts = {}) {
  const date = opts.date || localDate();
  const flags = [];
  const exs = routine.exercises;
  const series = {};
  for (const e of exs) series[e.id] = progressSeries(e, sessions);
  const stalled = exs.filter((e) => isStalled(series[e.id]));
  const declining = exs.filter((e) => isDeclining(series[e.id]));
  const recent = sessions.filter((s) => isCountable(s) && dayDiff(s.date, date) >= 0 && dayDiff(s.date, date) < 14);
  const tired = recent.filter((s) => s.fatigue).length >= 2;
  const handled = new Set();
  const T = (day) => routine.days?.[day]?.title || day;

  const ml = findExercise(routine, 'thu-machine-lateral');
  const ll = findExercise(routine, 'sat-lying-lateral');
  if (ml && ll && isStalled(series[ml.id]) && isProgressing(series[ll.id])) {
    handled.add(ml.id);
    flags.push({ type: 'sitA', exerciseIds: [ml.id], muscle: 'sideDelt',
      message: `${T('sat')} 레터럴은 오르는데 ${T('thu')} 머신 레터럴만 정체: 후반부 피로 가능성. 세트를 늘리지 말고 하나만 시험 — 레터럴 휴식 90~120초 / 레터럴을 펙덱 앞으로` });
  }

  const inc = findExercise(routine, 'mon-incline-smith');
  const lat = findExercise(routine, 'mon-neutral-lat');
  if (inc && lat && isDeclining(series[inc.id]) && isDeclining(series[lat.id])) {
    const mondays = sortedSessions(sessions).filter((s) => isCountable(s) && s.templateDay === 'mon').slice(0, 2);
    const armTired = mondays.some((s) => s.armFatigue);
    let bwOk = true;
    if (opts.body && mondays.length === 2) {
      const a = avg7(opts.body.weights || [], mondays[0].date);
      const b = avg7(opts.body.weights || [], mondays[1].date);
      if (a != null && b != null) bwOk = Math.abs(a - b) <= 1;
    }
    if (armTired && bwOk) {
      handled.add(inc.id); handled.add(lat.id);
      flags.push({ type: 'sitB', exerciseIds: [inc.id, lat.id], muscle: null,
        message: `${T('mon')} 인클라인·랫풀다운이 2회 연속 하락 + 팔 피로: ${T('sat')} 팔 피로가 넘어온 것. ${T('sat')} 푸시다운이나 리버스 컬부터 1~2세트 줄이기` });
    }
  }

  const fri = sortedSessions(sessions).find((s) => isCountable(s) && s.templateDay === 'fri');
  if (fri && (fri.entries || []).some((e) => e.exerciseId === 'fri-rdl' && (e.tags || []).includes('rdlStiff'))) {
    flags.push({ type: 'sitC', exerciseIds: ['fri-rdl'], muscle: 'hamstrings',
      message: `${T('fri')} 카프 후 RDL이 뻣뻣하거나 어색함: ${T('fri')}만 RDL을 먼저 하고 카프를 뒤로` });
  }

  const dMuscles = new Set(declining.map((e) => e.muscle));
  if (declining.length >= 3 && dMuscles.size >= 2 && tired) {
    flags.push({ type: 'case3', exerciseIds: declining.map((e) => e.id), muscle: null,
      message: '여러 종목이 함께 떨어지고 피로가 남음: 추가도 교체도 하지 말고 보조 세트를 줄이거나 디로드' });
    return flags;
  }

  const case2Done = new Set();
  for (const e of stalled) {
    if (handled.has(e.id)) continue;
    const peers = exs.filter((p) => p.muscle === e.muscle && p.id !== e.id && series[p.id].length >= 2);
    if (peers.some((p) => isProgressing(series[p.id]))) {
      flags.push({ type: 'case1', exerciseIds: [e.id], muscle: e.muscle,
        message: `${e.name}만 정체, 같은 부위 다른 운동은 오름: 휴식·세팅·중량 눈금부터 확인. 자세가 불편하거나 다른 부위가 먼저 지칠 때만 종목 교체` });
      continue;
    }
    const group = exs.filter((p) => p.muscle === e.muscle && series[p.id].length >= 4);
    if (!case2Done.has(e.muscle) && group.every((p) => isStalled(series[p.id])) && !tired) {
      case2Done.add(e.muscle);
      const extra = e.muscle === 'sideDelt' ? ' (측면 삼각은 순서와 휴식을 먼저 고친 뒤에)' : '';
      flags.push({ type: 'case2', exerciseIds: group.map((p) => p.id), muscle: e.muscle,
        message: `${MUSCLE_LABEL[e.muscle]} 종목들이 3~4회 연속 정체, 회복은 좋음: 이 부위에만 주 1~2세트 추가${extra}` });
    } else if (!case2Done.has(e.muscle)) {
      flags.push({ type: 'stall', exerciseIds: [e.id], muscle: e.muscle,
        message: `${e.name}: 3회 연속 무진전. 휴식·세팅·RIR 기록 확인` });
    }
  }
  return flags;
}

/* ---------------- weekly sets ---------------- */

export function muscleOfEntry(routine, entry) {
  const v = resolveExercise(routine, entry.exerciseId) || (entry.substitutedFor && resolveExercise(routine, entry.substitutedFor));
  return v ? v.muscle : null;
}

export function weeklyTargets(routine) {
  const t = {};
  for (const m of MUSCLE_ORDER) t[m] = 0;
  for (const e of routine.exercises) if (e.day !== EXTRA_DAY) t[e.muscle] = (t[e.muscle] || 0) + e.sets;
  return t;
}

export function weeklySets(routine, sessions, weekStart, span = 7) {
  const done = {};
  for (const m of MUSCLE_ORDER) done[m] = 0;
  for (const s of sessions) {
    if (s.status !== 'done' && s.status !== 'active') continue;
    if (s.phase === 'pre') continue;
    const d = dayDiff(weekStart, s.date);
    if (d < 0 || d >= span) continue;
    for (const e of s.entries || []) {
      const m = muscleOfEntry(routine, e);
      if (m) done[m] += doneSets(e).length;
    }
  }
  return done;
}

/* ---------------- diet engine ---------------- */

export function weightRate(weights, today) {
  const ws = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!ws.length) return null;
  const first = ws[0].date;
  const recent = ws.filter((w) => { const d = dayDiff(w.date, today); return d >= 0 && d < 28; });
  const spanAvail = dayDiff(first, today);
  if (spanAvail < 14 || recent.length < 10) return { insufficient: true, count: recent.length, spanAvail };
  const span = spanAvail >= 28 ? 28 : 14;
  const now = avg7(ws, today);
  const then = avg7(ws, addDays(today, -span));
  if (now == null || then == null) return { insufficient: true, count: recent.length, spanAvail };
  return { insufficient: false, span, now, then, rate: ((now - then) / span) * 30 };
}

export function zone2Range(profile, date) {
  const age = parseLocalDate(date).getFullYear() - (profile?.birthYear || 2003);
  const max = 220 - age;
  return { lo: Math.round(max * 0.6), hi: Math.round(max * 0.7), max };
}

export function zone2Status(avgHr, range) {
  if (!avgHr) return null;
  if (avgHr < range.lo) return 'low';
  if (avgHr > range.hi) return 'high';
  return 'ok';
}

export function waistTrend(tape) {
  const t = [...tape].sort((a, b) => (a.date < b.date ? -1 : 1)).map((x) => x.waist);
  const n = t.length;
  const up = n >= 2 && t[n - 1] - t[n - 2] >= 1;
  const repeat = n >= 3 && up && t[n - 2] - t[n - 3] >= 1;
  return { up, repeat, last: n ? t[n - 1] : null };
}

export function dietSuggestion(body, today) {
  const r = weightRate(body.weights || [], today);
  if (!r || r.insufficient) {
    return { action: 'insufficient', message: '데이터 부족: 14일 이상에 걸쳐 체중 10회 이상 필요', rate: null };
  }
  const lastAdj = [...(body.calorieAdjustments || [])].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const w = waistTrend(body.tape || []);
  const base = { rate: r.rate, span: r.span, avg: r.now, waistUp: w.up, waistRepeat: w.repeat };
  if (lastAdj && dayDiff(lastAdj.date, today) < 14) {
    return { ...base, action: 'wait', message: `${lastAdj.date} 조정 후 2주 대기 (2~4주 추세로만 판단)` };
  }
  const rateTxt = `${r.span}일 추세 월 ${r.rate >= 0 ? '+' : ''}${r.rate.toFixed(2)}kg`;
  if (w.last == null) {
    const note = ' (허리 기록 전이라 체중 추세로만 판단)';
    if (r.rate < 0.15) return { ...base, action: '+150', message: `${rateTxt} → +150kcal${note}` };
    if (r.rate > 0.5) return { ...base, action: 'hold', message: `${rateTxt}로 목표(0.3~0.5)보다 빠름 → 유지하고 2주 더 관찰. 계속 빠르면 -150kcal 고려${note}` };
    return { ...base, action: 'hold', message: `${rateTxt}: 그대로 유지${note}` };
  }
  if (r.rate < 0.15 && !w.up) return { ...base, action: '+150', message: `${rateTxt}, 허리 그대로 → +150kcal` };
  if (r.rate < 0.15 && w.up) return { ...base, action: 'remeasure', message: `${rateTxt}인데 허리만 늚 → 칼로리 유지, 같은 조건으로 허리 재측정 후 체중 추세 확인` };
  if (r.rate > 0.5 && w.repeat) {
    return { ...base, action: '-150', message: `${rateTxt}로 목표보다 빠르고 허리도 반복 증가 → -150kcal. 허리가 여러 주 계속 늘면 먼저 유지 칼로리로 복귀` };
  }
  if (r.rate > 0.5) return { ...base, action: 'hold', message: `${rateTxt}로 목표(0.3~0.5)보다 빠르지만 허리 반복 증가 없음 → 유지, 계속 관찰` };
  if (r.rate < 0.3) return { ...base, action: 'hold', message: `${rateTxt}: 목표 하단보다 느림, 2주 더 관찰` };
  return { ...base, action: 'hold', message: `${rateTxt}: 목표 속도 → 그대로 유지` };
}

/* ---------------- block report ---------------- */

export function blockReport(routine, sessions, block) {
  const rows = [];
  for (const e of routine.exercises.filter((x) => x.benchmark)) {
    const hs = getHistory(e.id, e.unit, sessions).filter((h) => h.session.block === block);
    const early = hs.filter((h) => h.session.week <= 2 && h.session.phase !== 'deload');
    const late = hs.filter((h) => h.session.week === 7 && h.session.phase !== 'deload');
    const best = (list) => list.reduce((b, h) => {
      const v = entryBestE1rm(h.entry);
      return v && (!b || v > b.v) ? { v, h } : b;
    }, null);
    const a = best(early);
    const b = best(late);
    const rirOf = (x) => {
      const r = doneSets(x.h.entry).map((s) => s.rir).filter((v) => v != null);
      return r.length ? r.reduce((t, v) => t + v, 0) / r.length : null;
    };
    rows.push({
      id: e.id, name: e.name, unit: e.unit,
      early: a ? { e1rm: a.v, date: a.h.session.date, rir: rirOf(a) } : null,
      late: b ? { e1rm: b.v, date: b.h.session.date, rir: rirOf(b) } : null,
      deltaPct: a && b ? ((b.v - a.v) / a.v) * 100 : null,
      rirComparable: a && b && rirOf(a) != null && rirOf(b) != null ? Math.abs(rirOf(a) - rirOf(b)) <= 1 : null,
    });
  }
  return rows;
}

/* ---------------- export ---------------- */

export function setString(s) {
  const w = s.weight == null ? 'BW' : fmtW(s.weight);
  return `${w}x${s.reps}${s.partials ? `+P${s.partials}` : ''}${s.rir == null ? '' : `@${s.rir}`}`;
}

export function sessionsInRange(state, range, today) {
  const info = rotationState(state.sessions, state.settings, today);
  const ws = weekStartOf(today);
  return sortedSessions(state.sessions).filter((s) => {
    if (s.status !== 'done') return false;
    if (range === 'pre') return s.phase === 'pre';
    if (s.phase === 'pre') return false;
    if (range === 'week') return dayDiff(ws, s.date) >= 0 && dayDiff(ws, s.date) < 7;
    if (range === 'block') return s.block === info.block;
    return true;
  }).reverse();
}

const RANGE_LABEL = { week: '이번 주', block: '이번 블록', all: '전체', pre: '블록 전 기록' };

export function exportMarkdown(state, range, today = localDate()) {
  const { routine, settings, body } = state;
  const info = rotationState(state.sessions, settings, today);
  const list = sessionsInRange(state, range, today);
  const L = [];
  const rate = weightRate(body.weights || [], today);
  const avgNow = avg7(body.weights || [], today);
  L.push(`# 헬스 기록 검토 요청 (루틴 ${routine.version})`);
  L.push('');
  L.push(`- 기간: ${RANGE_LABEL[range]} (${list.length}세션) · 작성일 ${today}`);
  L.push(`- 현재: ${info.pre ? '블록 전' : `B${info.block} W${info.week} ${PHASE_LABEL[info.phase]} · 다음 세션 ${info.next ? routine.days[info.next].title : '–'}`}${info.examMode ? ` (시험: ${info.examMode})` : ''} · 블록 시작 ${settings.blockStartDate}`);
  L.push('- 일정: 요일 고정 아님. Upper A → Lower A → 휴식 → Upper B → Lower B → Aesthetics → 휴식 순서로 반복, 한 바퀴 = 블록 1주. 빠지면 그 세션부터 이어서, 2주 이상 공백이면 Upper A부터(같은 주차 반복), 4주 이상이면 블록 1주차부터');
  L.push(`- 기본 정보: ${settings.profile.heightCm}cm, ${settings.profile.birthYear}년생 남성, 윙스팬 190cm · 7일 평균 ${avgNow ? avgNow.toFixed(1) + 'kg' : '–'}${rate && !rate.insufficient ? ` · ${rate.span}일 추세 월 ${rate.rate >= 0 ? '+' : ''}${rate.rate.toFixed(2)}kg` : ''}`);
  L.push('- 규칙: 더블 프로그레션(모든 세트 상단 + 목표 RIR → 최소 단위 증량, 레터럴은 2회 연속), 증량 후 목표 max(lo,hi-2)·최소 lo, 목표보다 낮은 RIR로 상단 달성은 2회 연속 시 증량');
  L.push('- 강도: W1~2 RIR 2~3 / W3~7 복합 1~2·고립 0~2 / W8 디로드(세트 절반, 85~90%, RIR 3~4). 부분반복(+P)은 진행 판단 제외');
  L.push('- 표기: 무게x반복+P부분@RIR, 단위는 종목별 고정');
  L.push('');
  L.push('## 세션');
  for (const s of list) {
    const mins = s.endedAt && s.startedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : null;
    L.push('');
    L.push(`### ${s.date} (${DAY_LABEL[dayKeyOf(s.date)]}) ${routine.days[s.templateDay]?.title || ''} (${s.phase === 'pre' ? '블록 전' : `B${s.block} W${s.week} ${PHASE_LABEL[s.phase]}`}${mins ? `, ${mins}분` : ''})`);
    L.push('| 종목 | 단위 | 세트 | 추천 | 비고 |');
    L.push('|---|---|---|---|---|');
    for (const e of s.entries || []) {
      const v = resolveExercise(routine, e.exerciseId);
      const sets = doneSets(e);
      if (!sets.length) continue;
      const rec = !e.rec ? '' : e.rec.mode === 'startFinder' ? '시작 무게 찾기' : `${e.rec.weight == null ? '' : `${fmtW(e.rec.weight)} `}${e.rec.targetReps.join('/')}`;
      const notes = [];
      if (e.substitutedFor) notes.push(`대체(원래 ${resolveExercise(routine, e.substitutedFor)?.name || e.substitutedFor})`);
      if (e.level) notes.push(`단계 ${e.level}`);
      if (e.supersetMode === 'straight' && v?.supersetGroup) notes.push('일반 세트');
      if ((e.tags || []).includes('rdlStiff')) notes.push('RDL 뻣뻣');
      if (e.base) notes.push(`원판 무게만 기록, 기본 무게 ${fmtW(e.base)}${e.unit} 별도`);
      L.push(`| ${v?.name || e.exerciseId} | ${e.unit} | ${sets.map(setString).join(' / ')} | ${rec} | ${notes.join(', ')} |`);
    }
    const pains = (state.painLogs || []).filter((p) => p.sessionId === s.id);
    const extra = [];
    if (pains.length) extra.push(`통증: ${pains.map(painString(routine)).join('; ')}`);
    if (s.fatigue) extra.push('피로 남음');
    if (s.armFatigue) extra.push('팔 피로 남음');
    if (s.note) extra.push(`메모: ${s.note}`);
    if (extra.length) L.push(`- ${extra.join(' · ')}`);
  }
  const otherPain = (state.painLogs || []).filter((p) => !p.sessionId);
  if (otherPain.length) {
    L.push('');
    L.push('## 세션 외 통증 기록');
    for (const p of otherPain) L.push(`- ${p.date} ${painString(routine)(p)}`);
  }

  L.push('');
  L.push('## 엔진 플래그');
  const flags = diagnose(routine, state.sessions, { date: today, body });
  if (!flags.length) L.push('- 없음');
  for (const f of flags) L.push(`- [${f.type}] ${f.message}`);

  L.push('');
  L.push('## 다음 추천 요약');
  if (!info.pre) {
    const pctx = { phase: info.phase, sessions: state.sessions, painLogs: state.painLogs, date: today };
    L.push('| 세션 | 종목 | 추천 | 이유 |');
    L.push('|---|---|---|---|');
    for (const day of info.upcoming.length ? info.upcoming : TRAINING_DAYS) {
      for (const e of sessionPlan(routine, day, settings, info.block)) {
        const r = recommend(e, pctx);
        L.push(`| ${routine.days[day].title} | ${e.name} | ${recWeightLabel(r, e.unit)} ${r.targetReps.join('/')} RIR${r.rir.join('~')} | ${r.reason} |`);
      }
    }
  } else L.push('- 블록 시작 전');

  L.push('');
  L.push('## 부위별 주간 세트 (이번 주 완료 / 목표)');
  const ws = weeklySets(routine, state.sessions, weekStartOf(today));
  const tg = weeklyTargets(routine);
  L.push(MUSCLE_ORDER.map((m) => `${MUSCLE_LABEL[m]} ${ws[m]}/${tg[m]}`).join(' · '));

  L.push('');
  L.push('## 체중·측정');
  const recentW = [...(body.weights || [])].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-14);
  if (recentW.length) L.push(`- 최근 체중: ${recentW.map((w) => `${w.date.slice(5)} ${w.kg}`).join(', ')}`);
  const tapes = [...(body.tape || [])].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-4);
  for (const t of tapes) L.push(`- 줄자 ${t.date}: 어깨 ${t.shoulder} / 허리 ${t.waist} (비율 ${(t.shoulder / t.waist).toFixed(3)}) / 팔 ${t.arm} / 허벅지 ${t.thigh} / 종아리 ${t.calf}`);
  const ib = [...(body.inbody || [])].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-2);
  for (const x of ib) L.push(`- 인바디 ${x.date}: ${x.kg}kg, 골격근 ${x.smm ?? '–'}, 체지방률 ${x.bfPct ?? '–'}%`);
  const pdays = Object.entries(body.protein || {}).filter(([d]) => dayDiff(d, today) >= 0 && dayDiff(d, today) < 7);
  L.push(`- 단백질 130~160g(보충제 포함) 달성: 최근 7일 중 ${pdays.filter(([, v]) => v.hit).length}일`);
  const diet = dietSuggestion(body, today);
  L.push(`- 식단 엔진: ${diet.message}`);
  const cardio = (state.cardio || []).filter((c) => dayDiff(weekStartOf(today), c.date) >= 0 && dayDiff(weekStartOf(today), c.date) < 7);
  const z2 = zone2Range(settings.profile, today);
  L.push(`- 이번 주 유산소: ${cardio.length}회 (${cardio.reduce((t, c) => t + c.minutes, 0)}분) · Zone 2 기준 ${z2.lo}~${z2.hi}bpm`);
  for (const c of [...cardio].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const st = zone2Status(c.avgHr, z2);
    const parts = [`${c.minutes}분`, CARDIO_KIND[c.kind] || c.kind];
    if (c.avgHr) parts.push(`평균 ${c.avgHr}bpm${st === 'low' ? ' (낮음)' : st === 'high' ? ' (높음)' : ''}`);
    if (c.distanceKm) parts.push(`${c.distanceKm}km`);
    if (c.kcal) parts.push(`${c.kcal}kcal`);
    if (c.steps) parts.push(`${c.steps}보`);
    L.push(`  - ${c.date}: ${parts.join(' · ')}`);
  }

  L.push('');
  L.push('## 검토 요청');
  L.push('1. 정체하거나 떨어지는 종목이 있다면 원인(휴식·세팅·피로·볼륨)과 루틴 파일의 3가지 경우 중 어디에 해당하는지');
  L.push('2. 추천 무게·반복이 규칙과 어긋나는 곳이 있는지');
  L.push('3. 부위별 세트 수 중 조정이 필요한 곳 (한 번에 한 부위만)');
  L.push('4. 체중·허리 추세 기준 식단 조정 의견');
  L.push('5. 다음 블록에서 바꿀 것 1가지');
  return L.join('\n');
}

const painString = (routine) => (p) => {
  const flags = [p.swelling && '붓기', p.kneeLock && '무릎 잠김', p.gripLoss && '악력 저하'].filter(Boolean);
  const exName = p.exerciseId ? resolveExercise(routine, p.exerciseId)?.name : '';
  return `${PAIN_AREAS[p.area] || p.area} 강도${p.severity}${exName ? ` (${exName})` : ''}${flags.length ? ` [${flags.join(', ')}]` : ''}`;
};

export function exportCSV(state) {
  const rows = [['date', 'block', 'week', 'phase', 'day', 'exercise', 'substitutedFor', 'unit', 'set', 'weight', 'reps', 'partials', 'rir']];
  for (const s of sortedSessions(state.sessions).reverse()) {
    if (s.status !== 'done') continue;
    for (const e of s.entries || []) {
      const v = resolveExercise(state.routine, e.exerciseId);
      doneSets(e).forEach((x, i) => {
        rows.push([s.date, s.block, s.week, s.phase, s.templateDay, v?.name || e.exerciseId, e.substitutedFor || '', e.unit, i + 1, x.weight ?? '', x.reps, x.partials || 0, x.rir ?? '']);
      });
    }
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}

/* ---------------- recompute after block date change ---------------- */

export function recomputeSessionBlocks(sessions, settings) {
  for (const s of sessions) {
    if (dayDiff(settings.blockStartDate, s.date) < 0) Object.assign(s, { block: 0, week: 0, phase: 'pre' });
  }
  walkRotation(sessions, settings, null, (s, p) => Object.assign(s, { block: p.block, week: p.week, phase: p.phase }));
  return sessions;
}
