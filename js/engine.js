/* 시간표 배치 엔진. 화면과 무관한 계산만 둔다. 브라우저에서는 window.TT, Node에서는 require로 쓴다. */
(function (root) {
'use strict';
const DAYS = ['월', '화', '수', '목', '금'], ND = 5, MAXP = 7, P = 6, G = 6, NCOL = 16;
const key = (g, c, d, p) => `${g}-${c}-${d}-${p}`;
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
const half = (v, lo, hi, def) => { const n = Math.round(Number(v) * 2) / 2; return v !== '' && v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
const fmtH = n => { const v = Math.round(Number(n) * 10) / 10; return Number.isInteger(v) ? String(v) : String(v); };
const kc = t => t.kind === 'co' || t.kind === 'fac' ? t.kind : 'jd';
const wBits = w => w === 'odd' ? [1] : w === 'even' ? [2] : [1, 2];
const wLabel = w => w === 'odd' ? '홀수주' : w === 'even' ? '짝수주' : '매주';
// 학급마다 다르지만 다시 계산해도 같은 결과가 나오는 난수
const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };

/* ---------- 동적 교시 · 2부제 급식 시차 타임라인 ---------- */
function maxP(S) {
  let m = 6;
  for (let g = 0; g < G; g++) {
    const row = S?.periods?.[g]; if (!Array.isArray(row)) continue;
    for (let d = 0; d < ND; d++) if (row[d] > m) m = Math.min(MAXP, Math.round(row[d]));
  }
  return m;
}
function fmtGrades(gs) {
  if (!gs.length) return '';
  if (gs.length === 1) return gs[0] + '학년';
  const seq = gs.every((v, i) => !i || v === gs[i - 1] + 1);
  return (seq ? `${gs[0]}~${gs[gs.length - 1]}` : gs.join('·')) + '학년';
}
function fmtGradesShort(gs) {
  if (!gs.length) return '';
  if (gs.length === 1) return String(gs[0]);
  const seq = gs.every((v, i) => !i || v === gs[i - 1] + 1);
  return seq ? `${gs[0]}~${gs[gs.length - 1]}` : gs.join('·');
}
// 하루의 물리 시간대(슬롯) 목록을 만든다.
// 2부제 급식(staggerLunch)이 켜져 있고 학년마다 점심 위치가 다르면 해당 교시가 '고(점심 전)' / '저(점심 후)' 두 슬롯으로 나뉜다.
function dayTimeline(S) {
  const mp = maxP(S);
  const active = [];
  for (let g = 1; g <= G; g++) if ((S?.classes?.[g - 1] || 0) > 0) active.push(g);
  const gs = active.length ? active : [1, 2, 3, 4, 5, 6];
  const lunch = g => int(S?.lunch?.[g - 1], 1, MAXP, 4);
  const slots = [];
  const byGP = Array.from({ length: G + 1 }, () => new Array(MAXP).fill(null));
  const pairOf = [];
  for (let p = 0; p < mp; p++) {
    const early = gs.filter(g => lunch(g) > p);
    const late = gs.filter(g => lunch(g) <= p);
    if (S?.staggerLunch && early.length && late.length) {
      const iA = slots.length, iB = iA + 1;
      const highFirst = Math.min(...early) > Math.max(...late);
      const a = {
        idx: iA, id: p + 'a', p, split: 'a', grades: early,
        label: `${p + 1}교시(${fmtGrades(early)} · 점심 전)`,
        short: `${p + 1}(${fmtGradesShort(early)})`,
        mxShort: `${p + 1}${highFirst ? '고' : '전'}`,
        pairGroup: p,
      };
      const b = {
        idx: iB, id: p + 'b', p, split: 'b', grades: late,
        label: `${p + 1}교시(${fmtGrades(late)} · 점심 후)`,
        short: `${p + 1}(${fmtGradesShort(late)})`,
        mxShort: `${p + 1}${highFirst ? '저' : '후'}`,
        pairGroup: p,
      };
      slots.push(a, b);
      pairOf[iA] = iB; pairOf[iB] = iA;
      for (let g = 1; g <= G; g++) byGP[g][p] = lunch(g) > p ? a : b;
    } else {
      const idx = slots.length;
      const s = { idx, id: String(p), p, split: '', grades: gs, label: `${p + 1}교시`, short: String(p + 1), mxShort: String(p + 1), pairGroup: -1 };
      slots.push(s);
      pairOf[idx] = -1;
      for (let g = 1; g <= G; g++) byGP[g][p] = s;
    }
  }
  const byId = new Map(slots.map(s => [s.id, s]));
  const staggered = slots.length > mp;
  return {
    mp, ns: slots.length, slots, pairOf, staggered,
    slotOf: (g, p) => byGP[g]?.[p] || slots[Math.min(p, slots.length - 1)],
    byId: id => byId.get(String(id)),
  };
}
const OFF_KEY = /^[0-4]-[0-6][ab]?$/;
function normalizeOff(arr) {
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map(x => String(x ?? '').trim()).filter(x => OFF_KEY.test(x)))].sort();
}
function isOff(offSet, d, slot) {
  if (!offSet || !offSet.size) return false;
  return offSet.has(`${d}-${slot.id}`) || (!!slot.split && offSet.has(`${d}-${slot.p}`));
}
// 칸 내용(일반 칸 또는 격주 분할 칸)에서 실제 수업 조각들을 꺼낸다.
function cellParts(v) {
  if (!v) return [];
  if (v.split) {
    const out = [];
    if (v.odd) out.push({ w: 'odd', ...v.odd });
    if (v.even) out.push({ w: 'even', ...v.even });
    return out;
  }
  return [{ w: '', ...v }];
}

/* ---------- 상태 ---------- */
function sample() {
  const S = (id, name, short, h, block) => ({ id, name, short, block: !!block, h });
  const subs = [
    S('kor','국어','국',[6,6,5,5,5,5]), S('soc','사회','사',[0,0,3,3,3,3]), S('mor','도덕','도',[0,0,1,1,1,1]),
    S('mat','수학','수',[4,4,4,4,4,4]), S('sci','과학','과',[0,0,3,3,3,3]), S('pra','실과','실',[0,0,0,0,2,2]),
    S('pe','체육','체',[0,0,2,2,2,2]), S('mus','음악','음',[0,0,2,2,2,2]), S('art','미술','미',[0,0,2,2,2,2], true),
    S('eng','영어','영',[0,0,2,2,3,3]), S('ba','바른 생활','바',[2,2,0,0,0,0]), S('sl','슬기로운 생활','슬',[2,3,0,0,0,0]),
    S('jl','즐거운 생활','즐',[5,5,0,0,0,0]), S('cre','창의적 체험활동','창',[3,3,2,2,2,2]),
    S('auto','학교자율시간','자율',[0,0,0,0,0,0]), S('hlt','보건','보',[0,0,0,0,0,0]),
  ];
  const hours = {}, delta = {};
  subs.forEach(s => { hours[s.id] = s.h; delta[s.id] = [0,0,0,0,0,0]; delete s.h; });
  const T = (name, kind, subj, grades, h, color, room = '') => ({
    id: uid('t'), name, kind, subj, grades, h, color, room, cls: '',
    start: 0, sd: 0, sp: 0, dir: 1, maxDay: 0, days: [true, true, true, true, true],
    week: '', block: 0, pair: '', off: [],
  });
  return {
    v: 3, sample: true, savedAt: 0,
    classes: [6,6,6,6,6,6],
    periods: [[4,5,4,5,5],[4,5,4,5,5],[5,6,4,6,5],[5,6,4,6,5],[6,6,5,6,6],[6,6,5,6,6]], // 수업시수계산기(nextyear) 기본값과 같음
    lunch: [4,4,4,4,4,4],
    staggerLunch: false,
    subjects: subs, hours, delta,
    rooms: [{ id: 'r_sci1', name: '과학실1', off: [] }, { id: 'r_sci2', name: '과학실2', off: [] }, { id: 'r_gym', name: '체육관', off: [] }],
    teachers: [
      T('영어1','jd','eng',[3,4],2,4), T('영어2','jd','eng',[5],3,8), T('영어3','jd','eng',[6],3,5),
      T('과학1','jd','sci',[4],3,2,'r_sci1'), T('과학2','jd','sci',[5],3,3,'r_sci2'), T('과학3','jd','sci',[6],3,1),
      T('체육1','jd','pe',[5,6],2,0),
      T('스포츠강사','co','pe',[3,4],1,6,'r_gym'), T('국악강사','co','mus',[5],1,7), T('체육관','fac','pe',[3,4],1,9,'r_gym'),
    ],
    fixed: {}, protect: {},
  };
}

// 불러온 자료를 검사해 쓸 수 있는 상태로 만든다. 못 쓰는 자료면 null.
function normalize(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.classes) || !Array.isArray(data.subjects)) return null;
  const base = sample(), obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const idOk = s => typeof s === 'string' && /^[\w-]{1,40}$/.test(s);
  const six = (a, lo, hi) => Array.from({ length: G }, (_, i) => int(Array.isArray(a) ? a[i] : null, lo, hi, 0));
  const sixHalf = (a, lo, hi) => Array.from({ length: G }, (_, i) => half(Array.isArray(a) ? a[i] : null, lo, hi, 0));
  const S = { v: 3, sample: !!data.sample, savedAt: Number(data.savedAt) || 0 };
  S.classes = six(data.classes, 0, 20);
  S.periods = Array.from({ length: G }, (_, g) => Array.from({ length: ND }, (_, d) => int(data.periods?.[g]?.[d], 0, MAXP, base.periods[g][d])));
  S.lunch = Array.from({ length: G }, (_, g) => int(data.lunch?.[g], 1, MAXP, 4));
  S.staggerLunch = !!data.staggerLunch;

  const smap = new Map(); S.subjects = []; S.hours = {}; S.delta = {};
  for (const s of data.subjects) {
    if (!s || typeof s !== 'object') continue;
    const old = String(s.id ?? ''); if (smap.has(old)) continue;
    const id = idOk(s.id) ? s.id : uid('s'); smap.set(old, id);
    const name = String(s.name ?? '').trim().slice(0, 20) || '과목';
    S.subjects.push({ id, name, short: [...String(s.short ?? '').trim()].slice(0, 2).join('') || [...name][0], block: !!s.block });
    S.hours[id] = sixHalf(obj(data.hours)[old], 0, 12);
    S.delta[id] = sixHalf(obj(data.delta)[old], -9, 9);
  }
  const rmap = new Map(); S.rooms = [];
  const addRoom = (old, name, off) => {
    const id = idOk(old) ? old : uid('r');
    rmap.set(String(old), id);
    S.rooms.push({ id, name: String(name ?? '').trim().slice(0, 20) || '특별실', off: normalizeOff(off) });
    return id;
  };
  for (const r of Array.isArray(data.rooms) ? data.rooms : []) if (r && typeof r === 'object' && !rmap.has(String(r.id ?? ''))) addRoom(r.id ?? '', r.name, r.off);

  const tmap = new Map(); S.teachers = [];
  const used = new Array(NCOL).fill(0);
  for (const t of Array.isArray(data.teachers) ? data.teachers : []) {
    if (!t || typeof t !== 'object') continue;
    const old = String(t.id ?? ''); if (tmap.has(old)) continue;
    const id = idOk(t.id) ? t.id : uid('t'); tmap.set(old, id);
    const gr = Array.isArray(t.grades) ? t.grades : String(t.grades ?? '').match(/\d/g) || [];
    const days = Array.isArray(t.days) && t.days.length === ND ? t.days.map(Boolean) : [true, true, true, true, true];
    const row = {
      id, name: String(t.name ?? '').trim().slice(0, 20) || '이름 없음', kind: kc(t),
      subj: smap.get(String(t.subj)) ?? null,
      grades: [...new Set(gr.map(Number).filter(g => Number.isInteger(g) && g >= 1 && g <= G))].sort((a, b) => a - b),
      h: int(t.h, 0, MAXP, 1), color: int(t.color, 0, NCOL - 1, -1),
      room: rmap.get(String(t.room ?? '')) || '', cls: String(t.cls ?? '').replace(/[^\d,~\- ]/g, '').slice(0, 30),
      start: int(t.start, 0, 99, 0), sd: int(t.sd, 0, ND, 0), sp: int(t.sp, 0, MAXP, 0), dir: Number(t.dir) === -1 ? -1 : 1, maxDay: int(t.maxDay, 0, MAXP, 0),
      days: days.some(Boolean) ? days : [true, true, true, true, true],
      week: t.week === 'odd' || t.week === 'even' ? t.week : '',
      block: Number(t.block) === 1 ? 1 : Number(t.block) === -1 ? -1 : 0,
      pair: String(t.pair ?? '').trim().slice(0, 24),
      off: normalizeOff(t.off),
    };
    if (row.color >= 0) used[row.color]++;
    S.teachers.push(row);
  }
  for (const t of S.teachers) if (t.color < 0) { t.color = used.indexOf(Math.min(...used)); used[t.color]++; }
  // 예전 파일: '시설' 줄은 같은 이름의 특별실을 쓰는 것으로 옮긴다
  if (!(Number(data.v) >= 2)) for (const t of S.teachers) if (t.kind === 'fac' && !t.room) t.room = S.rooms.find(r => r.name === t.name)?.id || addRoom('', t.name);

  const cellKey = /^[1-6]-([1-9]|1\d|20)-[0-4]-[0-6]$/;
  S.fixed = {};
  for (const [k, v] of Object.entries(obj(data.fixed))) {
    if (!cellKey.test(k) || !v || typeof v !== 'object') continue;
    const s = v.s == null || v.s === '' ? null : smap.get(String(v.s));
    if (s === undefined) continue;
    const e = { s, t: s && v.t != null ? tmap.get(String(v.t)) || null : null, memo: String(v.memo ?? '').trim().slice(0, 30) };
    if (v.r !== undefined && v.r !== null) e.r = rmap.get(String(v.r)) || '';
    if (v.w === 'odd' || v.w === 'even') e.w = v.w;
    if (Array.isArray(v.co)) {
      const co = v.co.map(x => x && tmap.get(String(x.t)) ? { t: tmap.get(String(x.t)), r: rmap.get(String(x.r ?? '')) || '' } : null).filter(Boolean);
      if (co.length) e.co = co;
    }
    S.fixed[k] = e;
  }
  S.protect = {};
  for (const [k, v] of Object.entries(obj(data.protect))) if (cellKey.test(k) && v && typeof v === 'object')
    S.protect[k] = { lv: v.lv === 'hard' ? 'hard' : 'soft', memo: String(v.memo ?? '').trim().slice(0, 30) };
  // 지난 배치: 칸을 직접 고칠 때 나머지를 그대로 두기 위해 함께 저장한다
  S.hold = !!data.hold;
  const kept = {};
  const mapTok = tok => {
    if (!tok) return '';
    const [a, b] = tok.split('|'), sid = smap.get(a); if (!sid) return '';
    const tid = b ? tmap.get(b) : '';
    return tid ? sid + '|' + tid : sid;
  };
  for (const [k, v] of Object.entries(obj(data.base))) {
    if (!cellKey.test(k) || typeof v !== 'string') continue;
    if (v.includes(';')) {
      const [o, e] = v.split(';').map(mapTok);
      if (o || e) kept[k] = o + ';' + e;
    } else {
      const m = mapTok(v);
      if (m) kept[k] = m;
    }
  }
  if (Object.keys(kept).length) S.base = kept;
  // 외부 수업 넣기에서 쓴 이름(최근 것부터)
  S.stamps = [...new Set((Array.isArray(data.stamps) ? data.stamps : []).map(x => String(x ?? '').trim().slice(0, 12)).filter(Boolean))].slice(0, 8);
  // 비교용으로 저장해 둔 안: 이 도구의 상태를 JSON 글로 담는다
  S.alts = [];
  for (const a of Array.isArray(data.alts) ? data.alts.slice(0, 8) : []) if (a && typeof a.data === 'string' && a.data.length < 2e6)
    S.alts.push({ id: idOk(a.id) ? a.id : uid('a'), name: String(a.name ?? '').trim().slice(0, 20) || '안', at: Number(a.at) || 0, data: a.data });
  return S;
}

/* ---------- 줄(교사·강사·특별실 사용) 해석 ---------- */
// 담당 반 글자("1-3", "1,2,5")를 반 번호 모음으로. 비어 있으면 null(전체).
function parseCls(str) {
  const out = new Set();
  for (const part of String(str || '').split(/[,\s]+/)) {
    const m = part.match(/^(\d{1,2})(?:[-~](\d{1,2}))?$/); if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let c = Math.max(1, Math.min(a, b)); c <= Math.min(20, Math.max(a, b)); c++) out.add(c);
  }
  return out.size ? out : null;
}
function classesOf(S, t) {
  const only = parseCls(t.cls), out = [];
  for (const g of [...new Set(t.grades || [])].filter(g => g >= 1 && g <= G).sort((a, b) => a - b))
    for (let c = 1; c <= (S.classes[g - 1] || 0); c++) if (!only || only.has(c)) out.push([g, c]);
  return out;
}
const rowHours = (S, t) => classesOf(S, t).length * t.h * (t.week ? 0.5 : 1);
const roomOf = (S, id) => id ? (S.rooms || []).find(r => r.id === id) : undefined;
// 한 시간에 한 곳만 쓸 수 있는 것: 사람(이름이 같으면 같은 사람), 특별실
function resKeys(S, t, room) {
  const a = [], r = room !== undefined ? room : t ? t.room : '';
  if (t && kc(t) !== 'fac') a.push('p:' + String(t.name).trim());
  if (roomOf(S, r)) a.push('r:' + r); else if (t && kc(t) === 'fac') a.push('f:' + t.id);
  return a;
}
const eff = (S, sid, g) => Math.max(0, Math.round(((S.hours[sid]?.[g - 1] || 0) + (S.delta[sid]?.[g - 1] || 0)) * 2) / 2);
const slots = (S, g) => S.periods[g - 1].reduce((a, b) => a + b, 0);

/* ---------- 자동 배치 ---------- */
const ALLDAYS = [true, true, true, true, true];
// 답이 있는데도 겹치게 넣은 수업이 남으면, 그 줄을 앞에 두고 나머지 순서를 바꿔 다시 짠다(최대 20번). 가장 덜 겹친 안을 쓴다.
function generate(S0, fresh) {
  let best = generateOnce(S0, fresh);
  if (!best.miss) return best;
  const ts = S0.teachers || [], fail = new Set(best.missT);
  for (let k = 1; k < 20 && best.miss; k++) {
    const r = rng(k * 7919 + ts.length), rest = ts.filter(t => !fail.has(t.id)).map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const p = generateOnce({ ...S0, teachers: k % 2 ? [...ts.filter(t => fail.has(t.id)), ...rest] : ts.map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]) }, fresh);
    if (p.miss < best.miss) best = p;
    for (const id of p.missT) fail.add(id);
  }
  return best;
}

function generateOnce(S0, fresh) {
  // 빠진 항목이 있어도 돌아가도록 기본값을 채운 사본으로 계산한다
  const S = {
    ...S0, fixed: S0.fixed || {}, protect: S0.protect || {},
    rooms: (S0.rooms || []).map(r => ({ ...r, off: normalizeOff(r.off) })),
    lunch: S0.lunch || [4, 4, 4, 4, 4, 4],
    staggerLunch: !!S0.staggerLunch,
    teachers: (S0.teachers || []).map(t => ({
      ...t, name: String(t.name ?? ''), grades: Array.isArray(t.grades) ? t.grades : [],
      h: Math.max(0, Math.round(Number(t.h)) || 0),
      days: Array.isArray(t.days) && t.days.length === ND && t.days.some(Boolean) ? t.days : ALLDAYS,
      dir: Number(t.dir) === -1 ? -1 : 1, start: t.start | 0, sd: t.sd | 0, sp: t.sp | 0, maxDay: t.maxDay | 0,
      room: t.room || '', cls: t.cls || '',
      week: t.week === 'odd' || t.week === 'even' ? t.week : '',
      block: Number(t.block) === 1 ? 1 : Number(t.block) === -1 ? -1 : 0,
      pair: String(t.pair ?? '').trim(),
      off: normalizeOff(t.off),
    })),
  };
  const tl = dayTimeline(S), MP = tl.mp, NS = tl.ns;
  const gridW = { 1: {}, 2: {} }, cellUnitW = { 1: {}, 2: {} };
  const bad = new Set(), warn = [], notes = [], rows = {};
  const W = (m, n) => {
    let i = warn.indexOf(m);
    if (i < 0) { i = warn.push(m) - 1; notes[i] = { tids: [], keys: [] }; }
    if (n) for (const f of ['tids', 'keys']) if (n[f]) notes[i][f].push(...n[f]);
    return i;
  };
  const subjOf = new Map(S.subjects.map(s => [s.id, s])), rowOf = new Map(S.teachers.map(t => [t.id, t]));
  const roomOffMap = new Map(S.rooms.map(r => [r.id, new Set(r.off)]));
  const tOffMap = new Map(S.teachers.map(t => [t.id, new Set(t.off)]));
  const inRange = (g, c, d, p) => c >= 1 && c <= S.classes[g - 1] && p >= 0 && p < S.periods[g - 1][d];
  const prot = k => S.protect?.[k]?.lv || '';
  const base = !fresh && S.base && typeof S.base === 'object' ? S.base : null;

  // 자원 점유: 자원 → { 1(홀수주): Array(ND*NS), 2(짝수주): Array(ND*NS) }
  const occ = new Map();
  const occOf = r => { let o = occ.get(r); if (!o) occ.set(r, o = { 1: new Array(ND * NS), 2: new Array(ND * NS) }); return o; };
  const sdu = {};          // 학급·요일·과목 → 그날 들어간 덩어리 수(격주 0.5, 매주 1)
  const sdk = (g, c, d, s) => `${g}-${c}-${d}|${s}`;
  // 2부제 급식에서 사람(교사)은 같은 날 분할된 4교시(점심 전/후)를 둘 다 맡으면 점심을 못 먹으므로 한쪽만 허용한다
  const lunchHit = (r, wb, d, sIdx) => {
    if (r[0] !== 'p') return undefined;
    const p2 = tl.pairOf[sIdx];
    return p2 >= 0 ? occOf(r)[wb][d * NS + p2] : undefined;
  };
  const rowBlockedAt = (t, g, d, p, roomOverride) => {
    if (!t.days[d]) return true;
    const sl = tl.slotOf(g, p);
    if (isOff(tOffMap.get(t.id), d, sl)) return true;
    const rid = roomOverride !== undefined ? roomOverride : t.room;
    if (rid && isOff(roomOffMap.get(rid), d, sl)) return true;
    return false;
  };

  // 1. 직접 고정한 칸
  for (const [k, v] of Object.entries(S.fixed || {})) {
    const [g, c, d, p] = k.split('-').map(Number);
    if (!inRange(g, c, d, p) || (v.s && !subjOf.has(v.s))) continue;
    const t = v.s && v.t ? rowOf.get(v.t) : null;
    const res = v.s ? resKeys(S, t, v.r) : [];
    const room = res.find(r => r[0] === 'r');
    const entry = { s: v.s || null, t: t ? t.id : null, r: room ? room.slice(2) : '', memo: v.memo || '', m: 1 };
    if (Array.isArray(v.co) && v.co.length) entry.co = v.co.map(x => ({ ...x }));
    const wbs = wBits(v.w), sIdx = tl.slotOf(g, p).idx;
    for (const wb of wbs) {
      gridW[wb][k] = entry;
      for (const r of res) {
        const a = occOf(r)[wb], k2 = a[d * NS + sIdx], kL = lunchHit(r, wb, d, sIdx);
        if (k2) { bad.add(k); bad.add(k2); } else a[d * NS + sIdx] = k;
        if (kL) { bad.add(k); bad.add(kL); }
      }
      if (entry.co) for (const co of entry.co) {
        const ct = rowOf.get(co.t);
        for (const r of resKeys(S, ct, co.r)) {
          if (r[0] === 'r' && r === room) continue;
          const a = occOf(r)[wb], k2 = a[d * NS + sIdx];
          if (k2) { bad.add(k); bad.add(k2); } else a[d * NS + sIdx] = k;
        }
      }
    }
    if (v.s) sdu[sdk(g, c, d, v.s)] = (sdu[sdk(g, c, d, v.s)] || 0) + (wbs.length === 2 ? 1 : 0.5);
  }

  // 2. 전담 → 협력강사(단독) → 특별실 사용 순으로 계단식 배치 (동시 코티칭 pair 줄은 3.5단계에서 배치)
  const primaryOrder = ['jd', 'co', 'fac'].flatMap(kd => S.teachers.filter(t => !t.pair && kc(t) === kd));
  const pairedOrder = S.teachers.filter(t => !!t.pair);

  // 자원별 주당 필요 시간(홀/짝수주 각각)과 가용 슬롯 계산
  const demandW = new Map(), availW = new Map();
  const ensureDem = r => { let o = demandW.get(r); if (!o) demandW.set(r, o = { 1: 0, 2: 0 }); return o; };
  const ensureAv = r => { let o = availW.get(r); if (!o) availW.set(r, o = { 1: new Set(), 2: new Set() }); return o; };
  for (const t of primaryOrder) {
    if (!subjOf.has(t.subj)) continue;
    const cl = classesOf(S, t), wbs = wBits(t.week);
    for (const r of resKeys(S, t)) {
      const dm = ensureDem(r), av = ensureAv(r);
      for (const wb of wbs) dm[wb] += cl.length * t.h;
      for (const [g, c] of cl) for (let d = 0; d < ND; d++) {
        if (!t.days[d]) continue;
        for (let p = 0; p < S.periods[g - 1][d]; p++) {
          if (prot(key(g, c, d, p)) === 'hard' || rowBlockedAt(t, g, d, p)) continue;
          const sIdx = tl.slotOf(g, p).idx;
          for (const wb of wbs) av[wb].add(d * NS + sIdx);
        }
      }
    }
  }
  const dayMax = new Map();
  for (const t of [...primaryOrder, ...pairedOrder]) if (t.maxDay > 0) for (const r of resKeys(S, t)) if (r[0] === 'p') dayMax.set(r, Math.min(dayMax.get(r) || MP, t.maxDay));

  // 하루에 자원 r이 실제로 쓸 수 있는 최대 칸 수(2부제 사람은 분할된 4교시 쌍 중 1칸만 가능)
  const dayCapFromSet = (r, set, d) => {
    let n = 0; const seenPair = new Set();
    for (let s = 0; s < NS; s++) {
      if (!set || !set.has(d * NS + s)) continue;
      if (r[0] === 'p' && tl.pairOf[s] >= 0) {
        const pg = tl.slots[s].pairGroup;
        if (seenPair.has(pg)) continue;
        seenPair.add(pg);
      }
      n++;
    }
    return n;
  };
  const over = [];
  const rowsOfRes = r => primaryOrder.filter(t => subjOf.has(t.subj) && resKeys(S, t).includes(r));
  for (const [r, dm] of demandW) {
    const av = availW.get(r), lim = dayMax.get(r);
    const ts = rowsOfRes(r); if (!ts.length) continue;
    const name = r[0] === 'p' ? r.slice(2) : r[0] === 'r' ? roomOf(S, r.slice(2)).name : rowOf.get(r.slice(2)).name;
    // 홀수주·짝수주 중 더 빡빡한 주를 기준으로 초과 판정
    let worstOver = null, worstLim = null;
    for (const wb of [1, 2]) {
      const n = dm[wb]; if (!n) continue;
      const perD = DAYS.map((_, d) => dayCapFromSet(r, av?.[wb], d));
      const cap = perD.reduce((a, b) => a + b, 0);
      if (n > cap) {
        if (!worstOver || n - cap > worstOver.diff) worstOver = { wb, n, cap, diff: n - cap, perD };
      } else if (lim) {
        const perL = perD.map(m => Math.min(m, lim)), capL = perL.reduce((a, b) => a + b, 0);
        if (n > capL && (!worstLim || n - capL > worstLim.diff)) worstLim = { wb, n, capL, diff: n - capL, perL };
      }
    }
    if (worstOver) {
      const per = DAYS.map((dn, d) => worstOver.perD[d] ? dn + worstOver.perD[d] : '').filter(Boolean).join('·');
      const hrs = ts.map(t => `${classesOf(S, t).length}개 반 × ${t.h}시간${t.week ? '(' + wLabel(t.week) + ')' : ''}`).join(' + ');
      const i = W(`${name}: ${hrs} = 주 ${worstOver.n}시간인데, 수업할 수 있는 시간은 ${per || '0칸'} = ${worstOver.cap}칸이라 ${worstOver.diff}시간이 같은 시간에 겹칩니다.`, { tids: ts.map(t => t.id) });
      over.push({ i, r, ts, n: worstOver.n, cap: worstOver.cap });
    } else if (worstLim) {
      const per = DAYS.map((dn, d) => worstLim.perL[d] ? dn + worstLim.perL[d] : '').filter(Boolean).join('·');
      const i = W(`${name}: 주 ${worstLim.n}시간인데 하루 최대 ${lim}시간으로는 ${per} = ${worstLim.capL}칸까지만 들어가, ${worstLim.diff}시간은 하루 최대를 넘겨 넣습니다.`, { tids: ts.map(t => t.id) });
      over.push({ i, r, ts, n: worstLim.n, cap: worstLim.capL, lim: 1 });
    }
  }

  const placeRaw = (u, d, p) => {
    u.d = d; u.p = p;
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i), sIdx = tl.slotOf(u.g, p + i).idx;
      const entry = { s: u.t.subj, t: u.t.id, r: u.room };
      for (const wb of u.wbs) {
        gridW[wb][k] = entry; cellUnitW[wb][k] = u;
        for (const r of u.res) occOf(r)[wb][d * NS + sIdx] = k;
      }
    }
    const sk = sdk(u.g, u.c, d, u.t.subj); sdu[sk] = (sdu[sk] || 0) + u.wt;
  };
  const liftRaw = u => {
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, u.d, u.p + i), sIdx = tl.slotOf(u.g, u.p + i).idx;
      for (const wb of u.wbs) {
        delete gridW[wb][k]; delete cellUnitW[wb][k];
        for (const r of u.res) occOf(r)[wb][u.d * NS + sIdx] = undefined;
      }
    }
    sdu[sdk(u.g, u.c, u.d, u.t.subj)] -= u.wt; u.d = u.p = -1;
  };
  const log = [];
  const place = (u, d, p) => { placeRaw(u, d, p); log.push([u, d, p, 1]); };
  const lift = u => { log.push([u, u.d, u.p, 0]); liftRaw(u); };
  const rollback = mark => { while (log.length > mark) { const [u, d, p, on] = log.pop(); if (on) liftRaw(u); else placeRaw(u, d, p); } };

  // 주(홀/짝)별 하루 수업 수. 격주(1 또는 2)는 해당 주만, 매주는 두 주 중 큰 값.
  const dayCountW = (res, d, wb) => { const a = occOf(res)[wb]; let n = 0; for (let s = 0; s < NS; s++) if (a[d * NS + s]) n++; return n; };
  const dayCount = (res, d, wbs = [1, 2]) => Math.max(...wbs.map(wb => dayCountW(res, d, wb)));

  const fits = (u, d, p, soft, lunch) => {
    if (!u.t.days[d] || p + u.len > MP) return false;
    if (u.len === 2 && !lunch && p + 1 === S.lunch[u.g - 1]) return false;
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i);
      if (!inRange(u.g, u.c, d, p + i) || rowBlockedAt(u.t, u.g, d, p + i)) return false;
      const pr = prot(k); if (pr === 'hard' || (pr === 'soft' && !soft)) return false;
      const sIdx = tl.slotOf(u.g, p + i).idx;
      for (const wb of u.wbs) {
        if (gridW[wb][k]) return false;
        for (const r of u.res) {
          if (occOf(r)[wb][d * NS + sIdx]) return false;
          if (lunchHit(r, wb, d, sIdx)) return false;
        }
      }
    }
    for (const r of u.res) {
      const lim = dayMax.get(r);
      if (lim) for (const wb of u.wbs) if (dayCountW(r, d, wb) + u.len > lim) return false;
    }
    return (sdu[sdk(u.g, u.c, d, u.t.subj)] || 0) + 1e-6 < u.cap;
  };

  const blockers = (u, d, p, soft, lunch) => {
    if (!u.t.days[d] || p + u.len > MP) return null;
    if (u.len === 2 && !lunch && p + 1 === S.lunch[u.g - 1]) return null;
    const out = new Set();
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i);
      if (!inRange(u.g, u.c, d, p + i) || rowBlockedAt(u.t, u.g, d, p + i)) return null;
      const pr = prot(k); if (pr === 'hard' || (pr === 'soft' && !soft)) return null;
      const sIdx = tl.slotOf(u.g, p + i).idx;
      for (const wb of u.wbs) {
        if (gridW[wb][k]) { if (!cellUnitW[wb][k]) return null; out.add(cellUnitW[wb][k]); }
        for (const r of u.res) {
          const k2 = occOf(r)[wb][d * NS + sIdx];
          if (k2) { if (!cellUnitW[wb][k2]) return null; out.add(cellUnitW[wb][k2]); }
          const kL = lunchHit(r, wb, d, sIdx);
          if (kL) { if (!cellUnitW[wb][kL]) return null; out.add(cellUnitW[wb][kL]); }
        }
      }
    }
    let n = sdu[sdk(u.g, u.c, d, u.t.subj)] || 0;
    for (const b of out) if (b.g === u.g && b.c === u.c && b.d === d && b.t.subj === u.t.subj) n -= b.wt;
    if (n + 1e-6 >= u.cap) {
      let other = null;
      for (let q = 0; q < MP && !other; q++) for (const wb of u.wbs) {
        const b = cellUnitW[wb][key(u.g, u.c, d, q)];
        if (b && b.t.subj === u.t.subj && !out.has(b)) { other = b; break; }
      }
      if (!other || n - other.wt + 1e-6 >= u.cap) return null;
      out.add(other);
    }
    for (const r of u.res) {
      const lim = dayMax.get(r); if (!lim) continue;
      for (const wb of u.wbs) {
        let cnt = dayCountW(r, d, wb);
        for (const b of out) if (b.d === d && b.wbs.includes(wb) && b.res.includes(r)) cnt -= b.len;
        if (cnt + u.len <= lim) continue;
        let other = null;
        for (let s = 0; s < NS && !other; s++) {
          const k2 = occOf(r)[wb][d * NS + s], b = k2 && cellUnitW[wb][k2];
          if (b && !out.has(b)) other = b;
        }
        if (!other || cnt - other.len + u.len > lim) return null;
        out.add(other);
      }
    }
    return [...out];
  };

  const dayLoad = (g, c, d) => {
    let n = 0;
    for (let p = 0; p < MP; p++) {
      const k = key(g, c, d, p);
      if (gridW[1][k]?.t) n += 0.5;
      if (gridW[2][k]?.t) n += 0.5;
    }
    return n;
  };
  const gapsOf = (res, wbs) => {
    let n = 0;
    for (const wb of wbs) {
      const a = occOf(res)[wb];
      for (let d = 0; d < ND; d++) {
        let f = -1, l = -1, m = 0;
        for (let s = 0; s < NS; s++) if (a[d * NS + s]) { if (f < 0) f = s; l = s; m++; }
        if (m) n += l - f + 1 - m;
      }
    }
    return n / wbs.length;
  };

  const ctxs = [];
  for (const t of primaryOrder) {
    const info = rows[t.id] = { want: 0, placed: 0, seqOk: 0, seqAll: 0, perDay: [0, 0, 0, 0, 0], classes: 0 };
    const sj = subjOf.get(t.subj);
    if (!sj) { W(`${t.name}: 과목이 없어 배치하지 않았습니다. 설정에서 과목을 골라 주세요.`); continue; }
    const cl = classesOf(S, t), wbs = wBits(t.week), wt = t.week ? 0.5 : 1;
    info.want = cl.length * t.h * wt; info.classes = cl.length;
    if (!cl.length) { W(`${t.name}: 담당 학급이 없어 배치하지 않았습니다. 담당 학년과 학급 수를 확인하세요.`); continue; }
    if (!t.h) { W(`${t.name}: 학급당 시수가 0이라 배치하지 않았습니다.`); continue; }
    const have = {};
    for (const wb of wbs) for (const [k, v] of Object.entries(gridW[wb])) if (v.t === t.id) {
      const [g, c] = k.split('-'); have[g + '-' + c] = (have[g + '-' + c] || 0) + (wbs.length === 2 ? 0.5 : 1);
    }
    const res = resKeys(S, t), room = roomOf(S, t.room) ? t.room : '';
    const isBlock = t.block === 1 ? true : t.block === -1 ? false : !!sj.block;
    const perClass = cl.map(([g, c], idx) => {
      const rem = Math.max(0, Math.round(t.h - (have[g + '-' + c] || 0)));
      const lens = isBlock ? [...Array(rem >> 1).fill(2), ...(rem & 1 ? [1] : [])] : Array(rem).fill(1);
      const cap = Math.max(1, Math.ceil(Math.max(eff(S, t.subj, g), t.h * wt) / (isBlock ? 2 : 1) / ND));
      return lens.map(len => ({ t, g, c, idx, len, cap, res, room, wbs, wt, d: -1, p: -1 }));
    });
    const nd = t.days.filter(Boolean).length;
    const even = !(t.maxDay > 0) && kc(t) !== 'fac';
    const dmMax = Math.max(...wbs.map(wb => demandW.get(res[0])?.[wb] || 0));
    ctxs.push({
      t, n: cl.length, perClass, res, wbs, wt, units: perClass.flat(), rounds: Math.max(0, ...perClass.map(a => a.length)),
      even, cap: t.maxDay > 0 ? t.maxDay : even ? Math.max(1, Math.ceil(dmMax / nd)) : MP,
    });
  }

  // 한 가지 출발(시작 요일 off, 시작 반 s)로 순서대로 놓아 보고 점수를 매긴다. 점수가 낮을수록 좋다.
  // 원어민 등 동시 코티칭 대상 과목이면 같은 과목 다른 전담교사와 시간이 덜 겹치도록 분산한다.
  const pairedSubjs = new Set(pairedOrder.filter(p => p.pair === '@subj').map(p => p.subj));
  const pairedNames = new Set(pairedOrder.filter(p => p.pair && p.pair !== '@subj').map(p => p.pair));
  const isPairedHost = t => kc(t) !== 'fac' && (pairedSubjs.has(t.subj) || pairedNames.has(t.name.trim()));
  function hostBusyArr(t) {
    if (!pairedOrder.length || !isPairedHost(t)) return null;
    const arr = new Uint8Array(ND * NS);
    const myName = t.name.trim();
    for (const wb of [1, 2]) for (const [k, v] of Object.entries(gridW[wb])) {
      if (!v.t || v.s !== t.subj) continue;
      const ot = rowOf.get(v.t); if (!ot || ot.name.trim() === myName || kc(ot) === 'fac') continue;
      const [g, , d, p] = k.split('-').map(Number);
      arr[d * NS + tl.slotOf(g, p).idx]++;
    }
    return arr;
  }
  function tryVariant(x, off, s, hostBusy) {
    const { t, n, perClass, rounds, wbs } = x, q = [], mark = log.length, prim = x.res[0];
    for (let r = 0; r < rounds; r++) for (let i = 0; i < n; i++) {
      const a = perClass[((s + t.dir * i) % n + n) % n], j = r - (rounds - a.length);
      if (j >= 0 && a[j].d < 0) q.push(a[j]);
    }
    const days = []; for (let i = 0; i < ND; i++) { const d = (off + i) % ND; if (t.days[d]) days.push(d); }
    let cells = q.reduce((a, u) => a + u.len, 0), overCnt = 0, load = 0, pairBonus = 0, hostOverlap = 0;
    const p0 = t.sp >= 1 && t.sp <= MP ? t.sp - 1 : 0;
    const otherWb = wbs.length === 1 ? (wbs[0] === 1 ? 2 : 1) : 0;
    days.forEach((d, di) => {
      let cnt = dayCount(prim, d, wbs);
      const lim = x.even ? Math.min(x.cap, cnt + Math.ceil(cells / (days.length - di))) : x.cap;
      for (let sIdx = di ? 0 : tl.slots.findIndex(sl => sl.p >= p0); sIdx >= 0 && sIdx < NS && q.length && cnt < lim; sIdx++) {
        if (wbs.some(wb => occOf(prim)[wb][d * NS + sIdx])) continue;
        const sl = tl.slots[sIdx], p = sl.p;
        let pick = -1, lastIdx = -1;
        for (let i = 0; i < q.length; i++) {
          const u = q[i]; if (u.idx === lastIdx) continue; lastIdx = u.idx;
          if (tl.slotOf(u.g, p).idx !== sIdx) continue;
          if (cnt + u.len <= lim && fits(u, d, p, false, false)) { pick = i; break; }
        }
        if (pick < 0) continue;
        const u = q[pick]; load += dayLoad(u.g, u.c, d);
        if (otherWb && (gridW[otherWb][key(u.g, u.c, d, p)] || occOf(prim)[otherWb][d * NS + sIdx])) pairBonus += 2;
        if (hostBusy) hostOverlap += hostBusy[d * NS + sIdx];
        place(u, d, p); q.splice(pick, 1); cnt += u.len; cells -= u.len;
      }
    });
    for (const d of days) for (let sIdx = 0; sIdx < NS && q.length; sIdx++) {
      const sl = tl.slots[sIdx], p = sl.p;
      const i = q.findIndex(u => tl.slotOf(u.g, p).idx === sIdx && fits(u, d, p, false, false)); if (i < 0) continue;
      const u = q[i]; load += dayLoad(u.g, u.c, d);
      if (otherWb && (gridW[otherWb][key(u.g, u.c, d, p)] || occOf(prim)[otherWb][d * NS + sIdx])) pairBonus += 2;
      if (hostBusy) hostOverlap += hostBusy[d * NS + sIdx];
      place(u, d, p); q.splice(i, 1); overCnt += u.len;
    }
    const left = q.reduce((a, u) => a + u.len, 0);
    const done = x.units.filter(u => u.d >= 0).sort((a, b) => ((a.d - off + ND) % ND - (b.d - off + ND) % ND) || tl.slotOf(a.g, a.p).idx - tl.slotOf(b.g, b.p).idx);
    let breaks = 0, same = 0;
    for (let i = 1; i < done.length; i++) if (done[i].idx !== ((done[i - 1].idx + t.dir) % n + n) % n) breaks++;
    const seen = {}; for (const u of done) { const k = u.idx + '|' + u.p; if (seen[k]) same++; seen[k] = 1; }
    const score = left * 1000 + breaks * 7 + gapsOf(prim, wbs) * 3 + overCnt * 6 + hostOverlap * 4 + load + same - pairBonus + off * 0.01 + s * 0.001;
    const pos = x.units.map(u => [u.d, u.p]);
    rollback(mark);
    return { score, pos };
  }

  // 지난 배치가 있으면 그 자리를 먼저 되살린다.
  const kept = new Set();
  if (base) {
    const at = {};
    const addAt = (tok, g, c, d, p) => {
      const i = tok.indexOf('|'); if (i < 0) return;
      (at[tok.slice(i + 1) + '|' + g + '-' + c] ||= []).push([d, p]);
    };
    for (const [k, v] of Object.entries(base)) {
      const [g, c, d, p] = k.split('-').map(Number);
      if (v.includes(';')) { const [o, e] = v.split(';'); if (o) addAt(o, g, c, d, p); if (e) addAt(e, g, c, d, p); }
      else addAt(v, g, c, d, p);
    }
    for (const a of Object.values(at)) a.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (const x of ctxs) for (const u of x.units) {
      const a = at[x.t.id + '|' + u.g + '-' + u.c]; if (!a) continue;
      for (const [d, p] of a) if (fits(u, d, p, false, true)) { placeRaw(u, d, p); kept.add(x); break; }
    }
  }
  for (const x of ctxs) {
    if (kept.has(x)) continue;
    const n = x.n, pinned = x.t.start >= 1 && x.t.start <= n, dpin = x.t.sd >= 1 && x.t.sd <= ND, step = n > 24 ? 2 : 1;
    const hostBusy = hostBusyArr(x.t);
    let best = null;
    for (let off = dpin ? x.t.sd - 1 : 0; off < ND; off++) {
      for (let s = pinned ? x.t.start - 1 : 0; s < n; s += step) {
        const r = tryVariant(x, off, s, hostBusy);
        if (!best || r.score < best.score) { best = r; best.off = off; best.s = s; }
        if (pinned) break;
      }
      if (dpin) break;
    }
    rows[x.t.id].off = best.off; rows[x.t.id].s = best.s;
    x.units.forEach((u, i) => { if (u.d < 0 && best.pos[i][0] >= 0) placeRaw(u, best.pos[i][0], best.pos[i][1]); });
  }

  // 3. 못 넣은 수업은 다른 수업을 비켜 가며 자리를 찾는다
  let budget = 0;
  const cost = (u, d, p) => {
    let n = dayLoad(u.g, u.c, d);
    const otherWb = u.wbs.length === 1 ? (u.wbs[0] === 1 ? 2 : 1) : 0;
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i);
      if (prot(k) === 'soft') n += 50;
      if (otherWb && gridW[otherWb][k]) n -= 3;
    }
    const sIdx = tl.slotOf(u.g, p).idx;
    const a = occOf(u.res[0])[u.wbs[0]];
    const near = (sIdx > 0 && a[d * NS + sIdx - 1]) || (sIdx + u.len < NS && a[d * NS + sIdx + u.len]);
    return n + (near ? 0 : 2);
  };
  function settle(u, depth, soft, lunch, seen) {
    const cands = [];
    for (let d = 0; d < ND; d++) for (let p = 0; p + u.len <= MP; p++) {
      if (--budget < 0) return false;
      const b = blockers(u, d, p, soft, lunch);
      if (!b || (b.length && (!depth || b.length > 3))) continue;
      cands.push({ d, p, b, w: b.length * 100 + cost(u, d, p) });
    }
    cands.sort((a, b) => a.w - b.w);
    for (const cd of cands) {
      if (cd.b.length) { const sk = `${u.t.id}|${u.g}-${u.c}|${cd.d}-${cd.p}`; if (seen.has(sk)) continue; seen.add(sk); }
      const mark = log.length;
      for (const b of cd.b) lift(b);
      let ok = fits(u, cd.d, cd.p, soft, lunch);
      if (ok) { place(u, cd.d, cd.p); for (const b of cd.b) if (!settle(b, depth - 1, soft, lunch, seen)) { ok = false; break; } }
      if (ok) return true;
      rollback(mark);
    }
    return false;
  }
  const freeOf = (res, wbs) => Math.min(...wbs.map(wb => { let n = 0; const a = occOf(res)[wb]; for (let i = 0; i < ND * NS; i++) if (!a[i]) n++; return n; }));
  const repair = (pending, lunch) => {
    for (const [depth, soft] of [[0, false], [1, false], [2, false], [3, false], [4, false], [0, true], [1, true], [2, true], [3, true], [4, true]])
      for (const u of pending) if (u.d < 0 && u.res.every(r => freeOf(r, u.wbs) >= u.len)) { budget = 60000; log.length = 0; settle(u, depth, soft, lunch, new Set()); }
  };
  const all = ctxs.flatMap(x => x.units);
  repair(all.filter(u => u.d < 0), false);
  const blocks = all.filter(u => u.d < 0 && u.len === 2);
  if (blocks.length) {
    repair(blocks, true);
    const halves = [];
    for (const u of blocks) if (u.d < 0) { u.dead = true; for (let i = 0; i < 2; i++) { const h = { ...u, len: 1, dead: false, split: true }; halves.push(h); all.push(h); } }
    if (halves.length) repair(halves, false);
  }
  const live = all.filter(u => !u.dead);
  const splitRows = new Set(live.filter(u => u.split && u.d >= 0).map(u => u.t));
  for (const t of splitRows) W(`${t.name}: 2시간 연속으로 넣을 자리가 모자라 일부 학급은 한 시간씩 나눠 넣었습니다.`);
  for (const u of live) if (u.d >= 0) for (let i = 0; i < u.len; i++) {
    const k = key(u.g, u.c, u.d, u.p + i);
    if (prot(k) === 'soft') W(`${u.g}학년 ${u.c}반 ${DAYS[u.d]}요일 ${u.p + i + 1}교시: 다른 자리가 없어 비워 둘 시간에 ${u.t.name} 수업이 들어갔습니다.`);
  }

  // 끝내 자리가 없는 수업도 빼지 않고 덜 겹치는 빈 칸에 넣는다(빨간 테두리)
  const forced = [];
  const cellsOfU = u => Array.from({ length: u.len }, (_, i) => key(u.g, u.c, u.d, u.p + i));
  for (const u of live) if (u.d < 0) {
    let best = null;
    for (let d = 0; d < ND; d++) if (u.t.days[d]) for (let p = 0; p + u.len <= MP; p++) {
      let ok = true, w = 0;
      for (let i = 0; i < u.len; i++) {
        const k = key(u.g, u.c, d, p + i);
        if (!inRange(u.g, u.c, d, p + i) || prot(k) === 'hard' || rowBlockedAt(u.t, u.g, d, p + i)) { ok = false; break; }
        if (u.wbs.some(wb => gridW[wb][k])) { ok = false; break; }
        if (prot(k) === 'soft') w += 50;
        const sIdx = tl.slotOf(u.g, p + i).idx;
        for (const wb of u.wbs) for (const r of u.res) {
          if (occOf(r)[wb][d * NS + sIdx]) w += 100;
          if (lunchHit(r, wb, d, sIdx)) w += 100;
        }
      }
      if (!ok) continue;
      if ((sdu[sdk(u.g, u.c, d, u.t.subj)] || 0) + 1e-6 >= u.cap) w += 20;
      for (const r of u.res) { const lim = dayMax.get(r); if (lim && dayCount(r, d, u.wbs) + u.len > lim) w += 30; }
      w += dayLoad(u.g, u.c, d);
      if (!best || w < best.w) best = { d, p, w };
    }
    if (!best) continue;
    u.d = best.d; u.p = best.p; u.hit = []; forced.push(u);
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, u.d, u.p + i), sIdx = tl.slotOf(u.g, u.p + i).idx;
      const entry = { s: u.t.subj, t: u.t.id, r: u.room, f: 1 };
      for (const wb of u.wbs) {
        gridW[wb][k] = entry; cellUnitW[wb][k] = u;
        for (const r of u.res) {
          const a = occOf(r)[wb], k2 = a[u.d * NS + sIdx], kL = lunchHit(r, wb, u.d, sIdx);
          if (k2) { bad.add(k); bad.add(k2); u.hit.push(k, k2); } else a[u.d * NS + sIdx] = k;
          if (kL) { bad.add(k); bad.add(kL); u.hit.push(k, kL); }
        }
      }
    }
    if (!u.hit.length) for (const k of cellsOfU(u)) for (const wb of u.wbs) if (gridW[wb][k]) gridW[wb][k].f = 2;
    const sk = sdk(u.g, u.c, u.d, u.t.subj); sdu[sk] = (sdu[sk] || 0) + u.wt;
  }
  const unplaced = live.filter(u => u.d < 0);
  for (const x of ctxs) {
    const fm = forced.filter(u => u.t === x.t), um = unplaced.filter(u => u.t === x.t);
    const who = a => { const w = [...new Set(a.map(u => `${u.g}-${u.c}`))]; return w.slice(0, 6).join(', ') + (w.length > 6 ? ' 등 ' + w.length + '개 반' : ''); };
    const fh = fm.filter(u => u.hit.length), fd = fm.filter(u => !u.hit.length);
    if (fh.length && !over.some(o => o.ts.includes(x.t))) W(`${x.t.name}: ${fmtH(fh.reduce((a, u) => a + u.len * u.wt, 0))}시간은 빈 시간이 없어 다른 반 수업과 같은 시간에 겹치게 넣었습니다(${who(fh)}). 빨간 테두리 칸입니다.`,
      { tids: [x.t.id], keys: fh.flatMap(u => [...cellsOfU(u), ...u.hit]) });
    if (fd.length && !over.some(o => o.ts.includes(x.t))) W(`${x.t.name}: ${fmtH(fd.reduce((a, u) => a + u.len * u.wt, 0))}시간은 자리가 없어 하루 최대 시간을 넘겨 넣었습니다(${who(fd)}).`,
      { tids: [x.t.id], keys: fd.flatMap(u => cellsOfU(u)) });
    if (um.length) W(`${x.t.name}: ${fmtH(um.reduce((a, u) => a + u.len * u.wt, 0))}시간은 그 반에 빈 칸이 없어 넣지 못했습니다(${who(um)}). 남은 칸이 고정 칸·비워 둘 시간·불가 시간뿐입니다.`, { tids: [x.t.id] });
  }
  for (const o of over) {
    const fm = forced.filter(u => o.ts.includes(u.t));
    notes[o.i].keys.push(...fm.flatMap(u => [...cellsOfU(u), ...u.hit]));
    if (fm.length) warn[o.i] += o.lim ? ` 하루 최대를 넘긴 칸: ${[...new Set(fm.map(u => u.g + '-' + u.c + ' ' + DAYS[u.d] + ' ' + (u.p + 1) + '교시'))].join(', ')}.` : ` 겹치게 넣은 칸(${[...new Set(fm.map(u => u.g + '-' + u.c + ' ' + DAYS[u.d] + ' ' + (u.p + 1) + '교시'))].join(', ')})은 빨간 테두리로 보입니다.`;
  }

  // 3.5. 동시 코티칭(전담 + 원어민 등) 배치: 이미 배치된 짝 수업 칸에 함께 넣는다(과목 시수를 늘리지 않는다)
  const pairUnitsAll = [];
  const pairUnitAt = { 1: new Map(), 2: new Map() }; // resource|slot -> pairUnit (for swap repair among paired units)
  for (const t of pairedOrder) {
    const info = rows[t.id] = { want: 0, placed: 0, seqOk: 0, seqAll: 0, perDay: [0, 0, 0, 0, 0], classes: 0 };
    const sj = subjOf.get(t.subj);
    if (!sj) { W(`${t.name}: 과목이 없어 배치하지 않았습니다.`); continue; }
    const cl = classesOf(S, t), wbs = wBits(t.week), wt = t.week ? 0.5 : 1;
    info.want = cl.length * t.h * wt; info.classes = cl.length;
    if (!cl.length) { W(`${t.name}: 담당 학급이 없어 배치하지 않았습니다.`); continue; }
    if (!t.h) { W(`${t.name}: 학급당 시수가 0이라 배치하지 않았습니다.`); continue; }
    const res = resKeys(S, t), room = roomOf(S, t.room) ? t.room : '';
    const matchesEntry = e => {
      if (!e || !e.t) return false;
      const pt = rowOf.get(e.t); if (!pt) return false;
      if (t.pair === '@subj') return e.s === t.subj && kc(pt) !== 'fac';
      return pt.name.trim() === t.pair;
    };
    const matchSlots = (g, c) => {
      const out = [];
      for (let d = 0; d < ND; d++) for (let p = 0; p < S.periods[g - 1][d]; p++) {
        const k = key(g, c, d, p);
        if (wbs.every(wb => matchesEntry(gridW[wb][k]))) out.push([d, p]);
      }
      return out;
    };
    const attach = (pu, d, p, forcedHit) => {
      pu.d = d; pu.p = p;
      const k = key(pu.g, pu.c, d, p), sIdx = tl.slotOf(pu.g, p).idx;
      const hit = [];
      for (const wb of pu.wbs) {
        const e = gridW[wb][k];
        const coObj = { t: pu.t.id, r: pu.room };
        if (forcedHit) coObj.f = 1;
        // e가 gridW[1]과 gridW[2]에 같은 참조일 수 있으므로, 격주 코티칭이면 사본을 분리하고 매주 코티칭이면 중복 추가하지 않는다
        if (pu.wbs.length === 1 && gridW[1][k] === gridW[2][k]) gridW[wb][k] = { ...e, co: e.co ? e.co.map(x => ({ ...x })) : [] };
        const coList = (gridW[wb][k].co ||= []);
        if (!coList.some(x => x.t === pu.t.id)) coList.push(coObj);
        for (const r of pu.res) {
          if (r[0] === 'r' && r.slice(2) === gridW[wb][k].r) continue; // 이미 주 수업이 같은 특별실 사용 중
          const a = occOf(r)[wb], k2 = a[d * NS + sIdx], kL = lunchHit(r, wb, d, sIdx);
          if (k2) { bad.add(k); bad.add(k2); hit.push(k, k2); } else { a[d * NS + sIdx] = k; pairUnitAt[wb].set(r + '|' + (d * NS + sIdx), pu); }
          if (kL) { bad.add(k); bad.add(kL); hit.push(k, kL); }
        }
      }
      pu.hit = hit;
    };
    const detach = pu => {
      const k = key(pu.g, pu.c, pu.d, pu.p), sIdx = tl.slotOf(pu.g, pu.p).idx;
      for (const wb of pu.wbs) {
        const e = gridW[wb][k];
        if (e?.co) { const idx = e.co.findIndex(x => x.t === pu.t.id); if (idx >= 0) e.co.splice(idx, 1); if (!e.co.length) delete e.co; }
        for (const r of pu.res) {
          if (r[0] === 'r' && r.slice(2) === e?.r) continue;
          const slotKey = r + '|' + (pu.d * NS + sIdx);
          if (pairUnitAt[wb].get(slotKey) === pu) { occOf(r)[wb][pu.d * NS + sIdx] = undefined; pairUnitAt[wb].delete(slotKey); }
        }
      }
      pu.d = pu.p = -1;
    };
    const fitsPair = (pu, d, p) => {
      if (rowBlockedAt(pu.t, pu.g, d, p)) return false;
      const k = key(pu.g, pu.c, d, p), sIdx = tl.slotOf(pu.g, p).idx;
      for (const wb of pu.wbs) {
        const e = gridW[wb][k];
        if (!matchesEntry(e)) return false;
        if (e.co && e.co.some(x => x.t === pu.t.id)) return false;
        for (const r of pu.res) {
          if (r[0] === 'r' && r.slice(2) === e.r) continue;
          if (occOf(r)[wb][d * NS + sIdx] || lunchHit(r, wb, d, sIdx)) return false;
        }
      }
      for (const r of pu.res) {
        const lim = dayMax.get(r);
        if (lim) for (const wb of pu.wbs) if (dayCountW(r, d, wb) + 1 > lim) return false;
      }
      return true;
    };
    const pairBlockers = (pu, d, p) => {
      if (rowBlockedAt(pu.t, pu.g, d, p)) return null;
      const k = key(pu.g, pu.c, d, p), sIdx = tl.slotOf(pu.g, p).idx;
      const out = new Set();
      for (const wb of pu.wbs) {
        const e = gridW[wb][k];
        if (!matchesEntry(e) || (e.co && e.co.some(x => x.t === pu.t.id))) return null;
        for (const r of pu.res) {
          if (r[0] === 'r' && r.slice(2) === e.r) continue;
          const k2 = occOf(r)[wb][d * NS + sIdx];
          if (k2) { const b = pairUnitAt[wb].get(r + '|' + (d * NS + sIdx)); if (!b) return null; out.add(b); }
          const kL = lunchHit(r, wb, d, sIdx);
          if (kL) { const b = pairUnitAt[wb].get(r + '|' + (d * NS + tl.pairOf[sIdx])); if (!b) return null; out.add(b); }
        }
      }
      return [...out];
    };
    const settlePair = (pu, depth, seen) => {
      for (const [d, p] of pu.cands) {
        if (fitsPair(pu, d, p)) { attach(pu, d, p, false); return true; }
      }
      if (!depth) return false;
      for (const [d, p] of pu.cands) {
        const bs = pairBlockers(pu, d, p);
        if (!bs || !bs.length || bs.length > 2) continue;
        const sk = `${pu.t.id}|${pu.g}-${pu.c}|${d}-${p}`; if (seen.has(sk)) continue; seen.add(sk);
        const saved = bs.map(b => [b, b.d, b.p]);
        for (const b of bs) detach(b);
        let ok = fitsPair(pu, d, p);
        if (ok) {
          attach(pu, d, p, false);
          for (const b of bs) if (!settlePair(b, depth - 1, seen)) { ok = false; break; }
        }
        if (ok) return true;
        if (pu.d >= 0) detach(pu);
        for (const [b, bd, bp] of saved) if (b.d < 0) attach(b, bd, bp, false);
      }
      return false;
    };
    // 주 수업 하나를 빈 시간으로 옮겨 동시 코티칭 자리를 만든다(원어민과 여러 전담이 같은 시간에 몰렸을 때)
    const shiftHostFor = pu => {
      for (const [d0, p0] of pu.cands) {
        const k0 = key(pu.g, pu.c, d0, p0);
        const hostU = pu.wbs.every(wb => cellUnitW[wb][k0] && cellUnitW[wb][k0] === cellUnitW[pu.wbs[0]][k0]) ? cellUnitW[pu.wbs[0]][k0] : null;
        if (!hostU || hostU.len !== 1 || gridW[pu.wbs[0]][k0]?.co?.length) continue;
        liftRaw(hostU);
        let movedTo = null;
        for (let d2 = 0; d2 < ND && !movedTo; d2++) for (let p2 = 0; p2 < S.periods[pu.g - 1][d2] && !movedTo; p2++) {
          if (d2 === d0 && p2 === p0) continue;
          if (!fits(hostU, d2, p2, false, false)) continue;
          placeRaw(hostU, d2, p2);
          if (fitsPair(pu, d2, p2)) movedTo = [d2, p2];
          else liftRaw(hostU);
        }
        if (movedTo) {
          pu.cands = matchSlots(pu.g, pu.c);
          attach(pu, movedTo[0], movedTo[1], false);
          return true;
        }
        placeRaw(hostU, d0, p0);
      }
      return false;
    };
    const missing = [], forcedP = [];
    for (const [g, c] of cl) {
      const cands = matchSlots(g, c);
      let placedHere = 0;
      for (let i = 0; i < t.h; i++) {
        const pu = { t, g, c, wbs, wt, res, room, cands, d: -1, p: -1, hit: [] };
        pairUnitsAll.push(pu);
        if (settlePair(pu, 0, new Set()) || settlePair(pu, 1, new Set()) || settlePair(pu, 2, new Set()) || settlePair(pu, 4, new Set()) || settlePair(pu, 8, new Set()) || shiftHostFor(pu)) {
          placedHere++; continue;
        }
        // 강제 배치: 매칭되는 주 수업 칸 중 이미 자신이 들어가 있지 않은 칸에 넣기
        const availCands = matchSlots(g, c).filter(([d, p]) => !rowBlockedAt(t, g, d, p) && wbs.every(wb => !(gridW[wb][key(g, c, d, p)]?.co || []).some(x => x.t === t.id)));
        if (availCands.length) {
          attach(pu, availCands[0][0], availCands[0][1], true);
          forcedP.push(pu); placedHere++;
        } else missing.push(`${g}-${c}`);
      }
    }
    if (missing.length) W(`${t.name}: 함께 들어갈 ${t.pair === '@subj' ? sj.name + ' 전담' : t.pair} 수업이 모자라 ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ' 등 ' + missing.length + '건' : ''}을 넣지 못했습니다.`, { tids: [t.id] });
    if (forcedP.length) W(`${t.name}: ${fmtH(forcedP.length * wt)}시간은 시간이 겹쳐 빨간 테두리로 표시했습니다(${[...new Set(forcedP.map(u => `${u.g}-${u.c}`))].slice(0, 6).join(', ')}).`, { tids: [t.id], keys: forcedP.flatMap(u => [key(u.g, u.c, u.d, u.p), ...u.hit]) });
  }

  // 4. 담임 수업으로 나머지 채우기 (0.5시간 반단위 지원)
  const spare = [], extBy = {};
  for (const [k, v] of Object.entries(S.fixed || {})) if (!v.s && v.memo) { const [g, c] = k.split('-'); extBy[g + '-' + c] = (extBy[g + '-' + c] || 0) + 1; }
  for (let g = 1; g <= G; g++) {
    const nc = S.classes[g - 1]; if (!nc) { spare.push(null); continue; }
    const sum = Math.round(S.subjects.reduce((a, s) => a + eff(S, s.id, g), 0) * 2) / 2, cap = slots(S, g);
    if (sum > cap + 1e-6) W(`${g}학년: 편성 시수 합계(${fmtH(sum)})가 주당 칸 수(${cap})보다 ${fmtH(sum - cap)}시간 많아, 넘는 시간은 넣을 칸이 없습니다.`);
    const shortBy = new Map(), splitBy = new Map(); let lo = Infinity, hi = -Infinity;
    for (let c = 1; c <= nc; c++) {
      const rnd = rng(g * 1000 + c);
      // 완전히 빈 칸과 반쪽(홀/짝 한쪽만 빈) 칸을 구분
      const freeFull = DAYS.map((_, d) => {
        const a = [];
        for (let p = 0; p < S.periods[g - 1][d]; p++) { const k = key(g, c, d, p); if (!gridW[1][k] && !gridW[2][k]) a.push(p); }
        return a;
      });
      const freeHalf = []; // { d, p, wb }
      for (let d = 0; d < ND; d++) for (let p = 0; p < S.periods[g - 1][d]; p++) {
        const k = key(g, c, d, p), o = gridW[1][k], e = gridW[2][k];
        if (!o && e) freeHalf.push({ d, p, wb: 1 });
        else if (o && !e) freeHalf.push({ d, p, wb: 2 });
      }
      const need = []; // n2 = 필요한 반시간(0.5시간) 단위 개수
      for (const s of S.subjects) {
        const e2 = Math.round(eff(S, s.id, g) * 2), dc = [0, 0, 0, 0, 0], pc = new Array(MP).fill(0); let have2 = 0;
        for (let d = 0; d < ND; d++) for (let p = 0; p < MP; p++) {
          const k = key(g, c, d, p);
          if (gridW[1][k]?.s === s.id) { have2++; dc[d] += 0.5; pc[p] += 0.5; }
          if (gridW[2][k]?.s === s.id) { have2++; dc[d] += 0.5; pc[p] += 0.5; }
        }
        if (have2 > e2) W(`${g}학년 ${s.name}: 전담·강사·고정 칸에 들어간 시수(${fmtH(have2 / 2)})가 편성 시수(${fmtH(e2 / 2)})보다 많습니다. '설정 > 주당 시수'에서 ${g}학년 ${s.name} 시수를 확인해 주세요.`);
        else if (e2 > have2) need.push({ s, n2: e2 - have2, dc, pc });
      }
      if (base) for (let d = 0; d < ND; d++) for (const p of [...freeFull[d]]) {
        const v = base[key(g, c, d, p)]; if (!v || v.includes('|') || v.includes(';')) continue;
        const it = need.find(x => x.s.id === v && x.n2 >= 2); if (!it) continue;
        const entry = { s: v }; gridW[1][key(g, c, d, p)] = gridW[2][key(g, c, d, p)] = entry;
        freeFull[d].splice(freeFull[d].indexOf(p), 1); it.n2 -= 2; it.dc[d]++; it.pc[p]++;
      }
      // 반쪽만 빈 칸에 0.5시간 남은 과목(우선) 또는 일반 과목 반시간을 먼저 채운다
      for (const hf of freeHalf) {
        let it = need.find(x => x.n2 % 2 === 1 && x.n2 > 0) || need.find(x => x.n2 > 0);
        if (!it) break;
        gridW[hf.wb][key(g, c, hf.d, hf.p)] = { s: it.s.id };
        it.n2--; it.dc[hf.d] += 0.5; it.pc[hf.p] += 0.5;
      }
      // 남는 칸(여유)은 하루의 끝 교시부터, 요일에 고르게 둔다
      const needCells = Math.ceil(need.reduce((a, x) => a + x.n2, 0) / 2);
      let extra = freeFull.reduce((a, f) => a + f.length, 0) - needCells;
      const keptD = [0, 0, 0, 0, 0];
      while (extra > 0) {
        let bd = -1, bs = -Infinity;
        for (let d = 0; d < ND; d++) {
          const f = freeFull[d]; if (!f.length) continue;
          let end = true; for (let p = f[f.length - 1] + 1; p < S.periods[g - 1][d]; p++) if (gridW[1][key(g, c, d, p)] || gridW[2][key(g, c, d, p)]) { end = false; break; }
          const sc = (end ? 1000 : 0) - keptD[d] * 10 + f.length + rnd() * 0.9;
          if (sc > bs) { bs = sc; bd = d; }
        }
        if (bd < 0) break;
        freeFull[bd].pop(); keptD[bd]++; extra--;
      }
      need.sort((a, b) => (b.s.block ? 1 : 0) - (a.s.block ? 1 : 0) || b.n2 - a.n2);
      const short = []; let shortN = 0;
      for (const it of need) {
        while (it.n2 >= 2) {
          if (it.s.block && it.n2 >= 4) {
            let b = null;
            for (let d = 0; d < ND; d++) for (let j = 0; j + 1 < freeFull[d].length; j++) {
              const p = freeFull[d][j]; if (freeFull[d][j + 1] !== p + 1) continue;
              const sc = it.dc[d] * 100 + (p + 1 === S.lunch[g - 1] ? 40 : 0) - freeFull[d].length * 2 + rnd() * 1.9;
              if (!b || sc < b.sc) b = { d, p, sc };
            }
            if (b) {
              for (const p of [b.p, b.p + 1]) {
                const entry = { s: it.s.id };
                gridW[1][key(g, c, b.d, p)] = gridW[2][key(g, c, b.d, p)] = entry;
                freeFull[b.d].splice(freeFull[b.d].indexOf(p), 1); it.pc[p]++;
              }
              it.dc[b.d] += 2; it.n2 -= 4; continue;
            }
            splitBy.set(it.s.name, (splitBy.get(it.s.name) || 0) + 1);
          }
          let bd = -1, bs = Infinity;
          for (let d = 0; d < ND; d++) {
            if (!freeFull[d].length) continue;
            const sc = it.dc[d] * 100 - freeFull[d].length + rnd() * 0.9;
            if (sc < bs) { bs = sc; bd = d; }
          }
          if (bd < 0) { short.push(`${it.s.name} ${fmtH(it.n2 / 2)}`); shortN += it.n2 / 2; break; }
          let bp = -1; bs = Infinity;
          for (const p of freeFull[bd]) { const sc = it.pc[p] * 10 + rnd() * 9; if (sc < bs) { bs = sc; bp = p; } }
          const entry = { s: it.s.id };
          gridW[1][key(g, c, bd, bp)] = gridW[2][key(g, c, bd, bp)] = entry;
          freeFull[bd].splice(freeFull[bd].indexOf(bp), 1);
          it.dc[bd]++; it.pc[bp]++; it.n2 -= 2;
        }
      }
      // 0.5시간씩 남은 과목들은 두 개씩 짝지어 홀/짝수주로 한 칸에 넣는다
      const remHalves = need.filter(it => it.n2 === 1);
      for (let i = 0; i < remHalves.length; i += 2) {
        const a = remHalves[i], b = remHalves[i + 1];
        let bd = -1, bs = Infinity;
        for (let d = 0; d < ND; d++) if (freeFull[d].length) { const sc = a.dc[d] * 100 - freeFull[d].length + rnd(); if (sc < bs) { bs = sc; bd = d; } }
        if (bd < 0) {
          short.push(`${a.s.name} 0.5`); shortN += 0.5;
          if (b) { short.push(`${b.s.name} 0.5`); shortN += 0.5; }
          continue;
        }
        const bp = freeFull[bd].pop();
        gridW[1][key(g, c, bd, bp)] = { s: a.s.id }; a.n2--;
        if (b) { gridW[2][key(g, c, bd, bp)] = { s: b.s.id }; b.n2--; }
      }
      if (short.length && shortN > (extBy[g + '-' + c] || 0)) { const txt = short.join(', '); shortBy.set(txt, [...(shortBy.get(txt) || []), c]); }
      let empty = 0;
      for (let d = 0; d < ND; d++) for (let p = 0; p < S.periods[g - 1][d]; p++) {
        const k = key(g, c, d, p), o = gridW[1][k], e = gridW[2][k];
        if (!o?.s) empty += 0.5;
        if (!e?.s) empty += 0.5;
      }
      lo = Math.min(lo, empty); hi = Math.max(hi, empty);
    }
    for (const [txt, cs] of shortBy) {
      if (sum > cap + 1e-6 && cs.length === nc) continue;
      W(`${g}학년 ${cs.length === nc ? '전체' : cs.join('·') + '반'}: 칸이 모자라 ${txt}시간이 들어가지 못했습니다. 그 반의 칸이 직접 고친 칸·비워 둘 시간·전담 수업으로 이미 찼습니다.`);
    }
    for (const [name, n] of splitBy) W(`${g}학년 ${name}: ${n}개 반은 2시간 연속으로 넣을 자리가 없어 나눠 넣었습니다.`);
    spare.push({ lo, hi, plan: Math.round((cap - sum) * 2) / 2 });
  }

  // gridW[1], gridW[2]를 최종 grid로 합친다
  const sameCo = (a, b) => {
    const la = a?.length || 0, lb = b?.length || 0;
    if (la !== lb) return false;
    for (let i = 0; i < la; i++) if (a[i].t !== b[i].t || a[i].r !== b[i].r || !!a[i].f !== !!b[i].f) return false;
    return true;
  };
  const sameEntry = (o, e) => o === e || (!!o && !!e && o.s === e.s && o.t === e.t && (o.r || '') === (e.r || '') && (o.memo || '') === (e.memo || '') && !!o.m === !!e.m && (o.f || 0) === (e.f || 0) && sameCo(o.co, e.co));
  const grid = {};
  const allKeys = new Set([...Object.keys(gridW[1]), ...Object.keys(gridW[2])]);
  for (const k of allKeys) {
    const o = gridW[1][k] || null, e = gridW[2][k] || null;
    if (o && e && sameEntry(o, e)) grid[k] = o;
    else if (o || e) grid[k] = { split: true, odd: o, even: e, s: (o || e)?.s || null, t: (o || e)?.t || null };
  }

  // 5. 줄별 요약(배치 수, 요일별 수업 수, 순서대로 이어진 비율)
  const cellsBy = {}, forcedBy = {};
  const recordRowCell = (tid, g, c, d, p, wt, isF) => {
    (cellsBy[tid] ||= []).push([g, c, d, p, wt]);
    if (isF) forcedBy[tid] = (forcedBy[tid] || 0) + wt;
  };
  for (const [k, v] of Object.entries(grid)) {
    const [g, c, d, p] = k.split('-').map(Number);
    for (const part of cellParts(v)) {
      const wt = part.w ? 0.5 : 1;
      if (part.t) recordRowCell(part.t, g, c, d, p, wt, part.f === 1);
      if (part.co) for (const co of part.co) recordRowCell(co.t, g, c, d, p, wt, co.f === 1);
    }
  }
  for (const t of S.teachers) {
    const info = rows[t.id], cs = cellsBy[t.id] || []; if (!info) continue;
    info.placed = Math.round(cs.reduce((a, x) => a + x[4], 0) * 10) / 10;
    info.forced = Math.round((forcedBy[t.id] || 0) * 10) / 10;
    for (const [, , d, , wt] of cs) info.perDay[d] = Math.round((info.perDay[d] + wt) * 10) / 10;
    const cl = classesOf(S, t), idx = new Map(cl.map(([g, c], i) => [g + '-' + c, i])), n = cl.length;
    cs.sort((a, b) => a[2] - b[2] || tl.slotOf(a[0], a[3]).idx - tl.slotOf(b[0], b[3]).idx);
    if (cs.length) info.first = { d: cs[0][2], p: cs[0][3], idx: idx.get(cs[0][0] + '-' + cs[0][1]) ?? 0 };
    const vis = cs.filter((x, i) => !(i && cs[i - 1][0] === x[0] && cs[i - 1][1] === x[1] && cs[i - 1][2] === x[2] && cs[i - 1][3] === x[3] - 1));
    if (vis.length < 2 || n < 2) continue;
    let best = Infinity;
    for (let off = 0; off < vis.length; off++) {
      let br = 0;
      for (let i = 1; i < vis.length && br < best; i++) {
        const a = vis[(off + i - 1) % vis.length], b = vis[(off + i) % vis.length];
        if (idx.get(b[0] + '-' + b[1]) !== ((idx.get(a[0] + '-' + a[1]) + t.dir) % n + n) % n) br++;
      }
      best = Math.min(best, br);
    }
    info.seqAll = vis.length - 1; info.seqOk = vis.length - 1 - best;
  }
  const missU = [...forced, ...unplaced].filter(u => !over.some(o => o.ts.includes(u.t)));
  return {
    grid, warn, notes, bad, rows, spare, timeline: tl,
    unplaced: unplaced.map(u => ({ t: u.t.id, g: u.g, c: u.c, len: u.len })),
    miss: missU.reduce((a, u) => a + u.len, 0),
    missT: [...new Set(missU.map(u => u.t.id))],
  };
}

// 배치 결과를 '지난 배치'로 저장할 모양으로 줄인다. { 칸: '과목' 또는 '과목|줄' 또는 '홀;짝' }
function baseOf(plan) {
  const out = {};
  const tok = e => e && e.s ? (e.t ? e.s + '|' + e.t : e.s) : '';
  for (const [k, v] of Object.entries(plan.grid)) {
    if (v.split) { const o = tok(v.odd), e = tok(v.even); if (o || e) out[k] = o + ';' + e; }
    else { const m = tok(v); if (m) out[k] = m; }
  }
  return out;
}

/* ---------- 빈 곳 찾기 ---------- */
function findSlots(S, plan, q) {
  const tl = plan.timeline || dayTimeline(S), NS = tl.ns;
  const row = id => (S.teachers || []).find(x => x.id === id);
  const t = q.t ? row(q.t) || null : null, res = resKeys(S, t, q.r);
  const wbs = wBits(t?.week);
  const tOff = t ? new Set(t.off || []) : null;
  const rid = q.r !== undefined ? q.r : t?.room || '';
  const rOff = rid && roomOf(S, rid)?.off?.length ? new Set(roomOf(S, rid).off) : null;
  const occ = { 1: {}, 2: {} };
  for (const [k, v] of Object.entries(plan.grid)) {
    const [g, , d, p] = k.split('-').map(Number), sIdx = tl.slotOf(g, p).idx;
    for (const part of cellParts(v)) {
      if (!part.s) continue;
      const pWbs = wBits(part.w);
      for (const wb of pWbs) {
        for (const r of resKeys(S, part.t ? row(part.t) : null, part.r || '')) (occ[wb][r] ||= {})[d * NS + sIdx] = k;
        if (part.co) for (const co of part.co) for (const r of resKeys(S, row(co.t), co.r || '')) (occ[wb][r] ||= {})[d * NS + sIdx] = k;
      }
    }
  }
  const memo = pr => pr.memo ? ', ' + pr.memo : '';
  const out = {}, list = [];
  if (q.classes) list.push(...q.classes); else for (let g = 1; g <= G; g++) for (let c = 1; c <= S.classes[g - 1]; c++) list.push([g, c]);
  for (const [g, c] of list) for (let d = 0; d < ND; d++) for (let p = 0; p < (S.periods[g - 1]?.[d] || 0); p++) {
    if (c > S.classes[g - 1]) continue;
    const k = key(g, c, d, p), v = plan.grid[k], pr = S.protect?.[k], sl = tl.slotOf(g, p);
    const no = why => { out[k] = { lv: 'no', why }; };
    if (t && pr?.lv === 'hard') { no('비워 둘 시간(절대 넣지 않기' + memo(pr) + ')'); continue; }
    if (v?.m && !q.swap) { no('직접 고정한 칸'); continue; }
    if (t && cellParts(v).some(x => x.t === t.id)) { no('이미 ' + t.name + ' 수업이 있는 칸'); continue; }
    if (t && Array.isArray(t.days) && t.days[d] === false) { no(t.name + ': 수업 요일이 아님'); continue; }
    if (tOff && isOff(tOff, d, sl)) { no(t.name + ': 수업 불가 시간'); continue; }
    if (rOff && isOff(rOff, d, sl)) { no(`${roomOf(S, rid)?.name || '특별실'}: 사용 불가 시간`); continue; }
    const moves = []; let stop = '';
    for (const r of res) {
      for (const wb of wbs) {
        const k2 = occ[wb][r]?.[d * NS + sl.idx];
        if (k2 && k2 !== k) {
          const [g2, c2] = k2.split('-');
          const txt = r[0] === 'p' ? `${r.slice(2)} 선생님이 그 시간에 ${g2}-${c2} 수업` : `${g2}-${c2} 학급이 그 시간에 ${r[0] === 'r' ? roomOf(S, r.slice(2)).name : row(r.slice(2))?.name || '특별실'} 사용`;
          if (plan.grid[k2]?.m) { stop = txt + '(고정한 칸)'; break; }
          if (!moves.includes(txt + '(옮겨야 함)')) moves.push(txt + '(옮겨야 함)');
        }
        if (r[0] === 'p' && tl.pairOf[sl.idx] >= 0) {
          const kL = occ[wb][r]?.[d * NS + tl.pairOf[sl.idx]];
          if (kL && kL !== k) {
            const [g2, c2] = kL.split('-');
            const txt = `${r.slice(2)} 선생님이 2부제 짝 시간(${g2}-${c2})에 수업해 점심시간이 없음`;
            if (plan.grid[kL]?.m) { stop = txt + '(고정한 칸)'; break; }
            if (!moves.includes(txt + '(옮겨야 함)')) moves.push(txt + '(옮겨야 함)');
          }
        }
      }
      if (stop) break;
    }
    if (stop) { no(stop); continue; }
    const parts = cellParts(v).filter(x => !t?.week || !x.w || x.w === t.week);
    for (const pt of parts) if (pt.t && !q.swap) moves.push(`이 칸의 ${row(pt.t)?.name || '전담'} 수업을 다른 시간으로 옮겨야 함`);
    if (t && pr?.lv === 'soft') moves.push('비워 둘 시간(가능하면 피하기' + memo(pr) + ')');
    out[k] = moves.length ? { lv: 'move', why: moves.join(' · ') } : { lv: 'ok', why: v?.s ? '담임 수업 시간' : '비어 있는 칸' };
  }
  return out;
}

/* ---------- 한 줄 입력 읽기 (웹앱 빠른 추가와 스킬이 같이 씀) ---------- */
function parseGrades(txt) {
  const out = new Set(), s = String(txt).replace(/학년/g, '');
  for (const m of s.matchAll(/([1-6])\s*[-~]\s*([1-6])/g)) for (let g = Math.min(+m[1], +m[2]); g <= Math.max(+m[1], +m[2]); g++) out.add(g);
  for (const ch of s.replace(/([1-6])\s*[-~]\s*([1-6])/g, '')) if (ch >= '1' && ch <= '6') out.add(+ch);
  return [...out].sort((a, b) => a - b);
}
function nextColor(S) {
  const used = new Array(NCOL).fill(0);
  for (const t of S.teachers) used[((t.color % NCOL) + NCOL) % NCOL]++;
  return used.indexOf(Math.min(...used));
}
const newRow = (S, o) => ({
  id: uid('t'), name: '새 교사', kind: 'jd', subj: S.subjects[0]?.id ?? null, grades: [], h: 1, color: nextColor(S),
  room: '', cls: '', start: 0, sd: 0, sp: 0, dir: 1, maxDay: 0, days: [true, true, true, true, true],
  week: '', block: 0, pair: '', off: [], ...o,
});
// "영어 34 2", "보건 5 0.5", "도덕 5 0.5 짝수주", "원어민 영어 56 1 합동", "뮤지컬 음악 6 2 연강 협력"
function parseQuick(S, txt) {
  txt = String(txt).trim().replace(/\s+/g, ' ');
  if (!txt) return '과목, 학년, 시수를 적어 주세요. 예: 영어 34 2';
  let sj = null, at = -1, len = 0;
  // 과목 이름이 따로 떨어진 낱말이고 바로 뒤에 학년이 오는 곳 → 따로 떨어진 낱말 → 아무 곳 순으로 찾는다
  // ("과학실1 과학 4 3"의 이름 속 '과학', "체육 체육 56 2"의 앞 '체육'을 과목으로 읽지 않게)
  const whole = (nm, i) => (i === 0 || txt[i - 1] === ' ') && (i + nm.length === txt.length || txt[i + nm.length] === ' ');
  const gradeNext = (nm, i) => whole(nm, i) && /^ [1-6]/.test(txt.slice(i + nm.length));
  for (const ok of [gradeNext, whole, () => true]) {
    for (const s of [...S.subjects].sort((a, b) => b.name.length - a.name.length)) {
      for (const nm of [s.name, s.name.replace(/\s/g, '')]) {
        for (let i = txt.indexOf(nm); i >= 0 && !sj; i = txt.indexOf(nm, i + 1)) if (ok(nm, i)) { sj = s; at = i; len = nm.length; }
      }
    }
    if (sj) break;
  }
  if (!sj) { const tok = txt.split(' '), i = tok.findIndex(w => S.subjects.some(s => s.short === w)); if (i >= 0) { sj = S.subjects.find(s => s.short === tok[i]); at = tok.slice(0, i).join(' ').length + (i ? 1 : 0); len = tok[i].length; } }
  if (!sj) return `"${txt}"에서 과목을 찾지 못했습니다. '주당 시수' 표에 있는 과목 이름을 넣어 주세요. 예: 영어 34 2`;
  const name = txt.slice(0, at).trim().slice(0, 20), o = { subj: sj.id };
  let grades = null, h = null; const only = [], cnums = [];
  for (const w of txt.slice(at + len).trim().split(' ').filter(Boolean)) {
    const rm = S.rooms.find(r => r.name === w);
    if (rm) o.room = rm.id;
    else if (/^(함께|같이|합동|동시|코티칭)(:(.+))?$/.test(w)) { const m = w.match(/^(?:함께|같이|합동|동시|코티칭)(?::(.+))?$/); o.kind = 'co'; o.pair = m[1] ? m[1].trim() : '@subj'; }
    else if (/^(홀수주|홀주|격주)$/.test(w)) o.week = 'odd';
    else if (/^(짝수주|짝주)$/.test(w)) o.week = 'even';
    else if (/^(2?연강|연속)$/.test(w)) o.block = 1;
    else if (/협력|강사/.test(w)) o.kind = 'co';
    else if (/^(특별실|담임)/.test(w)) o.kind = 'fac';
    else if (/^[1-6]-\d{1,2}(,\d{1,2})*반?$/.test(w)) { const [g, cs] = w.replace('반', '').split('-'); for (const c of cs.split(',')) only.push([+g, +c]); }
    else if (/^\d{1,2}([,·]\d{1,2})*반$/.test(w)) cnums.push(...w.replace('반', '').split(/[,·]/).map(Number));
    else if (!grades && !only.length && !cnums.length && /^[1-6][1-6,·~]*(학년)?$/.test(w)) grades = parseGrades(w);
    else if (h === null && /^0\.5(시간|시수)?$/.test(w)) { h = 1; if (!o.week) o.week = 'odd'; }
    else if (h === null && /^\d+(시간|시수)?$/.test(w)) h = int(parseInt(w, 10), 0, MAXP, 1);
    else return `"${w}"를 읽지 못했습니다. 과목 뒤에 학년과 학급당 주 시수를 적어 주세요. 예: 영어 34 2`;
  }
  if (cnums.length) { if (!grades || grades.length !== 1) return '반 번호를 적을 때는 학년을 하나만 적어 주세요. 예: 도덕 3 4반 1 또는 도덕 3-4 1'; for (const c of cnums) only.push([grades[0], c]); }
  if (only.length) {
    const gs = [...new Set(only.map(x => x[0]))];
    if (gs.length > 1 || (grades && grades.some(g => g !== gs[0]))) return '한 번에 한 학년의 반만 적어 주세요. 예: 도덕 3-4 1, 도덕 3-2,4 1';
    const bad = only.find(([g, c]) => c < 1 || c > S.classes[g - 1]);
    if (bad) return `${bad[0]}학년에는 ${bad[1]}반이 없습니다(지금 ${S.classes[bad[0] - 1]}개 반). 학급 수를 먼저 확인해 주세요.`;
    grades = gs; o.cls = [...new Set(only.map(x => x[1]))].sort((a, b) => a - b).join(',');
  }
  if (!grades || !grades.length) return '몇 학년을 맡는지 적어 주세요. 예: 영어 34 2';
  o.grades = grades; o.h = h ?? Math.min(MAXP, Math.ceil(eff(S, sj.id, grades[0])) || 1);
  if (h === null && eff(S, sj.id, grades[0]) === 0.5 && !o.week) o.week = 'odd';
  o.name = name || (o.cls ? `${sj.name}(${grades[0]}-${o.cls})` : sj.name + (S.teachers.filter(t => t.subj === sj.id).length + 1));
  return newRow(S, o);
}

const TT = {
  DAYS, ND, MAXP, P, G, NCOL, key, uid, int, half, fmtH, kc, wBits, wLabel,
  maxP, dayTimeline, normalizeOff, isOff, cellParts,
  sample, normalize, parseCls, parseGrades, nextColor, newRow, parseQuick, classesOf, rowHours, roomOf, resKeys, eff, slots, generate, baseOf, findSlots,
};
if (typeof module !== 'undefined' && module.exports) module.exports = TT; else root.TT = TT;
})(typeof window !== 'undefined' ? window : globalThis);
