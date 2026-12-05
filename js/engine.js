/* 시간표 배치 엔진. 화면과 무관한 계산만 둔다. 브라우저에서는 window.TT, Node에서는 require로 쓴다. */
(function (root) {
'use strict';
const DAYS = ['월', '화', '수', '목', '금'], ND = 5, P = 6, G = 6, NCOL = 10;
const key = (g, c, d, p) => `${g}-${c}-${d}-${p}`;
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
const kc = t => t.kind === 'co' || t.kind === 'fac' ? t.kind : 'jd';
// 학급마다 다르지만 다시 계산해도 같은 결과가 나오는 난수
const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };

/* ---------- 상태 ---------- */
function sample() {
  const S = (id, name, short, h, block) => ({ id, name, short, block: !!block, h });
  const subs = [
    S('kor','국어','국',[6,6,5,5,5,5]), S('soc','사회','사',[0,0,3,3,3,3]), S('mor','도덕','도',[0,0,1,1,1,1]),
    S('mat','수학','수',[4,4,4,4,4,4]), S('sci','과학','과',[0,0,3,3,3,3]), S('pra','실과','실',[0,0,0,0,2,2]),
    S('pe','체육','체',[0,0,2,2,2,2]), S('mus','음악','음',[0,0,2,2,2,2]), S('art','미술','미',[0,0,2,2,2,2], true),
    S('eng','영어','영',[0,0,2,2,3,3]), S('ba','바른 생활','바',[2,2,0,0,0,0]), S('sl','슬기로운 생활','슬',[2,3,0,0,0,0]),
    S('jl','즐거운 생활','즐',[5,5,0,0,0,0]), S('cre','창의적 체험활동','창',[3,3,2,2,2,2]),
  ];
  const hours = {}, delta = {};
  subs.forEach(s => { hours[s.id] = s.h; delta[s.id] = [0,0,0,0,0,0]; delete s.h; });
  const T = (name, kind, subj, grades, h, color, room = '') => ({ id: uid('t'), name, kind, subj, grades, h, color, room, cls: '', start: 0, sd: 0, sp: 0, dir: 1, maxDay: 0, days: [true, true, true, true, true] });
  return {
    v: 2, sample: true, savedAt: 0,
    classes: [6,6,6,6,6,6],
    periods: [[4,5,4,5,5],[4,5,4,5,5],[5,6,4,6,5],[5,6,4,6,5],[6,6,5,6,6],[6,6,5,6,6]], // 수업시수계산기(nextyear) 기본값과 같음
    lunch: [4,4,4,4,4,4],
    subjects: subs, hours, delta,
    rooms: [{ id: 'r_sci1', name: '과학실1' }, { id: 'r_sci2', name: '과학실2' }, { id: 'r_gym', name: '체육관' }],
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
  const S = { v: 2, sample: !!data.sample, savedAt: Number(data.savedAt) || 0 };
  S.classes = six(data.classes, 0, 20);
  S.periods = Array.from({ length: G }, (_, g) => Array.from({ length: ND }, (_, d) => int(data.periods?.[g]?.[d], 0, P, base.periods[g][d])));
  S.lunch = Array.from({ length: G }, (_, g) => int(data.lunch?.[g], 1, P, 4));

  const smap = new Map(); S.subjects = []; S.hours = {}; S.delta = {};
  for (const s of data.subjects) {
    if (!s || typeof s !== 'object') continue;
    const old = String(s.id ?? ''); if (smap.has(old)) continue;
    const id = idOk(s.id) ? s.id : uid('s'); smap.set(old, id);
    const name = String(s.name ?? '').trim().slice(0, 20) || '과목';
    S.subjects.push({ id, name, short: [...String(s.short ?? '').trim()].slice(0, 2).join('') || [...name][0], block: !!s.block });
    S.hours[id] = six(obj(data.hours)[old], 0, 12); S.delta[id] = six(obj(data.delta)[old], -9, 9);
  }
  const rmap = new Map(); S.rooms = [];
  const addRoom = (old, name) => { const id = idOk(old) ? old : uid('r'); rmap.set(String(old), id); S.rooms.push({ id, name: String(name ?? '').trim().slice(0, 20) || '특별실' }); return id; };
  for (const r of Array.isArray(data.rooms) ? data.rooms : []) if (r && typeof r === 'object' && !rmap.has(String(r.id ?? ''))) addRoom(r.id ?? '', r.name);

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
      h: int(t.h, 0, 6, 1), color: int(t.color, 0, NCOL - 1, -1),
      room: rmap.get(String(t.room ?? '')) || '', cls: String(t.cls ?? '').replace(/[^\d,~\- ]/g, '').slice(0, 30),
      start: int(t.start, 0, 99, 0), sd: int(t.sd, 0, ND, 0), sp: int(t.sp, 0, P, 0), dir: Number(t.dir) === -1 ? -1 : 1, maxDay: int(t.maxDay, 0, P, 0),
      days: days.some(Boolean) ? days : [true, true, true, true, true],
    };
    if (row.color >= 0) used[row.color]++;
    S.teachers.push(row);
  }
  for (const t of S.teachers) if (t.color < 0) { t.color = used.indexOf(Math.min(...used)); used[t.color]++; }
  // 예전 파일: '시설' 줄은 같은 이름의 특별실을 쓰는 것으로 옮긴다
  if (!(Number(data.v) >= 2)) for (const t of S.teachers) if (t.kind === 'fac' && !t.room) t.room = S.rooms.find(r => r.name === t.name)?.id || addRoom('', t.name);

  const cellKey = /^[1-6]-([1-9]|1\d|20)-[0-4]-[0-5]$/;
  S.fixed = {};
  for (const [k, v] of Object.entries(obj(data.fixed))) {
    if (!cellKey.test(k) || !v || typeof v !== 'object') continue;
    const s = v.s == null || v.s === '' ? null : smap.get(String(v.s));
    if (s === undefined) continue;
    const e = { s, t: s && v.t != null ? tmap.get(String(v.t)) || null : null, memo: String(v.memo ?? '').trim().slice(0, 30) };
    if (v.r !== undefined && v.r !== null) e.r = rmap.get(String(v.r)) || '';
    S.fixed[k] = e;
  }
  S.protect = {};
  for (const [k, v] of Object.entries(obj(data.protect))) if (cellKey.test(k) && v && typeof v === 'object')
    S.protect[k] = { lv: v.lv === 'hard' ? 'hard' : 'soft', memo: String(v.memo ?? '').trim().slice(0, 30) };
  // 지난 배치: 칸을 직접 고칠 때 나머지를 그대로 두기 위해 함께 저장한다
  S.hold = !!data.hold;
  const kept = {};
  for (const [k, v] of Object.entries(obj(data.base))) {
    if (!cellKey.test(k) || typeof v !== 'string') continue;
    const [a, b] = v.split('|'), sid = smap.get(a); if (!sid) continue;
    const tid = b ? tmap.get(b) : '';
    kept[k] = tid ? sid + '|' + tid : sid;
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
const rowHours = (S, t) => classesOf(S, t).length * t.h;
const roomOf = (S, id) => id ? (S.rooms || []).find(r => r.id === id) : undefined;
// 한 시간에 한 곳만 쓸 수 있는 것: 사람(이름이 같으면 같은 사람), 특별실
function resKeys(S, t, room) {
  const a = [], r = room !== undefined ? room : t ? t.room : '';
  if (t && kc(t) !== 'fac') a.push('p:' + String(t.name).trim());
  if (roomOf(S, r)) a.push('r:' + r); else if (t && kc(t) === 'fac') a.push('f:' + t.id);
  return a;
}
const eff = (S, sid, g) => Math.max(0, (S.hours[sid]?.[g - 1] || 0) + (S.delta[sid]?.[g - 1] || 0));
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
    ...S0, fixed: S0.fixed || {}, protect: S0.protect || {}, rooms: S0.rooms || [], lunch: S0.lunch || [4, 4, 4, 4, 4, 4],
    teachers: (S0.teachers || []).map(t => ({
      ...t, name: String(t.name ?? ''), grades: Array.isArray(t.grades) ? t.grades : [], h: Math.max(0, Math.round(Number(t.h)) || 0),
      days: Array.isArray(t.days) && t.days.length === ND && t.days.some(Boolean) ? t.days : ALLDAYS,
      dir: Number(t.dir) === -1 ? -1 : 1, start: t.start | 0, sd: t.sd | 0, sp: t.sp | 0, maxDay: t.maxDay | 0, room: t.room || '', cls: t.cls || '',
    })),
  };
  const grid = {}, bad = new Set(), warn = [], notes = [], rows = {};
  // 경고 글과 함께 화면에서 강조할 줄(tids)·칸(keys)을 담는다
  const W = (m, n) => {
    let i = warn.indexOf(m);
    if (i < 0) { i = warn.push(m) - 1; notes[i] = { tids: [], keys: [] }; }
    if (n) for (const f of ['tids', 'keys']) if (n[f]) notes[i][f].push(...n[f]);
    return i;
  };
  const subjOf = new Map(S.subjects.map(s => [s.id, s])), rowOf = new Map(S.teachers.map(t => [t.id, t]));
  const inRange = (g, c, d, p) => c >= 1 && c <= S.classes[g - 1] && p >= 0 && p < S.periods[g - 1][d];
  const prot = k => S.protect?.[k]?.lv || '';
  const base = !fresh && S.base && typeof S.base === 'object' ? S.base : null;   // 지난 배치

  const occ = new Map();   // 자원 → 30칸(요일·교시) 점유한 학급 칸
  const occOf = r => { let a = occ.get(r); if (!a) occ.set(r, a = new Array(ND * P)); return a; };
  const cellUnit = {};     // 자동으로 놓은 칸 → 수업 덩어리
  const sdu = {};          // 학급·요일·과목 → 그날 들어간 덩어리 수
  const sdk = (g, c, d, s) => `${g}-${c}-${d}|${s}`;

  // 1. 직접 고정한 칸
  for (const [k, v] of Object.entries(S.fixed || {})) {
    const [g, c, d, p] = k.split('-').map(Number);
    if (!inRange(g, c, d, p) || (v.s && !subjOf.has(v.s))) continue;
    const t = v.s && v.t ? rowOf.get(v.t) : null;
    const res = v.s ? resKeys(S, t, v.r) : [];
    const room = res.find(r => r[0] === 'r');
    grid[k] = { s: v.s || null, t: t ? t.id : null, r: room ? room.slice(2) : '', memo: v.memo || '', m: 1 };
    for (const r of res) { const a = occOf(r), k2 = a[d * P + p]; if (k2) { bad.add(k); bad.add(k2); } else a[d * P + p] = k; }
    if (v.s) sdu[sdk(g, c, d, v.s)] = (sdu[sdk(g, c, d, v.s)] || 0) + 1;
  }

  // 2. 전담 → 협력강사 → 특별실 사용 순으로 계단식 배치
  const order = ['jd', 'co', 'fac'].flatMap(kd => S.teachers.filter(t => kc(t) === kd));
  // 사람·특별실마다 주에 필요한 시간(demand)과 실제로 들어갈 수 있는 시간대(avail: 담당 학급의 교시 수·수업 요일 기준)
  const demand = new Map(), avail = new Map();
  for (const t of order) {
    if (!subjOf.has(t.subj)) continue;
    const cl = classesOf(S, t);
    for (const r of resKeys(S, t)) {
      demand.set(r, (demand.get(r) || 0) + cl.length * t.h);
      let a = avail.get(r); if (!a) avail.set(r, a = new Set());
      for (const [g, c] of cl) for (let d = 0; d < ND; d++) if (t.days[d])
        for (let p = 0; p < S.periods[g - 1][d]; p++) if (prot(key(g, c, d, p)) !== 'hard') a.add(d * P + p);
    }
  }
  const dayMax = new Map();   // 사람 → 하루 최대 시간(반드시 지킨다)
  for (const t of order) if (t.maxDay > 0) for (const r of resKeys(S, t)) if (r[0] === 'p') dayMax.set(r, Math.min(dayMax.get(r) || P, t.maxDay));
  const room4 = r => avail.get(r)?.size ?? ND * P;
  const over = [];   // 칸보다 시간이 많은 사람·특별실: 강제로 넣은 뒤 관련 칸과 해결 방법을 붙인다
  const rowsOfRes = r => order.filter(t => subjOf.has(t.subj) && resKeys(S, t).includes(r));
  for (const [r, n] of demand) {
    const cap = room4(r), lim = dayMax.get(r);
    if (n <= cap && lim) {   // 칸은 있지만 하루 최대로는 다 못 넣는 경우
      const a = avail.get(r), perD = DAYS.map((dn, d) => { let m = 0; for (let p = 0; p < P; p++) if (a && a.has(d * P + p)) m++; return Math.min(m, lim); });
      const capL = perD.reduce((x, y) => x + y, 0);
      if (n > capL) {
        const name = rowOf.get(rowsOfRes(r)[0].id).name;
        const i = W(`${name}: 주 ${n}시간인데 하루 최대 ${lim}시간으로는 ${DAYS.map((dn, d) => perD[d] ? dn + perD[d] : '').filter(Boolean).join('·')} = ${capL}칸까지만 들어가, ${n - capL}시간은 하루 최대를 넘겨 넣습니다.`, { tids: rowsOfRes(r).map(t => t.id) });
        over.push({ i, r, ts: rowsOfRes(r), n, cap: capL, lim: 1 });
      }
    }
    if (n <= cap) continue;
    const a = avail.get(r), per = DAYS.map((dn, d) => { let m = 0; for (let p = 0; p < P; p++) if (a && a.has(d * P + p)) m++; return m ? dn + m : ''; }).filter(Boolean).join('·');
    const ts = rowsOfRes(r), hrs = ts.map(t => `${classesOf(S, t).length}개 반 × ${t.h}시간`).join(' + ');
    const name = r[0] === 'p' ? r.slice(2) : r[0] === 'r' ? roomOf(S, r.slice(2)).name : rowOf.get(r.slice(2)).name;
    const i = W(`${name}: ${hrs} = 주 ${n}시간인데, 수업할 수 있는 시간은 ${per} = ${cap}칸이라 ${n - cap}시간이 같은 시간에 겹칩니다.`, { tids: ts.map(t => t.id) });
    over.push({ i, r, ts, n, cap });
  }

  const placeRaw = (u, d, p) => {
    u.d = d; u.p = p;
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i);
      grid[k] = { s: u.t.subj, t: u.t.id, r: u.room }; cellUnit[k] = u;
      for (const r of u.res) occOf(r)[d * P + p + i] = k;
    }
    const sk = sdk(u.g, u.c, d, u.t.subj); sdu[sk] = (sdu[sk] || 0) + 1;
  };
  const liftRaw = u => {
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, u.d, u.p + i);
      delete grid[k]; delete cellUnit[k];
      for (const r of u.res) occOf(r)[u.d * P + u.p + i] = undefined;
    }
    sdu[sdk(u.g, u.c, u.d, u.t.subj)]--; u.d = u.p = -1;
  };
  const log = [];
  const place = (u, d, p) => { placeRaw(u, d, p); log.push([u, d, p, 1]); };
  const lift = u => { log.push([u, u.d, u.p, 0]); liftRaw(u); };
  const rollback = mark => { while (log.length > mark) { const [u, d, p, on] = log.pop(); if (on) liftRaw(u); else placeRaw(u, d, p); } };

  const dayCount = (res, d) => { const a = occOf(res); let n = 0; for (let p = 0; p < P; p++) if (a[d * P + p]) n++; return n; };
  // 덩어리 u를 (d, p)에 바로 놓을 수 있는가. soft: 보호 시간(가능하면 피하기)도 허용, lunch: 점심을 사이에 둔 연속 수업도 허용
  const fits = (u, d, p, soft, lunch) => {
    if (!u.t.days[d] || p + u.len > P) return false;
    if (u.len === 2 && !lunch && p + 1 === S.lunch[u.g - 1]) return false;
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i);
      if (!inRange(u.g, u.c, d, p + i) || grid[k]) return false;
      const pr = prot(k); if (pr === 'hard' || (pr === 'soft' && !soft)) return false;
      for (const r of u.res) if (occOf(r)[d * P + p + i]) return false;
    }
    for (const r of u.res) { const lim = dayMax.get(r); if (lim && dayCount(r, d) + u.len > lim) return false; }
    return (sdu[sdk(u.g, u.c, d, u.t.subj)] || 0) < u.cap;
  };
  // 놓으려면 비켜 줘야 하는 다른 덩어리들. 고정 칸처럼 옮길 수 없는 것이 막고 있으면 null
  const blockers = (u, d, p, soft, lunch) => {
    if (!u.t.days[d] || p + u.len > P) return null;
    if (u.len === 2 && !lunch && p + 1 === S.lunch[u.g - 1]) return null;
    const out = new Set();
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, d, p + i);
      if (!inRange(u.g, u.c, d, p + i)) return null;
      const pr = prot(k); if (pr === 'hard' || (pr === 'soft' && !soft)) return null;
      if (grid[k]) { if (!cellUnit[k]) return null; out.add(cellUnit[k]); }
      for (const r of u.res) { const k2 = occOf(r)[d * P + p + i]; if (k2) { if (!cellUnit[k2]) return null; out.add(cellUnit[k2]); } }
    }
    let n = sdu[sdk(u.g, u.c, d, u.t.subj)] || 0;
    for (const b of out) if (b.g === u.g && b.c === u.c && b.d === d && b.t.subj === u.t.subj) n--;
    if (n >= u.cap) {
      let other = null;
      for (let q = 0; q < P && !other; q++) { const b = cellUnit[key(u.g, u.c, d, q)]; if (b && b.t.subj === u.t.subj && !out.has(b)) other = b; }
      if (!other || n - 1 >= u.cap) return null;
      out.add(other);
    }
    for (const r of u.res) {   // 하루 최대: 그날 그 사람의 다른 수업 하나를 비켜야 들어가면 그것도 옮긴다
      const lim = dayMax.get(r); if (!lim) continue;
      let n = dayCount(r, d); for (const b of out) if (b.d === d && b.res.includes(r)) n -= b.len;
      if (n + u.len <= lim) continue;
      let other = null;
      for (let q = 0; q < P && !other; q++) { const k2 = occOf(r)[d * P + q], b = k2 && cellUnit[k2]; if (b && !out.has(b)) other = b; }
      if (!other || n - other.len + u.len > lim) return null;
      out.add(other);
    }
    return [...out];
  };
  const dayLoad = (g, c, d) => { let n = 0; for (let p = 0; p < P; p++) if (grid[key(g, c, d, p)]?.t) n++; return n; };
  const gapsOf = res => {
    const a = occOf(res); let n = 0;
    for (let d = 0; d < ND; d++) { let f = -1, l = -1, m = 0; for (let p = 0; p < P; p++) if (a[d * P + p]) { if (f < 0) f = p; l = p; m++; } if (m) n += l - f + 1 - m; }
    return n;
  };

  const ctxs = [];
  for (const t of order) {
    const info = rows[t.id] = { want: 0, placed: 0, seqOk: 0, seqAll: 0, perDay: [0, 0, 0, 0, 0], classes: 0 };
    const sj = subjOf.get(t.subj);
    if (!sj) { W(`${t.name}: 과목이 없어 배치하지 않았습니다. 설정에서 과목을 골라 주세요.`); continue; }
    const cl = classesOf(S, t);
    info.want = cl.length * t.h; info.classes = cl.length;
    if (!cl.length) { W(`${t.name}: 담당 학급이 없어 배치하지 않았습니다. 담당 학년과 학급 수를 확인하세요.`); continue; }
    if (!t.h) { W(`${t.name}: 학급당 시수가 0이라 배치하지 않았습니다.`); continue; }
    const have = {};
    for (const [k, v] of Object.entries(grid)) if (v.t === t.id) { const [g, c] = k.split('-'); have[g + '-' + c] = (have[g + '-' + c] || 0) + 1; }
    const res = resKeys(S, t), room = roomOf(S, t.room) ? t.room : '';
    const perClass = cl.map(([g, c], idx) => {
      const rem = Math.max(0, t.h - (have[g + '-' + c] || 0));
      const lens = sj.block ? [...Array(rem >> 1).fill(2), ...(rem & 1 ? [1] : [])] : Array(rem).fill(1);
      const cap = Math.max(1, Math.ceil(Math.max(eff(S, t.subj, g), t.h) / (sj.block ? 2 : 1) / ND));
      return lens.map(len => ({ t, g, c, idx, len, cap, res, room, d: -1, p: -1 }));
    });
    const nd = t.days.filter(Boolean).length;
    const even = !(t.maxDay > 0) && kc(t) !== 'fac';
    ctxs.push({
      t, n: cl.length, perClass, res, units: perClass.flat(), rounds: Math.max(0, ...perClass.map(a => a.length)),
      even, cap: t.maxDay > 0 ? t.maxDay : even ? Math.max(1, Math.ceil((demand.get(res[0]) || 0) / nd)) : P,
    });
  }

  // 한 가지 출발(시작 요일 off, 시작 반 s)로 순서대로 놓아 보고 점수를 매긴다. 점수가 낮을수록 좋다.
  // 시작 교시(sp)를 정해 둔 줄은 첫날에 그 교시부터 놓는다.
  function tryVariant(x, off, s) {
    const { t, n, perClass, rounds } = x, q = [], mark = log.length, prim = x.res[0];
    for (let r = 0; r < rounds; r++) for (let i = 0; i < n; i++) {
      const a = perClass[((s + t.dir * i) % n + n) % n], j = r - (rounds - a.length);
      if (j >= 0 && a[j].d < 0) q.push(a[j]);
    }
    const days = []; for (let i = 0; i < ND; i++) { const d = (off + i) % ND; if (t.days[d]) days.push(d); }
    let cells = q.reduce((a, u) => a + u.len, 0), over = 0, load = 0;
    const p0 = t.sp >= 1 && t.sp <= P ? t.sp - 1 : 0;
    days.forEach((d, di) => {
      let cnt = dayCount(prim, d);
      const lim = x.even ? Math.min(x.cap, cnt + Math.ceil(cells / (days.length - di))) : x.cap;
      for (let p = di ? 0 : p0; p < P && q.length && cnt < lim; p++) {
        if (occOf(prim)[d * P + p]) continue;
        let pick = -1, lastIdx = -1;
        for (let i = 0; i < q.length; i++) {
          const u = q[i]; if (u.idx === lastIdx) continue; lastIdx = u.idx;
          if (cnt + u.len <= lim && fits(u, d, p, false, false)) { pick = i; break; }
        }
        if (pick < 0) continue;
        const u = q[pick]; load += dayLoad(u.g, u.c, d);
        place(u, d, p); q.splice(pick, 1); cnt += u.len; cells -= u.len; p += u.len - 1;
      }
    });
    // 고르게 나눈 하루 몫을 넘기더라도 남은 수업을 빈 시간에 넣는다(하루 최대는 지킨다)
    for (const d of days) for (let p = 0; p < P && q.length; p++) {
      const i = q.findIndex(u => fits(u, d, p, false, false)); if (i < 0) continue;
      const u = q[i]; load += dayLoad(u.g, u.c, d); place(u, d, p); q.splice(i, 1); over += u.len; p += u.len - 1;
    }
    const left = q.reduce((a, u) => a + u.len, 0);
    const done = x.units.filter(u => u.d >= 0).sort((a, b) => ((a.d - off + ND) % ND - (b.d - off + ND) % ND) || a.p - b.p);
    let breaks = 0, same = 0;
    for (let i = 1; i < done.length; i++) if (done[i].idx !== ((done[i - 1].idx + t.dir) % n + n) % n) breaks++;
    const seen = {}; for (const u of done) { const k = u.idx + '|' + u.p; if (seen[k]) same++; seen[k] = 1; }
    const score = left * 1000 + breaks * 7 + gapsOf(prim) * 3 + over * 6 + load + same + off * 0.01 + s * 0.001;
    const pos = x.units.map(u => [u.d, u.p]);
    rollback(mark);
    return { score, pos };
  }
  // 지난 배치가 있으면 그 자리를 먼저 되살린다. 직접 고친 칸 때문에 못 들어가는 수업만 새로 자리를 찾는다.
  const kept = new Set();
  if (base) {
    const at = {};
    for (const [k, v] of Object.entries(base)) {
      const i = v.indexOf('|'); if (i < 0) continue;
      const [g, c, d, p] = k.split('-').map(Number);
      (at[v.slice(i + 1) + '|' + g + '-' + c] ||= []).push([d, p]);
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
    let best = null;
    for (let off = dpin ? x.t.sd - 1 : 0; off < ND; off++) {
      for (let s = pinned ? x.t.start - 1 : 0; s < n; s += step) {
        const r = tryVariant(x, off, s);
        if (!best || r.score < best.score) { best = r; best.off = off; best.s = s; }
        if (pinned) break;
      }
      if (dpin) break;
    }
    rows[x.t.id].off = best.off; rows[x.t.id].s = best.s;   // 고른 시작 요일과 시작 반(화면에서 밀기의 기준)
    x.units.forEach((u, i) => { if (u.d < 0 && best.pos[i][0] >= 0) placeRaw(u, best.pos[i][0], best.pos[i][1]); });
  }

  // 3. 못 넣은 수업은 다른 수업을 비켜 가며 자리를 찾는다(다른 줄의 수업도 옮긴다)
  let budget = 0;
  const cost = (u, d, p) => {
    let n = dayLoad(u.g, u.c, d);
    for (let i = 0; i < u.len; i++) if (prot(key(u.g, u.c, d, p + i)) === 'soft') n += 50;
    const a = occOf(u.res[0]), near = (p > 0 && a[d * P + p - 1]) || (p + u.len < P && a[d * P + p + u.len]);
    return n + (near ? 0 : 2);
  };
  function settle(u, depth, soft, lunch, seen) {
    const cands = [];
    for (let d = 0; d < ND; d++) for (let p = 0; p + u.len <= P; p++) {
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
  const freeOf = res => { let n = 0; const a = occOf(res); for (let i = 0; i < ND * P; i++) if (!a[i]) n++; return n; };
  const repair = (pending, lunch) => {
    for (const [depth, soft] of [[0, false], [1, false], [2, false], [3, false], [4, false], [0, true], [1, true], [2, true], [3, true], [4, true]])
      for (const u of pending) if (u.d < 0 && u.res.every(r => freeOf(r) >= u.len)) { budget = 60000; log.length = 0; settle(u, depth, soft, lunch, new Set()); }
  };
  const all = ctxs.flatMap(x => x.units);
  repair(all.filter(u => u.d < 0), false);
  const blocks = all.filter(u => u.d < 0 && u.len === 2);
  if (blocks.length) {
    repair(blocks, true);
    // 그래도 안 되는 2시간 연속 수업은 한 시간씩 나눠 넣는다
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
  // 끝내 자리가 없는 수업도 빼지 않는다. 그 반의 빈 칸 가운데 덜 겹치는 곳에 넣고, 겹친 칸은 빨간 테두리로 보인다.
  const forced = [];
  const cellsOfU = u => Array.from({ length: u.len }, (_, i) => key(u.g, u.c, u.d, u.p + i));
  for (const u of live) if (u.d < 0) {
    let best = null;
    for (let d = 0; d < ND; d++) if (u.t.days[d]) for (let p = 0; p + u.len <= P; p++) {
      let ok = true, w = 0;
      for (let i = 0; i < u.len; i++) {
        const k = key(u.g, u.c, d, p + i);
        if (!inRange(u.g, u.c, d, p + i) || grid[k] || prot(k) === 'hard') { ok = false; break; }
        if (prot(k) === 'soft') w += 50;
        for (const r of u.res) if (occOf(r)[d * P + p + i]) w += 100;
      }
      if (!ok) continue;
      if ((sdu[sdk(u.g, u.c, d, u.t.subj)] || 0) >= u.cap) w += 20;
      for (const r of u.res) { const lim = dayMax.get(r); if (lim && dayCount(r, d) + u.len > lim) w += 30; }
      w += dayLoad(u.g, u.c, d);
      if (!best || w < best.w) best = { d, p, w };
    }
    if (!best) continue;
    u.d = best.d; u.p = best.p; u.hit = []; forced.push(u);
    for (let i = 0; i < u.len; i++) {
      const k = key(u.g, u.c, u.d, u.p + i);
      grid[k] = { s: u.t.subj, t: u.t.id, r: u.room, f: 1 }; cellUnit[k] = u;
      for (const r of u.res) { const a = occOf(r), k2 = a[u.d * P + u.p + i]; if (k2) { bad.add(k); bad.add(k2); u.hit.push(k, k2); } else a[u.d * P + u.p + i] = k; }
    }
    if (!u.hit.length) for (const k of cellsOfU(u)) grid[k].f = 2;   // 겹치지는 않고 하루 최대만 넘긴 칸
    const sk = sdk(u.g, u.c, u.d, u.t.subj); sdu[sk] = (sdu[sk] || 0) + 1;
  }
  const unplaced = live.filter(u => u.d < 0);
  for (const x of ctxs) {
    const fm = forced.filter(u => u.t === x.t), um = unplaced.filter(u => u.t === x.t);
    const who = a => { const w = [...new Set(a.map(u => `${u.g}-${u.c}`))]; return w.slice(0, 6).join(', ') + (w.length > 6 ? ' 등 ' + w.length + '개 반' : ''); };
    const fh = fm.filter(u => u.hit.length), fd = fm.filter(u => !u.hit.length);
    if (fh.length && !over.some(o => o.ts.includes(x.t))) W(`${x.t.name}: ${fh.reduce((a, u) => a + u.len, 0)}시간은 빈 시간이 없어 다른 반 수업과 같은 시간에 겹치게 넣었습니다(${who(fh)}). 빨간 테두리 칸입니다.`,
      { tids: [x.t.id], keys: fh.flatMap(u => [...cellsOfU(u), ...u.hit]) });
    if (fd.length && !over.some(o => o.ts.includes(x.t))) W(`${x.t.name}: ${fd.reduce((a, u) => a + u.len, 0)}시간은 자리가 없어 하루 최대 시간을 넘겨 넣었습니다(${who(fd)}).`,
      { tids: [x.t.id], keys: fd.flatMap(u => cellsOfU(u)) });
    if (um.length) W(`${x.t.name}: ${um.reduce((a, u) => a + u.len, 0)}시간은 그 반에 빈 칸이 없어 넣지 못했습니다(${who(um)}). 그 반의 남은 칸은 직접 고친 칸이나 '절대 넣지 않기' 칸뿐입니다.`, { tids: [x.t.id] });
  }
  // 시간이 칸보다 많은 경우: 겹치게 넣은 칸을 경고에 붙인다(입력한 조건은 바꾸지 않는다)
  for (const o of over) {
    const fm = forced.filter(u => o.ts.includes(u.t));
    notes[o.i].keys.push(...fm.flatMap(u => [...cellsOfU(u), ...u.hit]));
    if (fm.length) warn[o.i] += o.lim ? ` 하루 최대를 넘긴 칸: ${[...new Set(fm.map(u => u.g + '-' + u.c + ' ' + DAYS[u.d] + ' ' + (u.p + 1) + '교시'))].join(', ')}.` : ` 겹치게 넣은 칸(${[...new Set(fm.map(u => u.g + '-' + u.c + ' ' + DAYS[u.d] + ' ' + (u.p + 1) + '교시'))].join(', ')})은 빨간 테두리로 보입니다.`;
  }

  // 4. 담임 수업으로 나머지 채우기. 학급마다 다르게 나오도록 학급 번호로 만든 난수를 쓴다.
  const spare = [], extBy = {};
  for (const [k, v] of Object.entries(S.fixed || {})) if (!v.s && v.memo) { const [g, c] = k.split('-'); extBy[g + '-' + c] = (extBy[g + '-' + c] || 0) + 1; }
  for (let g = 1; g <= G; g++) {
    const nc = S.classes[g - 1]; if (!nc) { spare.push(null); continue; }
    const sum = S.subjects.reduce((a, s) => a + eff(S, s.id, g), 0), cap = slots(S, g);
    if (sum > cap) W(`${g}학년: 편성 시수 합계(${sum})가 주당 칸 수(${cap})보다 ${sum - cap}시간 많아, 넘는 시간은 넣을 칸이 없습니다.`);
    const shortBy = new Map(), splitBy = new Map(); let lo = Infinity, hi = -Infinity;
    for (let c = 1; c <= nc; c++) {
      const rnd = rng(g * 1000 + c);
      const free = DAYS.map((_, d) => { const a = []; for (let p = 0; p < S.periods[g - 1][d]; p++) if (!grid[key(g, c, d, p)]) a.push(p); return a; });
      const need = [];
      for (const s of S.subjects) {
        const e = eff(S, s.id, g), dc = [0, 0, 0, 0, 0], pc = new Array(P).fill(0); let have = 0;
        for (let d = 0; d < ND; d++) for (let p = 0; p < P; p++) if (grid[key(g, c, d, p)]?.s === s.id) { have++; dc[d]++; pc[p]++; }
        if (have > e) W(`${g}학년 ${s.name}: 전담·강사·고정 칸에 들어간 시수(${have})가 편성 시수(${e})보다 많습니다.`);
        else if (e > have) need.push({ s, n: e - have, dc, pc });
      }
      if (base) for (let d = 0; d < ND; d++) for (const p of [...free[d]]) {
        const v = base[key(g, c, d, p)]; if (!v || v.includes('|')) continue;
        const it = need.find(x => x.s.id === v && x.n > 0); if (!it) continue;
        grid[key(g, c, d, p)] = { s: v }; free[d].splice(free[d].indexOf(p), 1); it.n--; it.dc[d]++; it.pc[p]++;
      }
      // 남는 칸(여유)은 하루의 끝 교시부터, 요일에 고르게 둔다
      let extra = free.reduce((a, f) => a + f.length, 0) - need.reduce((a, x) => a + x.n, 0);
      const kept = [0, 0, 0, 0, 0];
      while (extra > 0) {
        let bd = -1, bs = -Infinity;
        for (let d = 0; d < ND; d++) {
          const f = free[d]; if (!f.length) continue;
          let end = true; for (let p = f[f.length - 1] + 1; p < S.periods[g - 1][d]; p++) if (grid[key(g, c, d, p)]) { end = false; break; }
          const sc = (end ? 1000 : 0) - kept[d] * 10 + f.length + rnd() * 0.9;
          if (sc > bs) { bs = sc; bd = d; }
        }
        if (bd < 0) break;
        free[bd].pop(); kept[bd]++; extra--;
      }
      need.sort((a, b) => (b.s.block ? 1 : 0) - (a.s.block ? 1 : 0) || b.n - a.n);
      const short = []; let shortN = 0;
      for (const it of need) {
        while (it.n > 0) {
          if (it.s.block && it.n >= 2) {
            let b = null;
            for (let d = 0; d < ND; d++) for (let j = 0; j + 1 < free[d].length; j++) {
              const p = free[d][j]; if (free[d][j + 1] !== p + 1) continue;
              const sc = it.dc[d] * 100 + (p + 1 === S.lunch[g - 1] ? 40 : 0) - free[d].length * 2 + rnd() * 1.9;
              if (!b || sc < b.sc) b = { d, p, sc };
            }
            if (b) {
              for (const p of [b.p, b.p + 1]) { grid[key(g, c, b.d, p)] = { s: it.s.id }; free[b.d].splice(free[b.d].indexOf(p), 1); it.pc[p]++; }
              it.dc[b.d] += 2; it.n -= 2; continue;
            }
            splitBy.set(it.s.name, (splitBy.get(it.s.name) || 0) + 1);
          }
          let bd = -1, bs = Infinity;
          for (let d = 0; d < ND; d++) {
            if (!free[d].length) continue;
            const sc = it.dc[d] * 100 - free[d].length + rnd() * 0.9;
            if (sc < bs) { bs = sc; bd = d; }
          }
          if (bd < 0) { short.push(`${it.s.name} ${it.n}`); shortN += it.n; break; }
          let bp = -1; bs = Infinity;
          for (const p of free[bd]) { const sc = it.pc[p] * 10 + rnd() * 9; if (sc < bs) { bs = sc; bp = p; } }
          grid[key(g, c, bd, bp)] = { s: it.s.id }; free[bd].splice(free[bd].indexOf(bp), 1);
          it.dc[bd]++; it.pc[bp]++; it.n--;
        }
      }
      if (short.length && shortN > (extBy[g + '-' + c] || 0)) { const txt = short.join(', '); shortBy.set(txt, [...(shortBy.get(txt) || []), c]); }
      let empty = 0; for (let d = 0; d < ND; d++) for (let p = 0; p < S.periods[g - 1][d]; p++) { const v = grid[key(g, c, d, p)]; if (!v || !v.s) empty++; }
      lo = Math.min(lo, empty); hi = Math.max(hi, empty);
    }
    for (const [txt, cs] of shortBy) {
      if (sum > cap && cs.length === nc) continue;   // 학년 전체가 모자란 경우는 위 경고로 충분하다
      W(`${g}학년 ${cs.length === nc ? '전체' : cs.join('·') + '반'}: 칸이 모자라 ${txt}시간이 들어가지 못했습니다. 그 반의 칸이 직접 고친 칸·비워 둘 시간·전담 수업으로 이미 찼습니다.`);
    }
    for (const [name, n] of splitBy) W(`${g}학년 ${name}: ${n}개 반은 2시간 연속으로 넣을 자리가 없어 나눠 넣었습니다.`);
    spare.push({ lo, hi, plan: cap - sum });
  }

  // 5. 줄별 요약(배치 수, 요일별 수업 수, 순서대로 이어진 비율)
  const cellsBy = {};
  const forcedBy = {};
  for (const [k, v] of Object.entries(grid)) if (v.t) { (cellsBy[v.t] ||= []).push(k.split('-').map(Number)); if (v.f === 1) forcedBy[v.t] = (forcedBy[v.t] || 0) + 1; }
  for (const t of S.teachers) {
    const info = rows[t.id], cs = cellsBy[t.id] || []; if (!info) continue;
    info.placed = cs.length; info.forced = forcedBy[t.id] || 0; for (const [, , d] of cs) info.perDay[d]++;
    const cl = classesOf(S, t), idx = new Map(cl.map(([g, c], i) => [g + '-' + c, i])), n = cl.length;
    cs.sort((a, b) => a[2] - b[2] || a[3] - b[3]);
    if (cs.length) info.first = { d: cs[0][2], p: cs[0][3], idx: idx.get(cs[0][0] + '-' + cs[0][1]) ?? 0 };
    const vis = cs.filter((x, i) => !(i && cs[i - 1][0] === x[0] && cs[i - 1][1] === x[1] && cs[i - 1][2] === x[2] && cs[i - 1][3] === x[3] - 1));
    if (vis.length < 2 || n < 2) continue;
    let best = Infinity;
    for (let off = 0; off < vis.length; off++) {   // 어느 수업에서 시작하든 한 바퀴로 본다
      let br = 0;
      for (let i = 1; i < vis.length && br < best; i++) {
        const a = vis[(off + i - 1) % vis.length], b = vis[(off + i) % vis.length];
        if (idx.get(b[0] + '-' + b[1]) !== ((idx.get(a[0] + '-' + a[1]) + t.dir) % n + n) % n) br++;
      }
      best = Math.min(best, br);
    }
    info.seqAll = vis.length - 1; info.seqOk = vis.length - 1 - best;
  }
  // 답이 있을 수 있는데 강제로 넣은 시간(칸보다 시간이 많은 사람·특별실 몫은 빼고 센다)
  const missU = [...forced, ...unplaced].filter(u => !over.some(o => o.ts.includes(u.t)));
  return { grid, warn, notes, bad, rows, spare, unplaced: unplaced.map(u => ({ t: u.t.id, g: u.g, c: u.c, len: u.len })),
    miss: missU.reduce((a, u) => a + u.len, 0), missT: [...new Set(missU.map(u => u.t.id))] };
}

// 배치 결과를 '지난 배치'로 저장할 모양으로 줄인다. { 칸: '과목' 또는 '과목|줄' }
function baseOf(plan) {
  const out = {};
  for (const [k, v] of Object.entries(plan.grid)) if (v.s) out[k] = v.t ? v.s + '|' + v.t : v.s;
  return out;
}

/* ---------- 빈 곳 찾기 ---------- */
// 수업 한 시간을 새로 넣을 수 있는 자리인지 학급 칸마다 판정한다.
// q = { t: 줄 id 또는 null(담임·외부), r: 특별실 id('' 없음, undefined 줄에 정해 둔 대로), classes: [[학년, 반], ...] 또는 null(전체),
//       swap: 그 칸에 있던 수업과 맞바꾸는 경우(그 칸의 수업은 따지지 않는다) }
// 결과: { 'g-c-d-p': { lv: 'ok' 바로 가능 | 'move' 다른 수업을 옮기면 가능 | 'no' 불가, why: 이유 } }
function findSlots(S, plan, q) {
  const row = id => (S.teachers || []).find(x => x.id === id);
  const t = q.t ? row(q.t) || null : null, res = resKeys(S, t, q.r);
  const occ = {};   // 자원 → 요일·교시 → 쓰고 있는 학급 칸
  for (const [k, v] of Object.entries(plan.grid)) {
    if (!v.s) continue;
    const [, , d, p] = k.split('-').map(Number);
    for (const r of resKeys(S, v.t ? row(v.t) : null, v.r || '')) (occ[r] ||= {})[d * P + p] = k;
  }
  const memo = pr => pr.memo ? ', ' + pr.memo : '';
  const out = {}, list = [];
  if (q.classes) list.push(...q.classes); else for (let g = 1; g <= G; g++) for (let c = 1; c <= S.classes[g - 1]; c++) list.push([g, c]);
  for (const [g, c] of list) for (let d = 0; d < ND; d++) for (let p = 0; p < (S.periods[g - 1]?.[d] || 0); p++) {
    if (c > S.classes[g - 1]) continue;
    const k = key(g, c, d, p), v = plan.grid[k], pr = S.protect?.[k];
    const no = why => { out[k] = { lv: 'no', why }; };
    if (t && pr?.lv === 'hard') { no('비워 둘 시간(절대 넣지 않기' + memo(pr) + ')'); continue; }
    if (v?.m && !q.swap) { no('직접 고정한 칸'); continue; }
    if (t && v?.t === t.id) { no('이미 ' + t.name + ' 수업이 있는 칸'); continue; }
    if (t && Array.isArray(t.days) && t.days[d] === false) { no(t.name + ': 수업 요일이 아님'); continue; }
    const moves = []; let stop = '';
    for (const r of res) {
      const k2 = occ[r]?.[d * P + p]; if (!k2 || k2 === k) continue;
      const [g2, c2] = k2.split('-');
      const txt = r[0] === 'p' ? `${r.slice(2)} 선생님이 그 시간에 ${g2}-${c2} 수업` : `${g2}-${c2} 학급이 그 시간에 ${r[0] === 'r' ? roomOf(S, r.slice(2)).name : row(r.slice(2))?.name || '특별실'} 사용`;
      if (plan.grid[k2].m) { stop = txt + '(고정한 칸)'; break; }
      moves.push(txt + '(옮겨야 함)');
    }
    if (stop) { no(stop); continue; }
    if (v?.t && !q.swap) moves.push(`이 칸의 ${row(v.t)?.name || '전담'} 수업을 다른 시간으로 옮겨야 함`);
    if (t && pr?.lv === 'soft') moves.push('비워 둘 시간(가능하면 피하기' + memo(pr) + ')');
    out[k] = moves.length ? { lv: 'move', why: moves.join(' · ') } : { lv: 'ok', why: v?.s ? '담임 수업 시간' : '비어 있는 칸' };
  }
  return out;
}

const TT = { DAYS, ND, P, G, NCOL, key, uid, int, kc, sample, normalize, parseCls, classesOf, rowHours, roomOf, resKeys, eff, slots, generate, baseOf, findSlots };
if (typeof module !== 'undefined' && module.exports) module.exports = TT; else root.TT = TT;
})(typeof window !== 'undefined' ? window : globalThis);
