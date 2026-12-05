/* 화면, 입력, 저장. 배치 계산은 js/engine.js(TT)에 있다. */
'use strict';
const { DAYS, MAXP, G, NCOL, key, uid, kc, fmtH, wLabel, cellParts } = TT;
const LS = 'elem-timetable-v1', FILE = '시간표-데이터.json';
const EMBEDDED = (() => { try { return window.self !== window.top; } catch { return true; } })();
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 상태 ---------- */
const sample = TT.sample;
let state = sample(), plan = { grid: {}, warn: [], bad: new Set(), rows: {}, spare: [], unplaced: [] };
// 전체 보기에서 하는 작업: edit 고치기, swap 맞바꾸기, move 옮기기, find 빈 곳 찾기
let mode = 'edit', focusT = null, sel = null, mv = null, mvDir = 1, findCls = '';
let stName = '', stOne = true, stK = '', stmap = {};   // 외부 수업 넣기: 이름, 한 사람인지, 이름을 정하면 넣을 칸, 칸별 판정
let flash = null, hover = null;            // 상태 줄에 잠깐 보여 줄 글
let smap = {}, fmap = {};                  // 맞바꾸기·빈 곳 찾기 판정
let drawer = { kind: '', k: '' };          // 오른쪽 서랍: cell 칸 고치기, check 배치 점검
let classGrade = 3, deltaMode = false, quickMsg = '', quickOk = false, setTab = 'rows', lastRoute = '', wantFocus = true;
const undo = [], redo = []; let snap = '';

function resetPick() { sel = null; mv = null; hover = null; }
function loadState(data) {
  const s = TT.normalize(data);
  if (!s) return false;
  if (s.sample) s.periods = TT.sample().periods;   // 예시 그대로인 데이터는 새 기본 교시로 맞춘다
  state = s; focusT = null; resetPick(); drawer = { kind: '', k: '' };
  return true;
}
const subj = id => state.subjects.find(s => s.id === id);
const teacher = id => state.teachers.find(t => t.id === id);
const room = id => TT.roomOf(state, id);
const eff = (sid, g) => TT.eff(state, sid, g);
const slots = g => TT.slots(state, g);
const KIND = { jd: '전담', co: '협력강사', fac: '담임 수업(특별실 사용)' };
const tHours = t => TT.rowHours(state, t);
const tlOf = (pl = plan, st = state) => pl?.timeline || TT.dayTimeline(st);
const tcol = t => `--tc:var(--t${((t.color % NCOL) + NCOL) % NCOL})`;
const tcolVar = (t, v = '--tc') => `${v}:var(--t${((t.color % NCOL) + NCOL) % NCOL})`;
const cellName = k => { const [g, c, d, p] = k.split('-').map(Number); return `${g}-${c} ${DAYS[d]} ${p + 1}교시`; };
const classOf = k => k.split('-').slice(0, 2).join('-');
const timeOf = k => k.split('-').slice(2).join('-');
// 배치한 결과를 '지난 배치'로 함께 저장한다. 다음에 칸을 고칠 때 나머지 수업이 제자리에 남는다.
function generate() { plan = TT.generate(state); state.base = TT.baseOf(plan); snap = JSON.stringify(state); }
function dropBase(id) {
  if (!state.base) return;
  for (const k in state.base) if (state.base[k].split(';').some(x => x.endsWith('|' + id))) delete state.base[k];
}
// 전담·강사 수업 가운데 자리가 달라진 시간 수
function moved(a, b, skip) {
  const sig = v => cellParts(v).map(x => `${x.w}:${x.t || ''}:${(x.co || []).map(c => c.t).join(',')}`).join(';');
  let n = 0;
  for (const [k, v] of Object.entries(b.grid)) if (cellParts(v).some(x => x.t || x.co?.length) && !(skip && skip.has(k)) && sig(a.grid[k]) !== sig(v)) n++;
  return n;
}
const shown = () => mode === 'move' && mv ? mv.plan : mode === 'cmp' && cmpSide === 'alt' && cmpC?.pl ? cmpC.pl : plan;

/* ---------- 그리기 ---------- */
function partDesc(e) {
  if (!e) return { s: null, t: null, r: null, coNames: [], who: '빈 시간', short: '' };
  const s = subj(e.s), t = teacher(e.t), r = room(e.r);
  const coList = (e.co || []).map(x => teacher(x.t)).filter(Boolean);
  const coNames = coList.map(x => x.name);
  let who = t ? (kc(t) === 'co' ? `${t.name}(협력) + 담임 임장` : kc(t) === 'fac' ? `담임 · ${r ? r.name : t.name} 사용` : `${t.name}(전담)`) : s ? '담임' : '빈 시간';
  if (coNames.length) who += ` + ${coNames.join(', ')}(협력)`;
  return { s, t, r, coList, coNames, who, short: s ? s.short : e.memo ? [...e.memo].slice(0, 2).join('') : '' };
}
function cellInfo(g, c, d, p, pl = plan) {
  const k = key(g, c, d, p);
  if (p >= state.periods[g - 1][d]) return { k, cls: 'off', txt: '', title: '', style: '', mark: '' };
  const v = pl.grid[k], pr = state.protect[k], tl = tlOf(pl);
  const sl = tl.slotOf(g, p), slNote = tl.staggered && sl.split ? `(${sl.label})` : '';
  if (v?.split) {
    const o = partDesc(v.odd), e = partDesc(v.even);
    let cls = 'split';
    if (v.odd?.m || v.even?.m) cls += ' fx';
    if (v.odd?.memo || v.even?.memo) cls += ' memo';
    if (pl.bad.has(k)) cls += ' bad';
    const st = [o.t ? tcolVar(o.t, '--tc') : '--tc:var(--surface)', e.t ? tcolVar(e.t, '--tc2') : '--tc2:var(--surface)'].join(';');
    const hasCo = !!(o.coNames?.length || e.coNames?.length);
    const title = `${g}-${c} ${DAYS[d]} ${p + 1}교시${slNote} · [홀수주] ${o.s ? o.s.name : '빈 시간'} (${o.who}) / [짝수주] ${e.s ? e.s.name : '빈 시간'} (${e.who})`
      + (pr ? ` · 비워 둘 시간(${pr.lv === 'hard' ? '절대 넣지 않기' : '가능하면 피하기'}${pr.memo ? ', ' + pr.memo : ''})` : '') + (pl.bad.has(k) ? ' · 같은 시간에 겹침' : '');
    const txt = `${o.short || '-'}/${e.short || '-'}`;
    const mark = (pr ? `<i class="pm ${pr.lv === 'hard' ? 'hard' : 'soft'}"></i>` : '') + (hasCo ? '<i class="comk">+</i>' : '');
    return { k, cls, txt, title, style: st, mark, v, s: o.s || e.s, t: o.t || e.t, r: o.r || e.r, split: { o, e } };
  }
  const d0 = partDesc(v), { s, t, r, coNames } = d0;
  let cls = v && !v.s && v.memo ? 'ext' : !v || !v.s ? 'free' : t ? kc(t) : 'hr';
  if (v?.m && cls !== 'ext') cls += ' fx';
  if (v?.memo && cls !== 'ext') cls += ' memo';
  if (pl.bad.has(k)) cls += ' bad';
  const title = `${g}-${c} ${DAYS[d]} ${p + 1}교시${slNote} · ${s ? s.name : '비어 있음'} · ${d0.who}${r && !(t && kc(t) === 'fac') ? ' · ' + r.name : ''}${v?.memo ? ' · ' + v.memo : ''}`
    + (v?.f === 2 ? ' · 자리가 없어 하루 최대 시간을 넘겨 넣은 수업' : v?.f ? ' · 시간이 모자라 다른 반 수업과 겹치게 넣은 수업' : '')
    + (pr ? ` · 비워 둘 시간(${pr.lv === 'hard' ? '절대 넣지 않기' : '가능하면 피하기'}${pr.memo ? ', ' + pr.memo : ''})` : '') + (pl.bad.has(k) ? ' · 같은 시간에 겹침' : '');
  const mark = (pr ? `<i class="pm ${pr.lv === 'hard' ? 'hard' : 'soft'}"></i>` : '') + (coNames?.length ? '<i class="comk">+</i>' : '');
  return { k, cls, txt: d0.short, title, style: t ? tcol(t) : '', mark, v, s, t, r, coNames };
}
const LVWORD = { ok: '바로 됩니다', move: '다른 수업을 옮기면 됩니다', no: '안 됩니다', on: '넣은 칸' };
// 전체 표의 한 칸. 지금 하는 작업에 따른 표시(고른 칸, 흐리게, 가능·불가)를 더한다.
function cellHasT(v, tid) {
  return !!tid && cellParts(v).some(pt => pt.t === tid || (pt.co || []).some(c => c.t === tid));
}
function cellView(g, c, d, p, pl) {
  const x = cellInfo(g, c, d, p, pl);
  if (x.cls === 'off') return x;
  const k = x.k, mine = cellHasT(x.v, focusT);
  if (drawer.k === k) x.cls += ' sel';
  if (mode === 'swap' && sel) {
    const m = smap[k];
    if (k === sel) x.cls += ' sel'; else x.cls += ' s-' + (m ? m.lv : 'no');
    if (m) x.title += ` · 맞바꾸기: ${LVWORD[m.lv]}${m.why ? '(' + m.why + ')' : ''}`;
  } else if (mode === 'move' && focusT) {
    if (mine) { if (pl !== plan) x.cls += ' pv'; }
    else x.cls += pl !== plan && mv.chg.has(k) ? ' chg' : ' dim2';
  } else if (mode === 'find') {
    const m = fmap[k];
    x.cls += ' f-' + (m ? m.lv : 'no');
    if (m) x.title += ` · 넣기: ${LVWORD[m.lv]}(${m.why})`;
  } else if (mode === 'stamp' && stName) {
    const m = stmap[k];
    x.cls += !m || m.lv === 'no' ? ' f-no' : m.lv === 'on' ? ' f-on' : '';
    if (m) x.title += ` · ${stName}: ${m.why}`;
  } else if (mode === 'cmp' && cmpD) x.cls += cmpT.has(k) ? ' cdiff' : cmpD.has(k) ? ' cdiff2' : ' dim2';
  else if (focusT && !mine) x.cls += ' dim';
  return x;
}
// 표를 새로 만들지 않고 칸만 다시 칠한다(마우스를 올려 미리 볼 때)
function paint(pl = shown()) {
  const keep = state, vs = cmpView(); if (vs) state = vs;
  try { paintIn(pl); } finally { state = keep; }
}
function paintIn(pl) {
  for (const td of document.querySelectorAll('#view .mx td[data-k]')) {
    const [g, c, d, p] = td.dataset.k.split('-').map(Number), x = cellView(g, c, d, p, pl);
    const isD0 = td.dataset.d0 === '1';
    const cls = x.cls + (isD0 ? ' d0' : ''), html = esc(x.txt) + x.mark;
    if (td.className !== cls) td.className = cls;
    if ((td.getAttribute('style') || '') !== x.style) td.setAttribute('style', x.style);
    if (td._h !== html) { td.innerHTML = html; td._h = html; }
    if (td.title !== x.title) td.title = x.title;
  }
}
function chips() {
  return state.teachers.map(t => `<button class="tchip ${kc(t)}" style="${tcol(t)}" data-act="focus" data-t="${t.id}" aria-pressed="${focusT === t.id}"
    title="${esc(`${t.name} · ${KIND[kc(t)]}${t.pair ? '(함께 들어가기)' : ''} · ${subj(t.subj)?.name || '과목 없음'}${t.week ? ' · ' + wLabel(t.week) : ''} · 주 ${fmtH(tHours(t))}시간`)}"><i></i>${esc(t.name)} <small>${t.grades.join('·')}학년${t.week ? '·' + (t.week === 'odd' ? '홀' : '짝') : ''}${t.pair ? '·함께' : ''}</small></button>`).join('');
}
const MODES = { swap: '두 칸 바꾸기', move: '시간 옮기기', find: '빈 곳 찾기', cmp: '안 비교', stamp: '외부 수업 넣기' };
function viewAll() {
  const keep = state, vs = cmpView(); if (vs) state = vs;
  try { return viewAllIn(); } finally { state = keep; }
}
function viewAllIn() {
  const pl = shown(), tl = tlOf(pl);
  let head1 = '<th class="cl" rowspan="2">학급</th>', head2 = '';
  DAYS.forEach(d => {
    head1 += `<th class="dh d0" colspan="${tl.ns}">${d}</th>`;
    tl.slots.forEach((sl, si) => { head2 += `<th class="${si ? '' : 'd0'}${sl.split ? ' st' : ''}" title="${esc(sl.label)}">${esc(sl.mxShort || sl.short)}</th>`; });
  });
  let rows = '';
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) {
    rows += `<tr class="${c === 1 ? 'gs' : ''}"><th class="cl">${g}-${c}</th>`;
    for (let d = 0; d < 5; d++) tl.slots.forEach((sl, si) => {
      const d0 = si === 0;
      const active = sl.p < state.periods[g - 1][d] && tl.slotOf(g, sl.p).idx === sl.idx;
      if (!active) {
        const why = sl.split && sl.p < state.periods[g - 1][d] ? `${g}학년 점심시간` : '';
        rows += `<td class="off${d0 ? ' d0' : ''}"${why ? ` title="${esc(why)}"` : ''}></td>`;
        return;
      }
      const x = cellView(g, c, d, sl.p, pl);
      rows += x.cls === 'off' ? `<td class="off${d0 ? ' d0' : ''}"></td>`
        : `<td class="${x.cls}${d0 ? ' d0' : ''}" style="${x.style}" data-k="${x.k}" data-d0="${d0 ? 1 : 0}" tabindex="0" title="${esc(x.title)}">${esc(x.txt)}${x.mark}</td>`;
    });
    rows += '</tr>';
  }
  let fc = '';
  if (mode === 'find') {
    fc = '<label class="lab">학급 <select id="fC" data-f="fclass"><option value="">맡은 학급 전체</option>';
    for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) fc += `<option value="${g}-${c}" ${findCls === g + '-' + c ? 'selected' : ''}>${g}-${c}</option>`;
    fc += '</select></label>';
  }
  if (mode === 'stamp') fc = (state.stamps || []).slice(0, 6).map(x => `<button class="btn small" data-act="stPick" data-v="${esc(x)}" aria-pressed="${x === stName}">${esc(x)}</button>`).join('')
    + '<input id="stIn" class="stin" type="text" maxlength="12" placeholder="새 이름 적고 Enter" aria-label="외부 수업 이름">'
    + `<label class="chk"><input type="checkbox" data-f="stone" ${stOne ? 'checked' : ''}>같은 시간 한 반만</label>`;
  const nw = plan.warn.length;
  return `<div class="bar noprint">
      ${MODES[mode] ? `<span class="task">${MODES[mode]}</span><button class="btn small" data-act="done">끝내기 (Esc)</button>` : ''}${fc}
      <span class="sp"></span>
      ${tl.staggered ? '<span class="chip info" title="학년별 점심 시차(2부제 급식)를 반영해 4교시를 나눠 표시합니다">2부제 급식</span>' : ''}
      ${tl.mp > 6 ? `<span class="chip info">${tl.mp}교시</span>` : ''}
      <button class="chip ${nw ? 'bad' : 'ok'}" data-act="check">${nw ? '경고 ' + nw + '건' : '경고 없음'}</button>${plan.bad.size ? `<span class="chip bad">겹침 ${plan.bad.size}칸</span>` : ''}
      ${mode === 'stamp' ? '' : '<button class="btn small" data-act="stamp" title="상담처럼 갑자기 들어온 수업을 담임 시간에 바로 넣습니다">외부 수업 넣기</button>'}
      <button class="btn small" data-act="alts">안 저장·비교${alts().length ? ' (' + alts().length + ')' : ''}</button>
      <button class="btn small" data-act="fresh" title="직접 고정한 칸은 그대로 두고 나머지를 처음부터 다시 배치합니다">처음부터 다시 배치</button>
      <button class="btn small" data-act="copy">표 복사</button>${EMBEDDED ? '' : '<button class="btn small" data-act="xlsx">엑셀 파일</button><button class="btn small" data-act="print">인쇄</button>'}
    </div>
    <div class="bar noprint">${chips()}</div>
    <div class="status noprint" id="status" role="status"></div>
    <div class="mxwrap"><table class="mx"><colgroup><col class="cc">${'<col>'.repeat(5 * tl.ns)}</colgroup><thead><tr>${head1}</tr><tr>${head2}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="bar legend"><span><b class="jd" style="--tc:var(--t4)"></b>전담(색 = 선생님)</span><span><b class="co" style="--tc:var(--t6)"></b>협력강사 + 담임 임장</span>
      <span><b class="fac" style="--tc:var(--t9)"></b>담임 수업(특별실 사용)</span><span><b class="split" style="--tc:var(--t2);--tc2:var(--t4)"></b>격주(홀/짝)</span><span><b class="hr"></b>담임</span><span><b class="free"></b>빈 시간</span><span><b class="hr fx"></b>직접 고정한 칸</span><span><b class="ext"></b>외부 수업</span>
      <span><b class="hr"><i class="pm hard"></i></b>비워 둘 시간</span><span><b class="hr"><i class="comk">+</i></b>함께 들어가기</span><span><b class="off"></b>수업 없음/점심</span></div>`;
}
// 표가 한 화면에 들어가도록 줄 높이를 맞춘다. 학급이 많아 너무 낮아지면 읽을 만한 높이로 두고 표 안에서 스크롤한다.
function fitMatrix() {
  const w = $('.mxwrap'), tb = w && w.querySelector('table'); if (!tb) return;
  const n = tb.tBodies[0].rows.length; if (!n) return;
  const h = Math.floor((w.clientHeight - tb.tHead.offsetHeight - 1) / n * 10) / 10;
  tb.style.setProperty('--rh', (h >= 16 ? h : 20) + 'px');
}
function statusInfo() {
  const t = teacher(focusT);
  if (mode === 'swap') return sel
    ? { txt: `${cellName(sel)} 칸을 골랐습니다. 같은 반에서 맞바꿀 칸을 누르세요. 초록 테두리는 바로 되고, 점선은 다른 수업이 함께 움직입니다.`, acts: '<button class="btn small" data-act="unsel">첫 칸 다시 고르기</button>' }
    : { txt: '바꿀 첫 칸을 누르세요. 그다음 같은 반에서 바꿀 칸을 누르면 됩니다.' };
  if (mode === 'move') {
    if (!t) return { txt: '옮길 선생님을 고르세요. 위의 이름이나 표에서 그 선생님 수업을 누르면 됩니다.' };
    if (t.pair) return { cls: 'move', txt: `${t.name}은(는) 함께 들어가기 줄이라 단독으로 옮길 수 없습니다. 짝이 되는 전담 선생님의 시간을 옮겨 주세요.` };
    if (!mv) return { txt: `${t.name} 수업을 옮깁니다. 시작할 칸에 마우스를 올리면 미리 보이고, 누르면 그 자리에 잡아 둡니다. 방향키로 한 칸씩 밀 수 있습니다(←→ 시작 시간, ↑↓ 시작 반, R 순서 뒤집기).`,
      acts: t.start || t.sd || t.sp ? '<button class="btn small" data-act="mvAuto">자동 배치로 돌리기</button>' : '' };
    const cl = TT.classesOf(state, t), [g, c] = cl[mv.cur.idx] || [], info = mv.plan.rows[t.id], lack = info ? info.want - info.placed : 0;
    return { cls: lack > 0 ? 'move' : '',
      txt: `${t.name}: ${g}-${c}부터 ${DAYS[mv.cur.d]} ${mv.cur.p + 1}교시에 시작, ${mv.cur.dir === 1 ? '반 번호가 커지는 순서' : '반 번호가 작아지는 순서'}${seqPct(info) ? '(순서대로 ' + seqPct(info) + ')' : ''}.`
        + (mv.n ? ` 다른 수업 ${mv.n}시간이 자리를 옮깁니다.` : ' 다른 수업은 그대로입니다.') + (lack > 0 ? ` ${lack}시간은 넣을 자리가 없습니다.` : '') + (mv.pin ? '' : ' 칸을 누르면 이 자리에 잡아 둡니다.'),
      acts: mv.pin ? '<button class="btn small primary" data-act="mvOk">이대로 정하기 (Enter)</button><button class="btn small" data-act="mvFlip">순서 뒤집기 (R)</button><button class="btn small" data-act="mvCancel">취소 (Esc)</button>' : '' };
  }
  if (mode === 'cmp' && cmpA) {
    const nm = esc(cmpA.name);
    return { cls: 'move', txt: `${cmpA.name}와 비교하는 중입니다. 전담·강사 수업이 다른 칸 ${cmpT ? cmpT.size : 0}개(굵은 테두리), 담임 수업만 다른 칸 ${cmpD ? cmpD.size - cmpT.size : 0}개(옅은 테두리). 지금 보는 것: ${cmpSide === 'alt' ? cmpA.name : '지금 시간표'}. Space 키로 번갈아 볼 수 있습니다.`,
      acts: `<span class="seg"><button data-act="cmpSide" data-v="now" aria-pressed="${cmpSide === 'now'}">지금</button><button data-act="cmpSide" data-v="alt" aria-pressed="${cmpSide === 'alt'}">${nm}</button></span><button class="btn small" data-act="altLoad" data-a="${cmpA.id}">이 안으로 바꾸기</button>` };
  }
  if (mode === 'stamp') {
    if (!stName) return { cls: 'move', txt: `위 칸에 넣을 외부 수업 이름(예: 상담)을 적고 Enter를 누르세요${state.stamps?.length ? '. 전에 쓴 이름은 단추로 고르면 됩니다' : ''}.` };
    let n = 0; for (const m of Object.values(stmap)) if (m.lv === 'on') n++;
    return { txt: `${stName} 넣는 중(${n}칸). 담임 시간 칸을 누르면 넣고, 넣은 칸(파란 테두리)을 다시 누르면 뺍니다. 흐린 칸(전담·강사 시간)은 넣을 수 없습니다.` };
  }
  if (mode === 'find') {
    let ok = 0, mvn = 0; for (const m of Object.values(fmap)) m.lv === 'ok' ? ok++ : m.lv === 'move' && mvn++;
    return { txt: t ? `${t.name} 수업 한 시간을 넣을 자리입니다. 초록 ${ok}칸은 바로 되고, 점선 ${mvn}칸은 다른 수업을 옮기면 됩니다. 칸을 누르면 넣습니다.`
      : `전담·강사 수업이 없어 담임 수업이나 외부 강의를 넣을 수 있는 자리입니다(초록 ${ok}칸). 위의 이름을 누르면 그 선생님 수업을 넣을 자리를 찾습니다.` };
  }
  if (t) return { txt: `${t.name} 수업만 진하게 보입니다.`,
    acts: `${t.pair ? '' : `<button class="btn small" data-act="toMove">${esc(t.name)} 시간 옮기기</button>`}<button class="btn small" data-act="toFind">수업 넣을 빈 곳 찾기</button>` };
  return { txt: (state.sample ? '예시 데이터로 채워 둔 화면입니다. 설정에서 우리 학교 값으로 바꾸면 바로 다시 배치됩니다. ' : '')
    + '칸을 누르면 할 일을 고르는 메뉴가 뜹니다. 위의 이름을 누르면 그 선생님 수업만 진하게 보입니다.' };
}
function renderStatus() {
  const el = $('#status'); if (!el) return;
  const s = hover || flash || statusInfo();
  el.className = 'status noprint' + (s.cls ? ' ' + s.cls : '');
  el.innerHTML = `<span class="txt" title="${esc(s.txt)}">${esc(s.txt)}</span>${s.acts ? `<span class="acts">${s.acts}</span>` : ''}`;
}
function mini(cellFn, rowLabels, staggered) {
  const labels = rowLabels || Array.from({ length: TT.maxP(state) }, (_, i) => String(i + 1));
  let h = `<table class="mini${staggered ? ' st' : ''}"><thead><tr><th></th>${DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
  for (let r = 0; r < labels.length; r++) {
    h += `<tr><th>${esc(labels[r])}</th>`;
    for (let d = 0; d < 5; d++) h += cellFn(d, r);
    h += '</tr>';
  }
  return h + '</tbody></table>';
}
const seqPct = r => r && r.seqAll ? Math.round(r.seqOk / r.seqAll * 100) + '%' : '';
// 이름이 같은 줄은 한 사람으로 묶는다(학년마다 시수가 다른 전담은 줄을 나눠 적는다)
function people() {
  const m = new Map();
  for (const t of state.teachers) if (kc(t) !== 'fac') { const n = t.name.trim(); if (!m.has(n)) m.set(n, []); m.get(n).push(t); }
  return [...m].map(([name, rows]) => ({ name, rows }));
}
const outBar = (v, extra = '') => EMBEDDED ? '' : `<span class="sp"></span>${extra}<button class="btn small" data-act="hwpx" data-v="${v}">한글 파일(.hwpx)</button><button class="btn small" data-act="print">인쇄</button>`;
function viewTeachers() {
  const ppl = people();
  if (!ppl.length) return `<div class="empty">등록된 전담 교사나 강사가 없습니다. <a href="#setup">설정</a>에서 추가하세요.</div>`;
  const tl = tlOf(), by = {};
  const addHit = (tid, g, c, d, sIdx, k, w, isCo) => {
    ((by[tid] ||= {})[d + '-' + sIdx] ||= []).push({ g, c, k, w, isCo });
  };
  for (const [k, v] of Object.entries(plan.grid)) {
    const [g, c, d, p] = k.split('-').map(Number), sIdx = tl.slotOf(g, p).idx;
    for (const pt of cellParts(v)) {
      if (pt.t) addHit(pt.t, g, c, d, sIdx, k, pt.w, false);
      if (pt.co) for (const co of pt.co) addHit(co.t, g, c, d, sIdx, k, pt.w, true);
    }
  }
  const labels = tl.slots.map(s => s.short);
  return `<div class="bar noprint"><span class="muted">한글 파일은 A4 한 쪽에 한 사람씩 큰 표로 만듭니다.</span>${outBar('teachers')}</div><div class="pane"><div class="cards">${ppl.map(({ name, rows }) => {
    const m = {}, offSets = rows.map(t => new Set(t.off || []));
    let n = 0, want = 0, ok = 0, all = 0;
    for (const t of rows) {
      for (const [ds, arr] of Object.entries(by[t.id] || {})) {
        for (const x of arr) { (m[ds] ||= []).push({ ...x, t }); n += x.w ? 0.5 : 1; }
      }
      want += tHours(t); const r = plan.rows[t.id]; if (r) { ok += r.seqOk; all += r.seqAll; }
    }
    n = Math.round(n * 10) / 10; want = Math.round(want * 10) / 10;
    const t0 = rows[0], sj = [...new Set(rows.map(t => subj(t.subj)?.name || '?'))].join('·');
    return `<section class="card"><h3><span class="sw ${kc(t0)}" style="${tcol(t0)}"></span>${esc(name)}
      <small class="${n !== want ? 'w' : ''}">${kc(t0) === 'co' ? '협력강사' : '전담'} · ${esc(sj)} · 주 ${fmtH(n)}${n !== want ? '/' + fmtH(want) : ''}시간${all ? ' · 순서 ' + Math.round(ok / all * 100) + '%' : ''}</small></h3>
      ${mini((d, si) => {
        const arr = m[d + '-' + si], sl = tl.slots[si];
        if (!arr || !arr.length) {
          const blk = rows.every((t, i) => !t.days[d] || TT.isOff(offSets[i], d, sl));
          return blk ? '<td class="blk" title="수업 불가">불가</td>' : '<td></td>';
        }
        const x = arr[0];
        if (arr.length === 1) {
          const sub = [x.w ? wLabel(x.w) : '', x.isCo ? '함께' : ''].filter(Boolean).join('·');
          return `<td class="${kc(x.t)}${plan.bad.has(x.k) ? ' bad' : ''}${drawer.k === x.k ? ' sel' : ''}" style="${tcol(x.t)}" data-k="${x.k}" tabindex="0">${x.g}-${x.c}${sub ? `<small>${esc(sub)}</small>` : ''}</td>`;
        }
        const odd = arr.find(a => a.w === 'odd') || arr[0], even = arr.find(a => a.w === 'even') || arr[1];
        const txt = `${odd.g}-${odd.c}/${even.g}-${even.c}`;
        const bad = arr.some(a => plan.bad.has(a.k)) ? ' bad' : '';
        return `<td class="split${bad}${drawer.k === odd.k ? ' sel' : ''}" style="${tcolVar(odd.t, '--tc')};${tcolVar(even.t, '--tc2')}" data-k="${odd.k}" tabindex="0" title="${esc(`홀수주 ${odd.g}-${odd.c} / 짝수주 ${even.g}-${even.c}`)}">${txt}<small>홀/짝</small></td>`;
      }, labels, tl.staggered)}</section>`;
  }).join('')}</div>
  <p class="note">순서는 반 차례대로(예: 1반 다음 2반) 이어진 비율입니다. 이름이 같으면 한 사람의 시간표로 합쳐 보여 줍니다. 칸을 누르면 고칠 수 있습니다.</p></div>`;
}
function viewRooms() {
  const tl = tlOf(), labels = tl.slots.map(s => s.short), cards = [];
  const card = (title, sub, m, offSet) => `<section class="card"><h3>${esc(title)}<small>${esc(sub)}</small></h3>${mini((d, si) => {
    const arr = m[d + '-' + si], sl = tl.slots[si];
    if (!arr || !arr.length) return offSet && TT.isOff(offSet, d, sl) ? '<td class="blk" title="방과후·돌봄 등 사용 불가">불가</td>' : '<td></td>';
    if (arr.length === 1) {
      const x = arr[0], st = x.t ? tcol(x.t) : '';
      const nm = (x.t && kc(x.t) !== 'fac' ? x.t.name : '담임') + (x.w ? '·' + (x.w === 'odd' ? '홀' : '짝') : '');
      return `<td class="${x.t ? kc(x.t) : 'hr'}${plan.bad.has(x.k) ? ' bad' : ''}${drawer.k === x.k ? ' sel' : ''}" style="${st}" data-k="${x.k}" tabindex="0">${x.g}-${x.c}<small>${esc(nm)}</small></td>`;
    }
    const odd = arr.find(a => a.w === 'odd') || arr[0], even = arr.find(a => a.w === 'even') || arr[1];
    const bad = arr.some(a => plan.bad.has(a.k)) ? ' bad' : '';
    const st = `${odd.t ? tcolVar(odd.t, '--tc') : '--tc:var(--surface)'};${even.t ? tcolVar(even.t, '--tc2') : '--tc2:var(--surface)'}`;
    return `<td class="split${bad}${drawer.k === odd.k ? ' sel' : ''}" style="${st}" data-k="${odd.k}" tabindex="0" title="${esc(`홀수주 ${odd.g}-${odd.c} / 짝수주 ${even.g}-${even.c}`)}">${odd.g}-${odd.c}/${even.g}-${even.c}<small>홀/짝</small></td>`;
  }, labels, tl.staggered)}</section>`;
  for (const r of state.rooms) {
    const m = {}, who = new Set(), offSet = new Set(r.off || []); let n = 0;
    for (const [k, v] of Object.entries(plan.grid)) {
      const [g, c, d, p] = k.split('-').map(Number), sIdx = tl.slotOf(g, p).idx;
      for (const pt of cellParts(v)) {
        const wt = pt.w ? 0.5 : 1;
        if (pt.r === r.id) {
          const t = teacher(pt.t);
          (m[d + '-' + sIdx] ||= []).push({ g, c, k, t, w: pt.w });
          n += wt; who.add(t && kc(t) !== 'fac' ? t.name : '담임');
        }
        if (pt.co) for (const co of pt.co) if (co.r === r.id && co.r !== pt.r) {
          const t = teacher(co.t);
          (m[d + '-' + sIdx] ||= []).push({ g, c, k, t, w: pt.w });
          n += wt; if (t) who.add(t.name);
        }
      }
    }
    n = Math.round(n * 10) / 10;
    cards.push(card(r.name, `주 ${fmtH(n)}시간 사용${who.size ? ' · ' + [...who].join(', ') : ''}${offSet.size ? ` · 불가 ${offSet.size}칸` : ''}`, m, offSet));
  }
  for (const t of state.teachers) if (kc(t) === 'fac' && !room(t.room)) {
    const m = {}; let n = 0;
    for (const [k, v] of Object.entries(plan.grid)) {
      const [g, c, d, p] = k.split('-').map(Number), sIdx = tl.slotOf(g, p).idx;
      for (const pt of cellParts(v)) if (pt.t === t.id) { (m[d + '-' + sIdx] ||= []).push({ g, c, k, t, w: pt.w }); n += pt.w ? 0.5 : 1; }
    }
    cards.push(card(t.name, `주 ${fmtH(Math.round(n * 10) / 10)}시간 사용 · 담임`, m, new Set(t.off || [])));
  }
  if (!cards.length) return `<div class="empty">등록된 특별실이 없습니다. <a href="#setup">설정</a>의 '특별실'에서 과학실, 체육관 같은 곳을 추가하고 '전담·강사'에서 쓸 곳을 고르세요.</div>`;
  return `<div class="bar noprint"><span class="muted">한글 파일은 A4 한 쪽에 한 곳씩 큰 표로 만듭니다.</span>${outBar('rooms')}</div><div class="pane"><div class="cards">${cards.join('')}</div>
  <p class="note">한 특별실은 한 시간에 한 학급만 씁니다. 2부제 급식이면 4교시 저·고학년 시간에 각각 한 반씩, 격주 수업이면 홀수주·짝수주에 각각 한 반씩 쓸 수 있습니다.</p></div>`;
}
function viewClasses() {
  const g = classGrade, mp = Math.max(1, ...state.periods[g - 1]);
  const labels = Array.from({ length: mp }, (_, i) => String(i + 1));
  let tabs = ''; for (let i = 1; i <= G; i++) if (state.classes[i - 1]) tabs += `<button data-act="grade" data-g="${i}" aria-pressed="${i === g}">${i}학년</button>`;
  let cards = '';
  for (let c = 1; c <= state.classes[g - 1]; c++) cards += `<section class="card"><h3>${g}학년 ${c}반<small>점심 ${state.lunch[g - 1]}교시 뒤</small></h3>${mini((d, p) => {
    const x = cellInfo(g, c, d, p);
    if (x.cls === 'off') return '<td class="off"></td>';
    let sub = '';
    if (x.split) {
      const oNm = x.split.o.t ? x.split.o.t.name : '', eNm = x.split.e.t ? x.split.e.t.name : '';
      sub = oNm || eNm ? `${oNm || '담'}/${eNm || '담'}` : '홀/짝';
    } else if (x.t) {
      sub = kc(x.t) === 'fac' && x.r ? x.r.name : x.t.name;
      if (x.coNames?.length) sub += '+' + x.coNames.join(',');
    } else if (x.v?.memo) sub = x.v.memo;
    return `<td class="${x.cls}${drawer.k === x.k ? ' sel' : ''}" style="${x.style}" data-k="${x.k}" tabindex="0" title="${esc(x.title)}">${esc(x.txt)}${sub ? `<small>${esc(sub)}</small>` : ''}${x.mark}</td>`;
  }, labels, false)}</section>`;
  return `<div class="bar noprint"><div class="seg" role="group" aria-label="학년">${tabs}</div>${outBar('grade', EMBEDDED ? '' : `<button class="btn small" data-act="hwpx" data-v="classes">한글 파일(전 학년)</button>`).replace('한글 파일(.hwpx)', `한글 파일(${g}학년)`)}</div><div class="pane"><div class="cards">${cards}</div></div>`;
}

/* ---------- 설정 ---------- */
const SETTABS = [['rows', '전담·강사'], ['classes', '학급·교시'], ['hours', '주당 시수'], ['rooms', '특별실'], ['save', '저장·불러오기']];
const gradeHead = () => Array.from({ length: G }, (_, i) => `<th>${i + 1}학년</th>`).join('');
const advOpen = new Set(), roomOffOpen = new Set(), tOffOpen = new Set();
const hasAdv = t => !!(t.start || t.sd || t.sp || t.dir === -1 || t.maxDay || t.days.some(x => !x) || t.week || t.block || t.pair || (t.off && t.off.length));
function offGridHtml(kind, id, offArr) {
  const tl = tlOf(), set = new Set(offArr || []);
  const head = `<tr><th title="요일이나 교시를 누르면 한 줄 전체를 켜고 끕니다">불가</th>${DAYS.map((dn, d) => `<th data-act="offDay" data-k="${kind}" data-id="${id}" data-d="${d}" title="${dn}요일 전체 토글">${dn}</th>`).join('')}</tr>`;
  const body = tl.slots.map(sl => `<tr><th data-act="offSlot" data-k="${kind}" data-id="${id}" data-s="${sl.id}" title="${esc(sl.label)} 전체 토글">${esc(sl.short)}</th>${DAYS.map((_, d) => {
    const k = `${d}-${sl.id}`, on = set.has(k) || (!!sl.split && set.has(`${d}-${sl.p}`));
    return `<td><button type="button" data-act="offCell" data-k="${kind}" data-id="${id}" data-o="${k}" aria-pressed="${on}">${on ? '불가' : ''}</button></td>`;
  }).join('')}</tr>`).join('');
  return `<div class="offbox"><table class="offgrid"><thead>${head}</thead><tbody>${body}</tbody></table><div class="bar"><span class="muted">칸을 눌러 불가 시간을 켜고 끕니다. 요일·교시 제목을 누르면 한 줄 전체가 바뀝니다.</span>${set.size ? `<button type="button" class="btn small" data-act="offClear" data-k="${kind}" data-id="${id}">모두 풀기</button>` : ''}</div></div>`;
}
function setRows() {
  const pick = (id, f, t, cur, list, label) => `<select id="${id}_${t.id}" data-f="${f}" data-t="${t.id}" aria-label="${label}"><option value="0">자동</option>${list.map((x, i) => `<option value="${i + 1}" ${cur === i + 1 ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
  const mp = TT.maxP(state), pers = Array.from({ length: mp }, (_, i) => i + 1 + '교시');
  const pairNames = [...new Set(state.teachers.filter(x => kc(x) !== 'fac' && !x.pair).map(x => x.name.trim()).filter(Boolean))];
  const tch = state.teachers.map(t => {
    const r = plan.rows[t.id], want = tHours(t), short = r && r.placed + 1e-6 < want, open = advOpen.has(t.id), offOn = tOffOpen.has(t.id);
    const tags = [t.week ? (t.week === 'odd' ? '격주·홀' : '격주·짝') : '', t.pair ? '함께' : '', t.block === 1 ? '연강' : t.block === -1 ? '1시간씩' : '', t.off?.length ? `불가${t.off.length}` : ''].filter(Boolean);
    return `<tr>
    <td><span class="sw ${kc(t)}" data-o="sw_${t.id}" style="${tcol(t)};vertical-align:middle"></span>
      <input class="nm" type="text" id="tn_${t.id}" data-f="tname" data-t="${t.id}" value="${esc(t.name)}" aria-label="이름"></td>
    <td><select id="tk_${t.id}" data-f="tkind" data-t="${t.id}" aria-label="구분"><option value="jd" ${kc(t) === 'jd' ? 'selected' : ''}>전담</option><option value="co" ${kc(t) === 'co' ? 'selected' : ''}>협력강사(담임 임장)</option><option value="fac" ${kc(t) === 'fac' ? 'selected' : ''}>담임 수업(특별실)</option></select></td>
    <td><select id="tsj_${t.id}" data-f="tsubj" data-t="${t.id}" aria-label="과목">${subj(t.subj) ? '' : '<option value="" selected>과목 선택</option>'}${state.subjects.map(s => `<option value="${s.id}" ${s.id === t.subj ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></td>
    <td><input class="gr" type="text" inputmode="numeric" id="tg_${t.id}" data-f="tgrades" data-t="${t.id}" value="${t.grades.join('')}" placeholder="34" aria-label="담당 학년"></td>
    <td><input class="n" type="number" min="0" max="${MAXP}" id="th_${t.id}" data-f="th" data-t="${t.id}" value="${t.h}" aria-label="학급당 주 시수" title="${t.week ? `격주(${wLabel(t.week)}) ${t.h}시간 = 주 평균 ${fmtH(t.h * 0.5)}시간` : '학급당 매주 시수'}">${tags.map(x => `<span class="wktag">${esc(x)}</span>`).join('')}</td>
    <td><input class="cs" type="text" id="tc_${t.id}" data-f="tcls" data-t="${t.id}" value="${esc(t.cls)}" placeholder="전체" aria-label="담당 반"></td>
    <td><select id="tr_${t.id}" data-f="troom" data-t="${t.id}" aria-label="특별실"><option value="">없음</option>${state.rooms.map(x => `<option value="${x.id}" ${x.id === t.room ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td>
    <td data-o="tsum_${t.id}" class="${short || r?.forced ? 'neg' : ''}">${short ? fmtH(r.placed) + '/' : ''}${fmtH(want)}${r?.forced ? ` <small>겹침 ${fmtH(r.forced)}</small>` : ''}</td>
    <td><button class="btn small" data-act="adv" data-t="${t.id}" aria-expanded="${open}" title="격주, 함께 들어가기(원어민), 연속 수업, 불가 시간, 시작 반·요일·교시">${open ? '접기' : '자세히'}${!open && hasAdv(t) ? ' •' : ''}</button></td>
    <td><button class="btn x" data-act="delT" data-t="${t.id}" aria-label="${esc(t.name)} 삭제">×</button></td></tr>`
    + (open ? `<tr class="adv"><td colspan="10"><div class="advbox">
      <label>주기<select class="wk" id="tw_${t.id}" data-f="tweek" data-t="${t.id}"><option value="" ${!t.week ? 'selected' : ''}>매주</option><option value="odd" ${t.week === 'odd' ? 'selected' : ''}>격주 · 홀수주 (주 0.5시간)</option><option value="even" ${t.week === 'even' ? 'selected' : ''}>격주 · 짝수주 (주 0.5시간)</option></select></label>
      <label>연속 수업<select id="tb_${t.id}" data-f="tblock" data-t="${t.id}"><option value="0" ${!t.block ? 'selected' : ''}>과목 설정 따름</option><option value="1" ${t.block === 1 ? 'selected' : ''}>2시간 연속</option><option value="-1" ${t.block === -1 ? 'selected' : ''}>1시간씩</option></select></label>
      ${kc(t) !== 'fac' ? `<label>전담 수업에 함께 들어가기 (원어민 등)<select id="tp_${t.id}" data-f="tpair" data-t="${t.id}"><option value="" ${!t.pair ? 'selected' : ''}>단독 (또는 담임과 함께)</option><option value="@subj" ${t.pair === '@subj' ? 'selected' : ''}>같은 과목 전담 수업에 함께</option>${pairNames.filter(n => n !== t.name.trim()).map(n => `<option value="${esc(n)}" ${t.pair === n ? 'selected' : ''}>${esc(n)} 수업에 함께</option>`).join('')}</select></label>` : ''}
      <label>시작 반<input class="n" type="number" min="0" max="20" id="ts_${t.id}" data-f="tstart" data-t="${t.id}" value="${t.start || ''}" placeholder="자동"></label>
      <label>시작 요일${pick('tsd', 'tsd', t, t.sd, DAYS, '시작 요일')}</label>
      <label>시작 교시${pick('tsp', 'tsp', t, t.sp, pers, '시작 교시')}</label>
      <label>순서<select id="td_${t.id}" data-f="tdir" data-t="${t.id}"><option value="1" ${t.dir === 1 ? 'selected' : ''}>1반 → 끝 반</option><option value="-1" ${t.dir === -1 ? 'selected' : ''}>끝 반 → 1반</option></select></label>
      <label>하루 최대<input class="n" type="number" min="0" max="${MAXP}" id="tm_${t.id}" data-f="tmax" data-t="${t.id}" value="${t.maxDay || ''}" placeholder="자동"></label>
      <span class="advdays">수업 요일<span class="days">${DAYS.map((d, di) => `<label><input type="checkbox" id="ty_${t.id}_${di}" data-f="tday" data-t="${t.id}" data-d="${di}" ${t.days[di] ? 'checked' : ''}>${d}</label>`).join('')}</span></span>
      <button class="btn small" data-act="tOff" data-t="${t.id}" aria-expanded="${offOn}">불가 시간${t.off?.length ? ` (${t.off.length})` : ''}</button>
      <span class="muted">반 차례대로 이어진 비율 <b data-o="tseq_${t.id}">${seqPct(r) || '-'}</b></span></div>${offOn ? `<div style="margin-top:.5rem">${offGridHtml('t', t.id, t.off)}</div>` : ''}</td></tr>` : '');
  }).join('');
  return `<div class="bar noprint"><input type="text" id="quick" placeholder="빠른 추가: 영어 34 2 / 음악 5 0.5 / 원어민 영어 56 1 함께" aria-label="빠른 추가"><button class="btn primary" data-act="quick">추가</button>
      <span class="msg${quickOk ? ' ok' : ''}" data-o="quickMsg">${esc(quickMsg)}</span><span class="sp"></span>
      <label class="check" title="켜 두면 이미 놓인 수업은 움직이지 않고 새로 필요한 수업만 빈 곳에 들어갑니다"><input type="checkbox" id="hold" data-f="hold" ${state.hold ? 'checked' : ''}>지금 시간표는 그대로 두고 빈 곳에만 넣기</label>
      <button class="btn" data-act="addT">직접 추가</button></div>
    <div class="pane tbl"><table class="grid rows">
      <thead><tr><th>이름</th><th>구분</th><th>과목</th><th>학년</th><th title="격주 수업은 1시간으로 두고 '자세히'에서 홀수주·짝수주를 고르면 주 평균 0.5시간으로 계산됩니다">학급당<br>주 시수</th><th>담당 반</th><th>특별실</th><th>주 합계</th><th></th><th></th></tr></thead><tbody>${tch}</tbody></table>
    <p class="note">빠른 추가 예: "영어 34 2", "도덕 3-4 1"(3학년 4반만), "음악 5 0.5"(격주 홀수주), "도덕 5 0.5 짝수주", "원어민 영어 56 1 함께"(영어 전담 수업에 함께 들어가기), "뮤지컬 음악 6 2 연강 협력".
      담당 반을 비워 두면 전체 반, "1-3"이나 "1,2,5"는 해당 반만 맡습니다. 이름이 같으면 한 사람으로 묶어 겹치지 않게 합니다.</p>
    <p class="note">"자세히"에서는 격주(홀/짝수주), 줄별 2시간 연속, 전담 수업에 함께 들어가기(원어민 등), 수업 불가 시간, 시작 반·요일·교시, 하루 최대를 정합니다.</p></div>`;
}
function setClasses() {
  const tl = tlOf(), lunDiff = new Set(state.classes.map((n, g) => n > 0 ? state.lunch[g] : null).filter(Boolean)).size > 1;
  const rows = state.classes.map((n, g) => `<tr><th>${g + 1}학년</th>
    <td><input class="n" type="number" min="0" max="20" id="cls${g}" data-f="classes" data-g="${g}" value="${n}" aria-label="${g + 1}학년 학급 수"></td>
    ${DAYS.map((d, di) => `<td${di ? '' : ' class="d0"'}><input class="n" type="number" min="0" max="${MAXP}" id="per${g}_${di}" data-f="periods" data-g="${g}" data-d="${di}" value="${state.periods[g][di]}" aria-label="${g + 1}학년 ${d}요일 교시 수"></td>`).join('')}
    <td class="d0"><input class="n" type="number" min="1" max="${MAXP}" id="lun${g}" data-f="lunch" data-g="${g}" value="${state.lunch[g]}" aria-label="${g + 1}학년 점심"></td>
    <td data-o="slots${g}">${slots(g + 1)}</td></tr>`).join('');
  return `<div class="pane pad"><table class="grid cls">
    <thead><tr><th></th><th>학급 수</th>${DAYS.map((d, di) => `<th${di ? '' : ' class="d0"'}>${d}</th>`).join('')}<th class="d0">점심<br><small>몇 교시 뒤</small></th><th>주 합계</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="stagger-bar">
      <label class="check"><input type="checkbox" id="staggerLunch" data-f="staggerLunch" ${state.staggerLunch ? 'checked' : ''}>2부제 급식 시차 적용 (학년별 점심 교시가 다를 때 4교시를 저·고학년으로 나눠 배치)</label>
      <div class="bar presets"><span class="muted">자주 쓰는 시정:</span>
        <button type="button" class="btn small" data-act="presetStagger" data-v="3">1~3학년 3교시 뒤 · 4~6학년 4교시 뒤</button>
        <button type="button" class="btn small" data-act="presetStagger" data-v="4">1~4학년 3교시 뒤 · 5~6학년 4교시 뒤</button>
        <button type="button" class="btn small" data-act="presetStagger" data-v="0">전 학년 4교시 뒤 (1부제)</button>
      </div>
      <small data-o="staggerInfo">${state.staggerLunch
        ? (tl.staggered ? `적용 중: ${tl.slots.filter(s => s.split).map(s => s.label).join(' / ')} — 특별실은 두 시간 모두 쓸 수 있고, 전담 교사는 점심시간이 자동으로 지켜집니다.`
          : '지금은 모든 학년의 점심 위치가 같습니다. 위 버튼을 누르거나 점심 교시를 다르게 적어 주세요.')
        : (lunDiff ? '점심 교시가 학년마다 다릅니다. 2부제 급식 학교라면 위 체크를 켜서 저·고학년 4교시 시차를 반영하세요.'
          : '1~3학년은 3교시 뒤 점심, 4~6학년은 4교시 뒤 점심처럼 시차 급식을 운영하는 학교에서 켭니다.')}</small>
    </div>
    <p class="note">요일 칸에는 그 학년이 그날 몇 교시까지 하는지 적습니다(최대 7교시 지원). 2시간 연속 수업은 점심을 사이에 두지 않게 놓습니다.</p></div>`;
}
function setHours() {
  const hrs = state.subjects.map(s => `<tr>
    <td><input class="nm" type="text" id="sn_${s.id}" data-f="sname" data-s="${s.id}" value="${esc(s.name)}" aria-label="과목 이름">
        <input class="sh" type="text" maxlength="2" id="ss_${s.id}" data-f="sshort" data-s="${s.id}" value="${esc(s.short)}" aria-label="줄임말"></td>
    ${Array.from({ length: G }, (_, gi) => {
      const b = state.hours[s.id][gi], dl = state.delta[s.id][gi];
      return `<td>${deltaMode
        ? `<input class="dl" type="number" step="0.5" min="-9" max="9" id="dl_${s.id}_${gi}" data-f="delta" data-s="${s.id}" data-g="${gi}" value="${dl}" aria-label="증감">`
        : `<input class="n" type="number" step="0.5" min="0" max="12" id="h_${s.id}_${gi}" data-f="hours" data-s="${s.id}" data-g="${gi}" value="${b}" title="주당 시간표 기준 · 연 38주 약 ${Math.round(b * 38)}시간 (34주 환산 ${Math.round(b * 34)}시간)">`}
        <span class="eff" data-o="eff_${s.id}_${gi}">${dl ? (deltaMode ? fmtH(b) : '') + (dl > 0 ? '+' : '') + fmtH(dl) : ''}</span></td>`; }).join('')}
    <td><input type="checkbox" id="sb_${s.id}" data-f="sblock" data-s="${s.id}" ${s.block ? 'checked' : ''} aria-label="2시간 연속"></td>
    <td><button class="btn x" data-act="delSubj" data-s="${s.id}" aria-label="${esc(s.name)} 삭제">×</button></td></tr>`).join('');
  const sum = Array.from({ length: G }, (_, gi) => Math.round(state.subjects.reduce((a, s) => a + eff(s.id, gi + 1), 0) * 2) / 2);
  return `<div class="bar noprint"><div class="seg" role="group" aria-label="적을 값"><button data-act="dmode" data-v="0" aria-pressed="${!deltaMode}">기준 시수</button><button data-act="dmode" data-v="1" aria-pressed="${deltaMode}">증감</button></div>
      <span class="muted">${deltaMode ? '기준에서 늘리거나 줄일 시간을 +1, -0.5처럼 적습니다. 기준 값은 그대로 남습니다.' : '실제 1주 시간표에 들어가는 학급당 시수입니다(0.5시간 격주 가능).'}</span>
      <span class="sp"></span><button class="btn" data-act="addSubj">과목 추가</button></div>
    <div class="pane tbl"><table class="grid"><thead><tr><th>과목 · 줄임말</th>${gradeHead()}<th>2시간 연속</th><th></th></tr></thead><tbody>${hrs}</tbody>
    <tfoot><tr><td>편성 합계</td>${sum.map((n, i) => `<td data-o="sum${i}">${fmtH(n)}</td>`).join('')}<td></td><td></td></tr>
      <tr><td>남는 칸</td>${sum.map((n, i) => `<td data-o="spare${i}" class="${slots(i + 1) - n < 0 ? 'neg' : ''}">${fmtH(Math.round((slots(i + 1) - n) * 2) / 2)}</td>`).join('')}<td></td><td></td></tr></tfoot></table>
    <p class="note">여기는 실제 1주 시간표의 칸 수(보통 1~2학년 23, 3~4학년 26, 5~6학년 29시간 · 연 190일/38주 기준)에 맞춰 적습니다. 보건(연 17시간)·음악·도덕처럼 격주나 학기 교차로 운영하는 과목은 0.5시간으로 입력할 수 있습니다.</p></div>`;
}
function setRooms() {
  const rms = state.rooms.map(r => {
    const open = roomOffOpen.has(r.id), cnt = r.off?.length || 0;
    return `<div class="room-item"><div class="room-head">
      <input class="nm" type="text" id="rn_${r.id}" data-f="rname" data-r="${r.id}" value="${esc(r.name)}" aria-label="특별실 이름">
      <button class="btn small" data-act="rOff" data-r="${r.id}" aria-expanded="${open}">사용 불가 시간${cnt ? ` (${cnt}칸)` : ''}</button>
      <button class="btn x" data-act="delRoom" data-r="${r.id}" aria-label="${esc(r.name)} 삭제">×</button>
    </div>${open ? offGridHtml('r', r.id, r.off) : ''}</div>`;
  }).join('');
  return `<div class="pane pad"><div class="room-list">${rms}<div><button class="btn" data-act="addRoom">특별실 추가</button></div></div>
    <p class="note">과학실, 체육관, 컴퓨터실처럼 한 시간에 한 학급만 쓸 수 있는 곳을 적습니다. 방과후학교나 돌봄교실이 쓰는 시간은 '사용 불가 시간'에서 막아 두면 그 시간을 피해 배치합니다.</p></div>`;
}
function setSave() {
  const nfix = Object.keys(state.fixed).length, nprot = Object.keys(state.protect).length;
  return `<div class="pane pad set"><h2>파일</h2>
    <div class="bar">${EMBEDDED ? '' : '<button class="btn" data-act="export">파일로 내보내기</button>'}<button class="btn" data-act="import">파일 불러오기</button></div>
    <p class="note">${EMBEDDED ? '지금은 미리보기 화면이라 이 브라우저에만 임시 저장됩니다.'
      : '바꾼 내용은 이 브라우저에 바로 저장됩니다. 위쪽의 저장 폴더를 지정하면 그 폴더의 ' + FILE + ' 파일에도 자동 저장되고, 날짜별 백업 파일이 하루 하나씩 남습니다.'}</p>
    <h2>한꺼번에 풀기</h2>
    <div class="bar"><button class="btn" data-act="unfix" data-o="unfix" ${nfix ? '' : 'disabled'}>고정한 칸 모두 풀기(${nfix})</button><button class="btn" data-act="unprot" data-o="unprot" ${nprot ? '' : 'disabled'}>비워 둘 시간 모두 풀기(${nprot})</button>
      <button class="btn danger" data-act="reset">예시 값으로 초기화</button></div>
    <p class="note">잘못 눌렀으면 위쪽의 되돌리기(Ctrl+Z)로 돌아갈 수 있습니다.</p></div>`;
}
const SET = { rows: setRows, classes: setClasses, hours: setHours, rooms: setRooms, save: setSave };
function viewSetup() {
  if (!SET[setTab]) setTab = 'rows';
  return `<div class="bar noprint"><div class="seg" role="group" aria-label="설정 항목">${SETTABS.map(([id, nm]) => `<button data-act="stab" data-v="${id}" aria-pressed="${setTab === id}">${nm}</button>`).join('')}</div></div>${SET[setTab]()}`;
}
const VIEWS = { all: viewAll, teachers: viewTeachers, classes: viewClasses, rooms: viewRooms, setup: viewSetup };
function route() { const h = location.hash.slice(1); return VIEWS[h] ? h : 'all'; }
// 지금 작업에 필요한 판정을 다시 계산한다
function prep() {
  if (focusT && !teacher(focusT)) focusT = null;
  const ok = k => { const [g, c, d, p] = k.split('-').map(Number); return c <= state.classes[g - 1] && p < state.periods[g - 1][d]; };
  if (sel && !ok(sel)) sel = null;
  if (drawer.kind === 'cell' && !ok(drawer.k)) drawer = { kind: '', k: '' };
  if (mode !== 'move' || !focusT) mv = null;
  smap = mode === 'swap' && sel ? swapInfo(sel) : {};
  fmap = mode === 'find' ? findInfo() : {};
  stmap = mode === 'stamp' && stName ? stampInfo() : {};
  cmpA = mode === 'cmp' ? alts().find(a => a.id === cmpId) : null;
  if (mode === 'cmp' && !cmpA) { mode = 'edit'; cmpSide = 'now'; }
  cmpC = cmpA ? altPlan(cmpA) : null; cmpD = cmpC?.pl ? new Set(diffKeys(state, plan, cmpC.st, cmpC.pl)) : null;
  cmpT = cmpD ? new Set([...cmpD].filter(k => plan.grid[k]?.t || cmpC.pl.grid[k]?.t)) : null;
}
function render() {
  const r = route(), view = $('#view'); closeMenu(false);
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + r ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!state.classes[classGrade - 1]) classGrade = state.classes.findIndex(n => n > 0) + 1 || 1;
  if (r !== lastRoute) { flash = null; resetPick(); drawer = { kind: '', k: '' }; }
  const sc = r === lastRoute && view.querySelector('.mxwrap, .pane'), pos = sc ? [sc.scrollTop, sc.scrollLeft] : null;
  const act = document.activeElement, fk = act?.dataset?.k, fid = view.contains(act) ? act.id : '';
  prep();
  view.innerHTML = VIEWS[r]();
  renderDrawer(); fitMatrix(); renderStatus(); renderUndo();
  const sc2 = pos && view.querySelector('.mxwrap, .pane'); if (sc2) { sc2.scrollTop = pos[0]; sc2.scrollLeft = pos[1]; }
  if (fk) view.querySelector(`td[data-k="${fk}"]`)?.focus({ preventScroll: true });
  else if (fid) document.getElementById(fid)?.focus({ preventScroll: true });
  if (wantFocus) { wantFocus = false; $('#quick')?.focus(); }
  lastRoute = r;
}
// 설정 화면에서 값을 바꿨을 때: 입력 칸은 그대로 두고 계산 값만 새로 쓴다. 통째로 다시 그리면 입력하던 칸의 초점이 사라진다.
function refresh() {
  const view = $('#view'), tpl = document.createElement('template');
  if (route() !== 'setup' || !view.querySelectorAll || !('content' in tpl)) return render();
  tpl.innerHTML = viewSetup();
  for (const el of view.querySelectorAll('[data-o]')) {
    const n = tpl.content.querySelector(`[data-o="${el.dataset.o}"]`); if (!n) continue;
    if (el.innerHTML !== n.innerHTML) el.innerHTML = n.innerHTML;
    el.className = n.className;
    if ('disabled' in el) el.disabled = n.disabled;
  }
  for (const el of view.querySelectorAll('input[id], select[id]')) {
    const n = tpl.content.getElementById(el.id); if (!n) continue;
    if (el.tagName === 'SELECT') { if (el.innerHTML !== n.innerHTML) el.innerHTML = n.innerHTML; el.value = n.value; }
    else if (el.type === 'checkbox') el.checked = n.checked;
    else if (el.id !== 'quick' && el.value !== n.value) el.value = n.value;
    if (n.title) el.title = n.title;
  }
  renderUndo();
}
// kind: 'set' 설정이 바뀜(전체 다시 배치. '그대로 두기'를 켰으면 지난 배치 유지), 'keep' 칸 단위로 고침(지난 배치 유지), 'fresh' 처음부터
function changed(kind, keepInputs) {
  pushUndo();
  if (kind === 'fresh' || (kind === 'set' && !state.hold)) delete state.base;
  state.savedAt = Date.now();
  generate(); keepInputs ? refresh() : render(); persist();
}

/* ---------- 되돌리기 ---------- */
function pushUndo() { if (!snap) return; undo.push(snap); if (undo.length > 60) undo.shift(); redo.length = 0; }
function renderUndo() { const u = $('#bUndo'), r = $('#bRedo'); if (u) u.disabled = !undo.length; if (r) r.disabled = !redo.length; }
function timeTravel(from, to, word) {
  if (!from.length) return;
  let s = null; try { s = TT.normalize(JSON.parse(from.pop())); } catch {}
  if (!s) return renderUndo();
  to.push(snap); state = s; state.savedAt = Date.now();
  resetPick(); if (drawer.kind !== 'check') drawer = { kind: '', k: '' };
  generate(); flash = { cls: 'ok', txt: word }; render(); persist();
}
const undoIt = () => timeTravel(undo, redo, '한 단계 되돌렸습니다.');
const redoIt = () => timeTravel(redo, undo, '되돌린 것을 다시 했습니다.');

/* ---------- 맞바꾸기 ---------- */
const sameLesson = (a, b) => (a.s || null) === (b.s || null) && (a.t || null) === (b.t || null) && (a.memo || '') === (b.memo || '');
// 고른 칸(k1)과 같은 반의 다른 칸을 맞바꿀 수 있는지: 두 수업이 서로의 자리에 들어갈 수 있어야 한다
function swapInfo(k1) {
  const [g, c] = k1.split('-').map(Number), A = plan.grid[k1] || {}, out = {}, cache = {};
  const slotsFor = v => cache[(v.t || '') + '|' + (v.r || '')] ||= TT.findSlots(state, plan, { t: v.t || null, r: v.r || '', classes: [[g, c]], swap: true });
  for (let d = 0; d < 5; d++) for (let p = 0; p < state.periods[g - 1][d]; p++) {
    const k2 = key(g, c, d, p); if (k2 === k1) continue;
    const B = plan.grid[k2] || {};
    if (sameLesson(A, B)) { out[k2] = { lv: 'no', why: '같은 수업이라 바꿀 것이 없음' }; continue; }
    const x = slotsFor(A)[k2], y = slotsFor(B)[k1];
    if (!x || !y) { out[k2] = { lv: 'no', why: '수업이 없는 칸' }; continue; }
    const lv = x.lv === 'no' || y.lv === 'no' ? 'no' : x.lv === 'move' || y.lv === 'move' ? 'move' : 'ok';
    out[k2] = { lv, why: lv === 'ok' ? '' : [x, y].filter(z => z.lv === lv).map(z => z.why).join(' · ') };
  }
  return out;
}
function fixOf(k) {
  const v = plan.grid[k] || {}, e = { s: v.s || null, t: v.s && v.t ? v.t : null, memo: v.memo || '' }, r = state.fixed[k]?.r;
  if (e.s && r !== undefined) e.r = r;
  return e;
}
function doSwap(k1, k2) {
  const a = fixOf(k1), b = fixOf(k2), old = plan;
  state.fixed[k1] = b; state.fixed[k2] = a; sel = null; mode = 'edit';
  changed('keep');
  const n = moved(old, plan, new Set([k1, k2]));
  flash = { cls: 'ok', k: k2, txt: `${cellName(k1)}와 ${cellName(k2).split(' ').slice(1).join(' ')}를 맞바꿨습니다.` + (n ? ` 다른 수업 ${n}시간이 함께 자리를 옮겼습니다.` : '') + ' 되돌리기(Ctrl+Z)로 취소할 수 있습니다.' };
  renderStatus();
}

/* ---------- 빈 곳 찾기 ---------- */
function findInfo() {
  const t = teacher(focusT);
  let classes = null;
  if (findCls) { const [g, c] = findCls.split('-').map(Number); if (c <= state.classes[g - 1]) classes = [[g, c]]; else findCls = ''; }
  if (!classes && t) { const cl = TT.classesOf(state, t); if (cl.length) classes = cl; }
  return TT.findSlots(state, plan, { t: t ? t.id : null, classes });
}
function doInsert(k) {
  const t = teacher(focusT), cls = classOf(k), old = plan;
  if (!subj(t.subj)) { flash = { cls: 'no', txt: `${t.name}: 과목이 없습니다. 설정에서 과목을 골라 주세요.` }; return renderStatus(); }
  const count = pl => Object.entries(pl.grid).filter(([x, v]) => v.t === t.id && classOf(x) === cls).length;
  const n0 = count(plan);
  state.fixed[k] = { s: t.subj, t: t.id, memo: '' }; mode = 'edit'; findCls = '';
  changed('keep');
  const n1 = count(plan), n = moved(old, plan, new Set([k]));
  flash = { cls: 'ok', k, txt: `${cellName(k)}에 ${t.name} 수업을 넣었습니다(이 반 주 ${n1}시간${n1 === n0 ? ', 원래 있던 한 시간이 이 자리로 옮겨 왔습니다' : ''}).` + (n ? ` 다른 수업 ${n}시간이 자리를 옮겼습니다.` : '') };
  renderStatus();
}

/* ---------- 옮기기 ---------- */
function slotBlocked(t, g, d, p) {
  if (!t.days[d] || p < 0 || p >= state.periods[g - 1][d]) return true;
  const sl = tlOf().slotOf(g, p);
  if (t.off?.length && TT.isOff(new Set(t.off), d, sl)) return true;
  const rm = t.room && room(t.room);
  if (rm?.off?.length && TT.isOff(new Set(rm.off), d, sl)) return true;
  return false;
}
// 줄 t를 cur(시작 반·요일·교시·순서)에서 시작하도록 놓아 본다.
// 먼저 이 줄만 놓아 자리를 정하고, 나머지 줄은 지난 자리에 두되 이 줄과 부딪히는 수업만 새 자리를 찾게 한다.
function movePlan(t, cur) {
  const row = { ...t, start: cur.idx + 1, sd: cur.d + 1, sp: cur.p + 1, dir: cur.dir };
  const solo = TT.generate({ ...state, base: null, teachers: state.teachers.map(x => x.id === t.id ? row : { ...x, h: 0 }) }, true);
  const tl = tlOf(solo), mine = new Set(), busy = new Set();
  const sKey = k => { const [g, , d, p] = k.split('-').map(Number); return d + '-' + tl.slotOf(g, p).idx; };
  for (const [k, v] of Object.entries(solo.grid)) {
    if (cellParts(v).some(x => x.t === t.id && !x.m)) {
      mine.add(k);
      const [g, , d, p] = k.split('-').map(Number), sIdx = tl.slotOf(g, p).idx;
      busy.add(d + '-' + sIdx);
      if (tl.pairOf[sIdx] >= 0) busy.add(d + '-' + tl.pairOf[sIdx] + ':L');
    }
  }
  const res = TT.resKeys(state, row), base = {};
  const keepTok = (tok, k) => {
    if (!tok) return '';
    const i = tok.indexOf('|'), tid = i < 0 ? '' : tok.slice(i + 1);
    if (tid === t.id) return '';
    if (tid) {
      const sk = sKey(k), o = teacher(tid);
      if (o) {
        const ores = TT.resKeys(state, o);
        if (busy.has(sk) && ores.some(r => res.includes(r))) return '';
        if (busy.has(sk + ':L') && ores.some(r => r[0] === 'p' && res.includes(r))) return '';
      }
    }
    return tok;
  };
  for (const [k, v] of Object.entries(state.base || {})) {
    if (v.includes(';')) {
      const [o, e] = v.split(';');
      const o2 = mine.has(k) && (!t.week || t.week === 'odd') ? '' : keepTok(o, k);
      const e2 = mine.has(k) && (!t.week || t.week === 'even') ? '' : keepTok(e, k);
      if (o2 || e2) base[k] = o2 + ';' + e2;
    } else {
      if (mine.has(k) && !t.week) continue;
      const m = keepTok(v, k);
      if (m) {
        if (mine.has(k) && t.week === 'odd') base[k] = ';' + m;
        else if (mine.has(k) && t.week === 'even') base[k] = m + ';';
        else base[k] = m;
      }
    }
  }
  const myTok = row.subj + '|' + t.id;
  for (const k of mine) {
    if (t.week === 'odd') { const prev = base[k]?.split(';')[1] || ''; base[k] = myTok + ';' + prev; }
    else if (t.week === 'even') { const prev = base[k]?.split(';')[0] || ''; base[k] = prev + ';' + myTok; }
    else base[k] = myTok;
  }
  const pl = TT.generate({ ...state, base, teachers: state.teachers.map(x => x.id === t.id ? row : x) });
  const chg = new Set();
  const sigOther = v => cellParts(v).filter(x => x.t && x.t !== t.id).map(x => `${x.w}:${x.t}`).join(';');
  for (const [k, v] of Object.entries(pl.grid)) if (sigOther(v) && sigOther(plan.grid[k]) !== sigOther(v)) chg.add(k);
  return { plan: pl, n: chg.size, chg };
}
// 이 줄이 수업할 수 있는 (요일, 교시) 차례
function moveSlots(t, g) {
  const cl = TT.classesOf(state, t), out = [];
  for (let d = 0; d < 5; d++) if (t.days[d]) {
    const m = g ? state.periods[g - 1][d] : Math.max(0, ...cl.map(([gr]) => state.periods[gr - 1][d]));
    for (let p = 0; p < m; p++) if (!g || !slotBlocked(t, g, d, p)) out.push([d, p]);
  }
  return out;
}
// 지금 배치에서 이 줄이 시작하는 자리
function rowStart(t) {
  const cl = TT.classesOf(state, t), off = t.sd ? t.sd - 1 : plan.rows[t.id]?.off || 0;
  let best = null;
  for (const [k, v] of Object.entries(plan.grid)) if (cellParts(v).some(x => x.t === t.id)) {
    const [g, c, d, p] = k.split('-').map(Number), w = (d - off + 5) % 5 * 10 + p;
    if (!best || w < best.w) best = { w, d, p, idx: Math.max(0, cl.findIndex(([a, b]) => a === g && b === c)) };
  }
  return best ? { idx: best.idx, d: best.d, p: best.p, dir: mvDir } : { idx: 0, d: Math.max(0, t.days.indexOf(true)), p: 0, dir: mvDir };
}
function curAt(t, k) {
  if (t.pair) return `${t.name}: 함께 들어가기 줄은 짝이 되는 전담 선생님의 시간을 옮겨 주세요.`;
  const [g, c, d, p] = k.split('-').map(Number), idx = TT.classesOf(state, t).findIndex(([a, b]) => a === g && b === c);
  if (idx < 0) return `${t.name}: 맡지 않는 학급입니다(${g}-${c}).`;
  if (!t.days[d]) return `${t.name}: ${DAYS[d]}요일은 수업 요일이 아닙니다.`;
  const sl = tlOf().slotOf(g, p);
  if (t.off?.length && TT.isOff(new Set(t.off), d, sl)) return `${t.name}: 수업 불가 시간입니다.`;
  const rm = t.room && room(t.room);
  if (rm?.off?.length && TT.isOff(new Set(rm.off), d, sl)) return `${rm.name}: 사용 불가 시간입니다.`;
  return { idx, d, p, dir: mvDir };
}
const sameCur = (a, b) => a.idx === b.idx && a.d === b.d && a.p === b.p && a.dir === b.dir;
function showMove(cur, pin) {
  const t = teacher(focusT); if (!t) return;
  const r = movePlan(t, cur);
  mv = { cur, pin, plan: r.plan, n: r.n, chg: r.chg };
  hover = null; flash = null; paint(); renderStatus();
}
function nudge(di, ds, flip) {
  const t = teacher(focusT); if (!t || t.pair) return;
  const cl = TT.classesOf(state, t), n = cl.length; if (!n) return;
  const cur = mv ? { ...mv.cur } : rowStart(t);
  if (di) {
    cur.idx = ((cur.idx + di) % n + n) % n;
    const g = cl[cur.idx][0];
    if (slotBlocked(t, g, cur.d, cur.p)) {
      const sl = moveSlots(t, g);
      if (sl.length) {
        const sameDay = sl.filter(([d]) => d === cur.d);
        if (sameDay.length) {
          sameDay.sort((a, b) => Math.abs(a[1] - cur.p) - Math.abs(b[1] - cur.p));
          [cur.d, cur.p] = sameDay[0];
        } else {
          const w = cur.d * 10 + cur.p;
          [cur.d, cur.p] = sl.find(([d, p]) => d * 10 + p >= w) || sl[0];
        }
      }
    }
  }
  if (ds) {
    const g = cl[cur.idx][0], sl = moveSlots(t, g); if (!sl.length) return;
    let i = sl.findIndex(([d, p]) => d === cur.d && p === cur.p);
    if (i < 0) {
      const w = cur.d * 10 + cur.p;
      if (ds > 0) { i = sl.findIndex(([d, p]) => d * 10 + p > w); if (i < 0) i = 0; }
      else { for (let j = sl.length - 1; j >= 0; j--) if (sl[j][0] * 10 + sl[j][1] < w) { i = j; break; } if (i < 0) i = sl.length - 1; }
    } else i = ((i + ds) % sl.length + sl.length) % sl.length;
    [cur.d, cur.p] = sl[i];
  }
  if (flip) cur.dir = mvDir = -cur.dir;
  showMove(cur, true);
}
function cancelMove() { mv = null; hover = null; paint(); renderStatus(); }
function commitMove() {
  const t = teacher(focusT); if (!t || !mv) return;
  const { cur, n } = mv, cl = TT.classesOf(state, t), [g, c] = cl[cur.idx] || [];
  t.start = cur.idx + 1; t.sd = cur.d + 1; t.sp = cur.p + 1; t.dir = cur.dir;
  state.base = TT.baseOf(mv.plan); state.sample = false; mv = null; mode = 'edit';
  changed('keep');
  flash = { cls: 'ok', k: key(g, c, cur.d, cur.p), txt: `${t.name} 수업을 ${g}-${c} ${DAYS[cur.d]} ${cur.p + 1}교시부터 시작하도록 정했습니다.` + (n ? ` 다른 수업 ${n}시간이 자리를 옮겼습니다.` : '') + ' 되돌리기(Ctrl+Z)로 취소할 수 있습니다.' };
  renderStatus();
}

/* ---------- 경고 강조·해결 ---------- */
const sameRes = (a, b) => {
  const pa = cellParts(a), pb = cellParts(b);
  for (const x of pa) for (const y of pb) {
    const tx = teacher(x.t), ty = teacher(y.t);
    if (tx && ty && kc(tx) !== 'fac' && kc(ty) !== 'fac' && tx.name.trim() === ty.name.trim()) return true;
    if (x.r && x.r === y.r) return true;
    for (const cx of x.co || []) for (const cy of y.co || []) {
      const ctx = teacher(cx.t), cty = teacher(cy.t);
      if (ctx && cty && ctx.name.trim() === cty.name.trim()) return true;
    }
  }
  return false;
};
// 빨간 테두리 칸이 왜 그런지
function badWhy(k) {
  const [g, , d, p] = k.split('-').map(Number), tl = tlOf(), sIdx = tl.slotOf(g, p).idx;
  const v = plan.grid[k] || {}, t = teacher(v.t), r = room(v.r);
  const others = Object.keys(plan.grid).filter(k2 => {
    if (k2 === k || !plan.bad.has(k2)) return false;
    const [g2, , d2, p2] = k2.split('-').map(Number), s2 = tl.slotOf(g2, p2).idx;
    return d2 === d && (s2 === sIdx || tl.pairOf[sIdx] === s2) && sameRes(plan.grid[k2], v);
  }).map(classOf);
  const who = t && kc(t) !== 'fac' ? t.name : r ? r.name : '같은 선생님';
  let txt = `${cellName(k)}: ${who} 수업이 ${others.length ? others.join(', ') + '반' : '다른 반'} 수업과 같은 시간이라 겹칩니다.`;
  if (v.f) txt += ' 맡은 시간이 수업할 수 있는 칸보다 많아 겹치게 넣었습니다.';
  else if (v.m || state.fixed[k]) txt += ' 직접 고친 칸이 다른 수업과 부딪힙니다.';
  return txt;
}
// 경고 i의 원인을 표에 보여 준다: 관련 줄은 진하게, 원인 칸은 굵은 테두리로, 나머지는 흐리게
function showNote(i) {
  const n = plan.notes?.[i]; if (!n || route() !== 'all') return;
  const keys = new Set(n.keys), tids = new Set(n.tids); let first = null;
  for (const td of document.querySelectorAll('#view .mx td[data-k]')) {
    const k = td.dataset.k, v = plan.grid[k];
    td.classList.remove('dim', 'dim2', 'hl', 'hl2');
    if (keys.has(k)) { td.classList.add('hl2'); first ||= td; }
    else if (v && cellParts(v).some(pt => tids.has(pt.t) || (pt.co || []).some(c => tids.has(c.t)))) td.classList.add('hl');
    else if (keys.size || tids.size) td.classList.add('dim');
  }
  first?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  hover = { cls: 'bad', txt: plan.warn[i] }; renderStatus();
}
function hideNote() { if (!hover) return; hover = null; paint(); renderStatus(); }

/* ---------- 칸 메뉴 ---------- */
// 칸을 누르면 그 옆에 할 일을 고르는 메뉴를 띄운다. 먼저 작업을 고르지 않아도 된다.
const cm = $('#cmenu');
let menuK = '';
function openMenu(k, td) {
  const v = plan.grid[k] || {}, t = v.t && teacher(v.t), pr = state.protect[k], fx = state.fixed[k];
  const it = (act, txt, sub) => `<button role="menuitem" data-act="${act}">${esc(txt)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  cm.innerHTML = `<p class="cm-h">${esc(cellName(k))}<small>${esc(cellInfo(...k.split('-').map(Number)).title.split(' · ').slice(1, 3).join(' · '))}</small></p>`
    + it('mEdit', '고치기', '과목·선생님·메모 바꾸기')
    + it('mSwap', '다른 칸과 바꾸기', '같은 반의 다른 시간과 자리 바꾸기')
    + (t ? (t.pair ? '' : it('mMove', `${t.name} 시간 옮기기`, '시작 자리를 바꿔 계단을 통째로 옮기기')) + it('mFind', `${t.name} 수업 넣을 빈 곳 찾기`) : '')
    + (!t && !fx ? it('mStamp', '외부 수업 넣기', '상담처럼 갑자기 들어온 수업. 이어서 여러 칸에') : '')
    + (pr ? it('mUnprot', '비워 둘 시간 풀기') : it('mProt', '비워 둘 시간으로 정하기', '통합학급 등: 전담 수업을 넣지 않음'))
    + (fx ? it('mUnfix', '고정 풀기', '자동 배치로 돌리기') : '');
  menuK = k; cm.hidden = false; td.classList.add('sel');
  const r = td.getBoundingClientRect(), w = cm.offsetWidth, h = cm.offsetHeight;
  const x = r.right + 6 + w > innerWidth ? Math.max(8, r.left - w - 6) : r.right + 6;
  cm.style.left = x + 'px'; cm.style.top = Math.max(8, Math.min(r.top, innerHeight - h - 8)) + 'px';
  cm.querySelector('button')?.focus();
}
function closeMenu(back) {
  if (cm.hidden) return;
  cm.hidden = true; const k = menuK; menuK = '';
  if (k && drawer.k !== k) $(`#view td[data-k="${k}"]`)?.classList.remove('sel');
  if (back && k) $(`#view td[data-k="${k}"]`)?.focus({ preventScroll: true });
}
function menuAct(a) {
  const k = menuK, v = plan.grid[k] || {}; closeMenu(false); flash = null; hover = null;
  if (!k) return;
  if (a === 'mEdit') return openCell(k);
  if (a === 'mStamp') return stampStart(k);
  if (a === 'mSwap') { mode = 'swap'; resetPick(); sel = k; drawer = { kind: '', k: '' }; return render(); }
  if (a === 'mMove' || a === 'mFind') {
    const t = teacher(v.t); if (!t) return;
    mode = a === 'mMove' ? 'move' : 'find'; resetPick(); focusT = t.id; mvDir = t.dir; findCls = a === 'mFind' ? classOf(k) : '';
    drawer = { kind: '', k: '' }; return render();
  }
  if (a === 'mProt') state.protect[k] = { lv: 'hard', memo: '' };
  else if (a === 'mUnprot') delete state.protect[k];
  else if (a === 'mUnfix') delete state.fixed[k];
  const old = plan; changed('keep');
  const n = moved(old, plan, new Set([k]));
  flash = { cls: 'ok', k, txt: `${cellName(k)}: ${a === 'mProt' ? '비워 둘 시간으로 정했습니다' : a === 'mUnprot' ? '비워 둘 시간을 풀었습니다' : '고정을 풀었습니다'}.` + (n ? ` 다른 수업 ${n}시간이 자리를 옮겼습니다.` : '') };
  renderStatus(); $(`#view td[data-k="${k}"]`)?.focus({ preventScroll: true });
}
function endTask() { mode = 'edit'; resetPick(); flash = null; findCls = ''; stK = ''; render(); }
// 외부 수업을 넣을 수 있는 칸: 전담·강사 시간과 직접 고친 칸은 막는다. '같은 시간 한 반만'이면 같은 이름이 그 시간 다른 반에 있을 때도 막는다.
function stampInfo() {
  const out = {}, at = {};
  for (const [k, v] of Object.entries(plan.grid)) if (v.m && !v.s && v.memo === stName) { const [g, c, d, p] = k.split('-'); (at[d + '-' + p] ||= []).push(g + '-' + c); }
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) for (let d = 0; d < 5; d++) for (let p = 0; p < state.periods[g - 1][d]; p++) {
    const k = key(g, c, d, p), v = plan.grid[k] || {}, t = teacher(v.t), o = (at[d + '-' + p] || []).filter(x => x !== g + '-' + c);
    out[k] = v.m && !v.s && v.memo === stName ? { lv: 'on', why: '넣은 칸, 누르면 뺍니다' }
      : t ? { lv: 'no', why: `${t.name} ${kc(t) === 'co' ? '강사' : kc(t) === 'fac' ? '특별실' : '전담'} 수업 시간` }
      : v.m ? { lv: 'no', why: '직접 고친 칸' + (v.memo ? '(' + v.memo + ')' : '') }
      : stOne && o.length ? { lv: 'no', why: `같은 시간 ${o.join(', ')}반에 이미 ${stName}` }
      : { lv: 'ok', why: v.s ? '담임 수업 시간' : '빈 시간' };
  }
  return out;
}
function stampStart(k) {
  mode = 'stamp'; resetPick(); focusT = null; flash = null; drawer = { kind: '', k: '' };
  stK = k || ''; stName = k ? '' : state.stamps?.[0] || '';
  if (location.hash && location.hash !== '#all') location.hash = '#all';
  render(); if (!stName) $('#stIn')?.focus();
}
function stampName(v) {
  v = String(v || '').trim().slice(0, 12); if (!v) return;
  stName = v; state.stamps = [v, ...(state.stamps || []).filter(x => x !== v)].slice(0, 8);
  pushUndo(); snap = JSON.stringify(state); persist();
  const k = stK; stK = ''; render();
  if (k) stampAt(k);
}
function stampAt(k) {
  const m = stmap[k];
  if (!m || m.lv === 'no') { flash = { cls: 'no', k, txt: `${cellName(k)}: 넣을 수 없습니다(${m ? m.why : '수업이 없는 칸'}).` }; return renderStatus(); }
  const on = m.lv === 'on', old = plan;
  if (on) delete state.fixed[k]; else state.fixed[k] = { s: null, t: null, memo: stName };
  changed('keep');
  const n = moved(old, plan, new Set([k]));
  flash = { cls: 'ok', k, txt: `${cellName(k)}${on ? '에서' : '에'} ${stName} 수업을 ${on ? '뺐습니다' : '넣었습니다'}.` + (n ? ` 다른 수업 ${n}시간이 자리를 옮겼습니다.` : '') };
  renderStatus(); $(`#view td[data-k="${k}"]`)?.focus({ preventScroll: true });
}

/* ---------- 칸 누르기 ---------- */
function cellClick(k, inMatrix, td) {
  if (!inMatrix) return openCell(k);
  if (mode === 'edit') return td ? openMenu(k, td) : openCell(k);
  if (mode === 'cmp') { hover = cmpHover(k); return renderStatus(); }
  if (mode === 'stamp') {
    hover = null;
    if (stName) return stampAt(k);
    stK = k; flash = { cls: 'move', k, txt: `${cellName(k)}에 넣습니다. 이름을 적거나 고르세요.` }; renderStatus(); return $('#stIn')?.focus();
  }
  const v = plan.grid[k] || {};
  hover = null;
  if (mode === 'swap') {
    if (sel === k) { sel = null; return render(); }
    if (!sel || classOf(sel) !== classOf(k)) {
      if (sel) flash = { cls: 'move', k, txt: '맞바꾸기는 같은 반 안에서만 됩니다. 방금 누른 칸을 첫 칸으로 다시 골랐습니다.' };
      sel = k; return render();
    }
    const m = smap[k];
    if (!m || m.lv === 'no') { flash = { cls: 'no', k, txt: `${cellName(k)}: 맞바꿀 수 없습니다(${m ? m.why : '수업이 없는 칸'}).` }; return renderStatus(); }
    return doSwap(sel, k);
  }
  if (mode === 'move') {
    const t = teacher(focusT);
    if (!t) {
      if (v.t && teacher(v.t)) { focusT = v.t; mvDir = teacher(v.t).dir; mv = null; flash = { k, txt: statusAfterPick() }; }
      else flash = { cls: 'move', k, txt: '옮길 선생님을 먼저 고르세요. 위의 이름이나 표에서 그 선생님 수업을 누르면 됩니다.' };
      return render();
    }
    const cur = curAt(t, k);
    if (typeof cur === 'string') { flash = { cls: 'no', k, txt: cur }; return renderStatus(); }
    if (mv && mv.pin && sameCur(mv.cur, cur)) return commitMove();
    return showMove(cur, true);
  }
  const m = fmap[k], t = teacher(focusT);
  if (!m || m.lv === 'no') { flash = { cls: 'no', k, txt: `${cellName(k)}: 넣을 수 없습니다(${m ? m.why : '고른 학급이 아님'}).` }; return renderStatus(); }
  if (!t) return openCell(k);
  doInsert(k);
}
const statusAfterPick = () => `${teacher(focusT).name} 수업을 옮깁니다. 시작할 칸에 마우스를 올리면 미리 보이고, 누르면 그 자리에 잡아 둡니다. 방향키로 한 칸씩 밀 수 있습니다(←→ 시작 시간, ↑↓ 시작 반, R 순서 뒤집기).`;

/* ---------- 저장: localStorage + 지정 폴더 ---------- */
let dirHandle = null, pendingHandle = null, folderMsg = '', saveTimer = 0, lsOk = true;
const FS_OK = !EMBEDDED && 'showDirectoryPicker' in window;
function saveLocal() { try { localStorage.setItem(LS, JSON.stringify(state)); lsOk = true; } catch { lsOk = false; } }
function persist() {
  saveLocal();
  clearTimeout(saveTimer); saveTimer = setTimeout(writeFolder, 600);
  renderSave();
}
const hhmm = ms => ms ? new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '저장한 적 없음';
function renderSave() {
  const t = state.savedAt ? new Date(state.savedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
  let h = lsOk ? (t ? `<span>브라우저 저장 ${t}</span>` : '') : '<span class="bad">브라우저에 저장하지 못했습니다. 파일로 내보내 두세요.</span>';
  if (FS_OK) {
    if (dirHandle) h += `<span class="ok">폴더 「${esc(dirHandle.name)}」 ${esc(folderMsg)}</span><button class="btn small" data-act="folder">폴더 바꾸기</button>`;
    else if (pendingHandle) h += `<button class="btn small" data-act="refolder">폴더 「${esc(pendingHandle.name)}」 다시 연결</button>`;
    else h += `<button class="btn small" data-act="folder">저장 폴더 지정</button>`;
  } else if (!EMBEDDED) h += '<span>폴더 자동 저장은 크롬·엣지에서만 됩니다</span>';
  $('#save').innerHTML = h;
}
function idb(mode, fn) {
  return new Promise((res, rej) => {
    const o = indexedDB.open('elem-timetable', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onerror = () => rej(o.error);
    o.onsuccess = () => { const rq = fn(o.result.transaction('kv', mode).objectStore('kv')); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); };
  });
}
async function writeFile(dir, name, txt) {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(txt); await w.close();
}
async function writeFolder() {
  if (!dirHandle) return;
  try {
    const txt = JSON.stringify(state, null, 1), day = new Date().toLocaleDateString('sv-SE');
    await writeFile(dirHandle, FILE, txt);
    await writeFile(dirHandle, `시간표-백업-${day}.json`, txt);
    folderMsg = '자동 저장됨';
  } catch (e) { folderMsg = '저장 실패: 폴더 권한을 확인하세요'; }
  renderSave();
}
// 폴더의 파일 읽기. 파일이 없으면 raw가 null, 읽었지만 쓸 수 없는 내용이면 data가 null
async function readFolder(dir) {
  let raw = null;
  try { raw = await (await (await dir.getFileHandle(FILE)).getFile()).text(); } catch { return { raw: null, data: null }; }
  try { const data = JSON.parse(raw); return { raw, data: TT.normalize(data) ? data : null }; } catch { return { raw, data: null }; }
}
// 폴더 연결. 폴더 파일과 지금 화면이 다르면 어느 쪽을 쓸지 묻고, 창을 그냥 닫으면 아무것도 바꾸지 않는다.
async function useFolder(h) {
  const { raw, data } = await readFolder(h);
  let load = false;
  if (raw !== null && !data) {
    if (!await ask('폴더의 시간표 파일을 읽을 수 없습니다', `${FILE} 파일이 손상되었거나 다른 파일입니다. 지금 화면 내용으로 새로 저장할까요? 원래 파일은 이름을 바꿔 남겨 둡니다.`, '새로 저장', '취소')) { pendingHandle = h; return renderSave(); }
  } else if (data && (data.savedAt || 0) !== (state.savedAt || 0)) {
    if (state.sample && !Object.keys(state.fixed).length && !Object.keys(state.protect).length) load = true;   // 화면이 예시 그대로면 폴더 것을 연다
    else {
      const a = await ask('이 폴더에 저장된 시간표가 있습니다', `폴더 파일은 ${hhmm(data.savedAt)}, 지금 화면은 ${hhmm(state.savedAt)}에 마지막으로 고쳤습니다. 어느 쪽을 쓸지 고르세요. 덮어쓰기를 골라도 폴더의 원래 파일은 이름을 바꿔 남겨 둡니다.`, '폴더 것 불러오기', '지금 화면으로 덮어쓰기');
      if (a === null) { pendingHandle = h; return renderSave(); }
      load = a;
    }
  }
  if (raw !== null && !load && !(data && data.savedAt === state.savedAt)) {
    const stamp = new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-');
    try { await writeFile(h, `시간표-덮어쓰기전-${stamp}.json`, raw); } catch { folderMsg = '저장 실패: 폴더 권한을 확인하세요'; pendingHandle = h; return renderSave(); }
  }
  dirHandle = h; pendingHandle = null;
  try { await idb('readwrite', s => s.put(h, 'dir')); } catch {}
  if (load) { const old = snap; if (loadState(data)) { if (old) { undo.push(old); redo.length = 0; } generate(); render(); saveLocal(); } }
  await writeFolder();
}
async function pickFolder() {
  try { await useFolder(await window.showDirectoryPicker({ mode: 'readwrite', id: 'timetable' })); }
  catch (e) { if (e.name !== 'AbortError') { folderMsg = ''; await ask('폴더를 열 수 없습니다', '다른 폴더를 고르거나 브라우저의 파일 접근 권한을 확인하세요.', '확인'); } }
}
async function reconnect() {
  try { if (await pendingHandle.requestPermission({ mode: 'readwrite' }) === 'granted') await useFolder(pendingHandle); } catch {}
  renderSave();
}

/* ---------- 물음 창, 서랍 ---------- */
const dlg = $('#dlg'), drw = $('#drawer');
// 답: 예 true, 아니오 false, 그냥 닫음(Esc) null
function ask(title, body, yes, no) {
  return new Promise(res => {
    dlg.innerHTML = `<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="row">${no ? `<button class="btn" value="no">${esc(no)}</button>` : ''}<button class="btn primary" value="yes" autofocus>${esc(yes)}</button></div>`;
    dlg.onclick = e => { const b = e.target.closest('button'); if (b) { dlg.close(); res(b.value === 'yes'); } };
    dlg.oncancel = () => res(null);
    dlg.showModal();
  });
}
function cellForm(k) {
  const [g, c, d, p] = k.split('-').map(Number), v = plan.grid[k] || {}, fx = state.fixed[k], pr = state.protect[k], x = cellInfo(g, c, d, p);
  const cur = v.split ? (v.odd || v.even || {}) : v;
  const rsel = fx && fx.r !== undefined ? fx.r || '-' : '';
  const coCur = (cur.co && cur.co[0]?.t) || '';
  const wCur = fx?.w || (v.split ? (v.odd ? 'odd' : 'even') : '');
  const coOpts = state.teachers.filter(t => kc(t) !== 'fac');
  const opt = (val, txt, curV) => `<option value="${val}" ${val === curV ? 'selected' : ''}>${esc(txt)}</option>`;
  return `<button class="btn small close" data-act="closeDrawer">닫기 (Esc)</button>
    <h2>${g}학년 ${c}반<small>${DAYS[d]}요일 ${p + 1}교시</small></h2>
    <p class="now">지금: ${esc(x.title.split(' · ').slice(1).join(' · '))}${fx ? ' · 직접 고정한 칸' : ''}</p>
    <label class="field">과목<select id="eS"><option value="">비워 두기(빈 시간)</option>${state.subjects.map(s => opt(s.id, s.name, cur.s)).join('')}</select></label>
    <label class="field">수업하는 사람<select id="eT"><option value="">담임</option>${state.teachers.map(t => opt(t.id, `${t.name} (${KIND[kc(t)]})`, cur.t)).join('')}</select></label>
    ${coOpts.length ? `<label class="field">함께 들어가는 강사 (원어민 등)<select id="eCo"><option value="">없음</option>${coOpts.map(t => opt(t.id, `${t.name} (${KIND[kc(t)]})`, coCur)).join('')}</select></label>` : ''}
    <label class="field">특별실<select id="eR">${opt('', '정해 둔 대로', rsel)}${opt('-', '쓰지 않음', rsel)}${state.rooms.map(r => opt(r.id, r.name, rsel)).join('')}</select></label>
    <label class="field">적용 주기<select id="eW">${opt('', '매주', wCur)}${opt('odd', '홀수주만 (격주)', wCur)}${opt('even', '짝수주만 (격주)', wCur)}</select></label>
    <label class="field">메모 (외부 강의 이름 등)<input type="text" id="eM" maxlength="30" value="${esc(cur.memo || '')}"></label>
    <h3>비워 둘 시간</h3>
    <label class="field">통합학급 수업처럼 전담·강사 수업을 넣지 않을 시간<select id="eP">${opt('', '정하지 않음', pr?.lv || '')}${opt('soft', '가능하면 넣지 않기', pr?.lv || '')}${opt('hard', '절대 넣지 않기', pr?.lv || '')}</select></label>
    <label class="field">이유<input type="text" id="ePM" maxlength="30" value="${esc(pr?.memo || '')}" placeholder="예: 통합학급 국어"></label>
    <p class="note">과목이나 사람을 바꿔 저장하면 이 칸은 고정되고, 여기에 걸리는 수업만 다른 자리로 옮깁니다. 비워 둘 시간만 정하면 고정하지 않고 전담·강사 수업만 비켜 갑니다.</p>
    <div class="foot">${fx ? '<button class="btn" data-act="autoCell">고정 풀기</button>' : ''}<button class="btn primary" data-act="saveCell">저장 (Enter)</button></div>`;
}
function checkList() {
  const sp = [];
  for (let g = 1; g <= G; g++) { const s = plan.spare[g - 1]; if (s) sp.push(`<span class="chip ${s.plan < 0 ? 'bad' : 'info'}">${g}학년 ${s.lo === s.hi ? fmtH(s.lo) : fmtH(s.lo) + '~' + fmtH(s.hi)}칸</span>`); }
  return `<button class="btn small close" data-act="closeDrawer">닫기 (Esc)</button><h2>배치 점검</h2>
    <h3>경고 ${plan.warn.length}건</h3>${plan.warn.length ? `<p class="note">경고에 마우스를 올리면 표에서 그 원인이 되는 칸이 강조됩니다.</p><ul class="msgs">${plan.warn.map((w, i) => `<li data-wi="${i}" tabindex="0">${esc(w)}</li>`).join('')}</ul>
    <div class="bar" style="margin-top:.4rem"><button class="btn small" data-act="goSet" data-v="rows">전담·강사 고치기</button><button class="btn small" data-act="goSet" data-v="hours">주당 시수 고치기</button><button class="btn small" data-act="goSet" data-v="classes">학급·교시 고치기</button></div>` : '<p>경고가 없습니다.</p>'}
    ${plan.bad.size ? `<h3>같은 시간 겹침</h3><p>${plan.bad.size}칸이 겹칩니다. 표에서 빨간 테두리로 표시됩니다.</p>` : ''}
    <h3>학년별 남는 칸(학급마다)</h3><div class="bar">${sp.join('') || '<span class="muted">학급이 없습니다.</span>'}</div>
    <h3>직접 정한 것</h3><p>고정한 칸 ${Object.keys(state.fixed).length}칸 · 비워 둘 시간 ${Object.keys(state.protect).length}칸</p>`;
}
/* ---------- 안 저장·비교 ---------- */
let cmpId = '', cmpSide = 'now', cmpA = null, cmpC = null, cmpD = null, cmpT = null, altCache = {};
const alts = () => state.alts || (state.alts = []);
const cmpView = () => mode === 'cmp' && cmpSide === 'alt' && cmpC?.st ? cmpC.st : null;
function altPlan(a) {
  const c = altCache[a.id]; if (c && c.data === a.data) return c;
  let st = null; try { st = TT.normalize(JSON.parse(a.data)); } catch {}
  return altCache[a.id] = { data: a.data, st, pl: st ? TT.generate(st) : null };
}
// 칸에 적힌 내용(과목·선생님 이름)으로 비교한다. 줄 번호가 달라도 같은 수업이면 같다고 본다.
const cellLabel = (st, v) => {
  if (!v) return '';
  const one = e => {
    if (!e || !e.s) return e?.memo ? '(' + e.memo + ')' : '';
    const sj = st.subjects.find(x => x.id === e.s), t = e.t && st.teachers.find(x => x.id === e.t);
    const cos = (e.co || []).map(c => st.teachers.find(x => x.id === c.t)?.name.trim()).filter(Boolean);
    return (sj ? sj.name : '') + (t ? '(' + t.name.trim() + (cos.length ? '+' + cos.join(',') : '') + ')' : '');
  };
  return v.split ? `홀:${one(v.odd)}/짝:${one(v.even)}` : one(v);
};
function diffKeys(s1, p1, s2, p2) {
  const out = [];
  for (const k of new Set([...Object.keys(p1.grid), ...Object.keys(p2.grid)])) if (cellLabel(s1, p1.grid[k]) !== cellLabel(s2, p2.grid[k])) out.push(k);
  return out;
}
function stats(st, pl) {
  let ok = 0, all = 0, forced = 0; for (const r of Object.values(pl.rows)) { ok += r.seqOk; all += r.seqAll; forced += r.forced || 0; }
  return { warn: pl.warn.length, bad: pl.bad.size, seq: all ? Math.round(ok / all * 100) + '%' : '-', fixed: Object.keys(st.fixed).length };
}
const nextAltName = () => { const used = new Set(alts().map(a => a.name)); for (const ch of 'ABCDEFGH') if (!used.has('안 ' + ch)) return '안 ' + ch; return '안 ' + (alts().length + 1); };
function altsPanel() {
  const full = alts().length >= 8;
  const line = st => `경고 <b class="${st.warn ? 'neg' : ''}">${st.warn}</b> · 겹침 <b class="${st.bad ? 'neg' : ''}">${st.bad}</b> · 순서대로 <b>${st.seq}</b> · 직접 고친 칸 <b>${st.fixed}</b>`;
  const cards = alts().map(a => {
    const c = altPlan(a); if (!c.pl) return '';
    const d = diffKeys(state, plan, c.st, c.pl), t = d.filter(k => plan.grid[k]?.t || c.pl.grid[k]?.t).length, on = mode === 'cmp' && cmpId === a.id;
    return `<li class="alt${on ? ' on' : ''}"><div class="alt-h"><input type="text" class="nm" data-f="altname" data-a="${a.id}" value="${esc(a.name)}" aria-label="안 이름"><small>${hhmm(a.at)} 저장</small>
        <button class="btn x" data-act="altDel" data-a="${a.id}" aria-label="${esc(a.name)} 지우기">×</button></div>
      <p>${line(stats(c.st, c.pl))}</p><p>지금과 다른 칸: 전담·강사 <b>${t}</b> · 담임만 <b>${d.length - t}</b></p>
      <div class="alt-b"><button class="btn small${on ? ' primary' : ''}" data-act="altCmp" data-a="${a.id}">${on ? '비교 끝내기' : '지금과 비교'}</button><button class="btn small" data-act="altLoad" data-a="${a.id}">이 안으로 바꾸기</button></div></li>`;
  }).join('');
  return `<button class="btn small close" data-act="closeDrawer">닫기 (Esc)</button><h2>안 저장·비교</h2>
    <p class="note">지금 시간표를 안으로 저장해 두면, 다르게 고쳐 본 뒤 비교하거나 저장한 안으로 되돌아갈 수 있습니다(최대 8개).</p>
    <div class="bar"><input type="text" id="altName" maxlength="20" value="${esc(nextAltName())}" aria-label="새 안 이름" ${full ? 'disabled' : ''}><button class="btn primary" data-act="altSave" ${full ? 'disabled' : ''}>지금 상태 저장</button></div>
    <h3>지금 시간표</h3><p class="alt-now">${line(stats(state, plan))}</p>
    <h3>저장한 안</h3>${cards ? `<ul class="alts">${cards}</ul>` : '<p class="muted">아직 없습니다.</p>'}
    <p class="note">"지금과 비교"를 누르면 표에서 다른 칸이 테두리로 보이고, Space 키로 지금 시간표와 그 안을 번갈아 볼 수 있습니다. "이 안으로 바꾸기"는 Ctrl+Z로 취소할 수 있습니다.</p>`;
}
function altSave() {
  if (alts().length >= 8) return;
  const d = JSON.parse(JSON.stringify(state)); delete d.alts;
  const name = ($('#altName')?.value || '').trim().slice(0, 20) || nextAltName();
  alts().push({ id: uid('a'), name, at: Date.now(), data: JSON.stringify(d) });
  changed('keep');
  flash = { cls: 'ok', txt: `지금 시간표를 "${name}"(으)로 저장했습니다. 이제 마음껏 고쳐 본 뒤 비교하세요.` }; renderStatus();
}
function altLoad(id) {
  const a = alts().find(x => x.id === id); if (!a) return;
  let st = null; try { st = TT.normalize(JSON.parse(a.data)); } catch {}
  if (!st) return ask('이 안을 불러올 수 없습니다', '저장된 내용이 손상되었습니다.', '확인');
  st.alts = alts(); state = st; mode = 'edit'; cmpSide = 'now'; focusT = null; resetPick();
  changed('keep');
  flash = { cls: 'ok', txt: `"${a.name}"을(를) 지금 시간표로 되살렸습니다. 되돌리기(Ctrl+Z)로 취소할 수 있습니다.` }; renderStatus();
}
function cmpHover(k) {
  const a = cmpA, c = cmpC; if (!a || !c?.pl) return null;
  const now = cellLabel(state, plan.grid[k]) || '빈 칸', alt = cellLabel(c.st, c.pl.grid[k]) || '빈 칸';
  return { cls: cmpD?.has(k) ? 'move' : '', txt: `${cellName(k)} · 지금: ${now} · ${a.name}: ${alt}${cmpD?.has(k) ? '' : ' (같음)'}` };
}

function renderDrawer() {
  const on = !!drawer.kind, key2 = drawer.kind + drawer.k;
  document.body.classList.toggle('drawer-open', on);
  drw.hidden = !on;
  if (!on) { drw.innerHTML = ''; drw._k = ''; return; }
  if (drawer.kind === 'cell' && drw._k === key2) return;   // 적던 내용을 지우지 않는다
  drw.innerHTML = drawer.kind === 'cell' ? cellForm(drawer.k) : drawer.kind === 'alts' ? altsPanel() : checkList();
  drw._k = drawer.kind === 'cell' ? key2 : '';
}
function openCell(k) {
  const [g, c, d, p] = k.split('-').map(Number);
  if (!(c <= state.classes[g - 1] && p < state.periods[g - 1][d])) return;
  drawer = { kind: 'cell', k }; drw._k = '';
  render(); $('#eS')?.focus();
}
function closeDrawer() {
  if (!drawer.kind) return;
  const k = drawer.k; drawer = { kind: '', k: '' };
  render(); if (k) $(`#view td[data-k="${k}"]`)?.focus({ preventScroll: true });
}
function saveCell(auto) {
  const k = drawer.k; if (drawer.kind !== 'cell' || !k) return;
  const v = plan.grid[k] || {}, cur = v.split ? (v.odd || v.even || {}) : v, fx = state.fixed[k], old = plan;
  if (auto) delete state.fixed[k];
  else {
    const s = subj($('#eS').value) ? $('#eS').value : null, t = s && teacher($('#eT').value) ? $('#eT').value : null;
    const coId = s && $('#eCo') && teacher($('#eCo').value) ? $('#eCo').value : '';
    const wv = $('#eW')?.value || '';
    const rv = $('#eR').value, memo = $('#eM').value.trim().slice(0, 30), lv = $('#eP').value;
    if (lv === 'soft' || lv === 'hard') state.protect[k] = { lv, memo: $('#ePM').value.trim().slice(0, 30) }; else delete state.protect[k];
    const oldCo = (cur.co && cur.co[0]?.t) || '', oldW = fx?.w || (v.split ? (v.odd ? 'odd' : 'even') : '');
    const same = (cur.s || null) === s && (cur.t || null) === t && oldCo === coId && oldW === wv && !rv && memo === (cur.memo || '');
    if (fx || !same) {
      const e = { s, t, memo };
      if (s && rv) e.r = rv === '-' ? '' : room(rv) ? rv : '';
      if (wv === 'odd' || wv === 'even') e.w = wv;
      if (s && coId && coId !== t) { const ct = teacher(coId); e.co = [{ t: coId, r: ct?.room || '' }]; }
      state.fixed[k] = e;
    }
  }
  drawer = { kind: '', k: '' };
  changed('keep');
  const n = moved(old, plan, new Set([k]));
  flash = { cls: 'ok', k, txt: `${cellName(k)} 칸을 ${auto ? '자동 배치로 돌렸습니다' : '저장했습니다'}.` + (n ? ` 다른 수업 ${n}시간이 함께 자리를 옮겼습니다.` : '') };
  renderStatus(); $(`#view td[data-k="${k}"]`)?.focus({ preventScroll: true });
}

/* ---------- 사용법 안내 (움직이는 그림을 넘겨 보기) ---------- */
const GK = 'elem-timetable-guide', gd = $('#guide');
let gi = 0;
function gGrid(rows, fn) {
  let h = '<b></b><em style="grid-column:span 5">월</em><em style="grid-column:span 5">화</em>';
  for (let r = 0; r < rows; r++) { h += `<b>3-${r + 1}</b>`; for (let c = 0; c < 10; c++) h += fn(r, c) || '<i></i>'; }
  return `<div class="g-grid" style="--cols:10">${h}</div>`;
}
const CUR = '<svg class="g-cur c-menu" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.5 4 7.5-3 1.5-4-7.5L4 19z" fill="#fff" stroke="#1C1F23" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const GUIDE = [
  { t: '전담 시간표를 자동으로 짜 줍니다',
    p: '전담·협력강사 수업을 반 차례대로 계단처럼 놓고, 나머지 칸은 담임 수업으로 채웁니다. 우리 학교 값만 넣으면 됩니다.',
    art: () => gGrid(6, (r, c) => c === r ? `<i class="on g-pop" style="--i:${r}"></i>` : c === r + 4 ? `<i class="on g-pop" style="--i:${r + 6}"></i>` : '') },
  { t: '① 우리 학교 정보 넣기',
    p: '처음에는 위쪽의 "초기 설정"을 누르세요. 학년별 학급 수와 요일별 교시를 차례로 적으면 됩니다. 과목별 주당 시수는 설정 탭에서 확인합니다.',
    art: () => `<div class="g-card"><h4>학급·교시</h4><div class="g-field">3학년 학급 수<span class="g-pop" style="--i:1">6</span></div><div class="g-field">월요일 교시<span class="g-pop" style="--i:5">5</span></div><div class="g-field">점심<span class="g-pop" style="--i:9">4교시 뒤</span></div></div>
      <div class="g-card"><h4>주당 시수</h4><div class="g-field">국어<span class="g-pop" style="--i:13">6</span></div><div class="g-field">영어<span class="g-pop" style="--i:16">2</span></div><div class="g-field">과학<span class="g-pop" style="--i:19">3</span></div></div>` },
  { t: '② 전담 선생님 추가',
    p: '"영어 34 2"처럼 과목, 학년, 학급당 주 시간을 한 줄로 적고 Enter를 누르면 선생님이 추가되고 바로 배치됩니다.',
    art: () => `<div class="g-col"><div class="g-input"><span class="tx">영어 34 2</span><span class="caret"></span></div><div class="g-keys"><span class="g-key k-enter">Enter ⏎</span></div><div class="g-row g-new"><i></i><b>영어1</b>영어 · 3·4학년 · 주 2시간</div></div>`
      + gGrid(6, (r, c) => c === r || c === r + 4 ? `<i><u class="g-late" style="--i:${c}"></u></i>` : '') },
  { t: '③ 칸을 누르면 할 일 메뉴',
    p: '전체 화면에서 칸을 누르면 그 옆에 메뉴가 뜹니다. 고치기, 다른 칸과 바꾸기, 시간 옮기기, 비워 둘 시간 정하기를 고르면 됩니다.',
    art: () => gGrid(6, (r, c) => r === 2 && c === 2 ? `<i class="on"><span class="g-rip r-menu"></span>${CUR}<div class="g-menu"><p>고치기</p><p class="hi">다른 칸과 바꾸기</p><p>영어1 시간 옮기기</p><p>비워 둘 시간으로 정하기</p></div></i>` : c === r || c === r + 4 ? '<i class="on"></i>' : '') },
  { t: '④ 계단을 통째로 옮기기',
    p: '메뉴에서 "시간 옮기기"를 고르고 칸에 마우스를 올리면 그 자리에서 시작하는 모습이 미리 보입니다. 방향키로 한 칸씩 밀고 Enter로 정합니다.',
    art: () => gGrid(6, (r, c) => c === r ? '<i class="pv mv"></i>' : (c + r) % 7 === 3 ? '<i class="on2"></i>' : '')
      + `<div class="g-col"><div class="g-keys"><span class="g-key">←</span><span class="g-key k-right">→</span>시작 시간 바꾸기</div><div class="g-keys"><span class="g-key">↑</span><span class="g-key">↓</span>시작 반 바꾸기</div><div class="g-keys"><span class="g-key">R</span>순서 뒤집기 (54321)</div><div class="g-keys"><span class="g-key">Enter</span>이대로 정하기</div></div>` },
  { t: '⑤ 비워 둘 시간과 되돌리기',
    p: '통합학급처럼 전담 수업을 넣지 않을 칸은 "비워 둘 시간"으로 정하면 수업이 비켜 갑니다. 잘못 바꿨으면 Ctrl+Z로 되돌립니다. 바꾼 내용은 자동으로 저장됩니다.',
    art: () => gGrid(6, (r, c) => r === 2 && c === 2 ? '<i><s class="hz"></s><u class="dodge"></u><span class="g-note hz" style="left:-1.2rem;top:-1.5rem">통합학급</span></i>' : c === r || c === r + 4 ? '<i class="on"></i>' : '')
      + '<div class="g-col"><div class="g-keys"><span class="g-key k-undo">Ctrl</span>+<span class="g-key k-undo">Z</span>되돌리기</div><span class="g-chip save">✓ 자동 저장됨</span></div>' },
  { t: '⑥ 2부제 급식 · 격주(0.5시간) · 함께 들어가기',
    p: '학급·교시에서 2부제 급식을 켜면 4교시가 저·고학년으로 나뉘고 교사 점심시간이 자동 보장됩니다. "음악 5 0.5", "원어민 영어 56 1 함께"처럼 격주·원어민 동시 수업과 특별실 방과후 불가 시간도 넣을 수 있습니다.',
    art: () => `<div class="g-card"><h4>학교 맞춤 기능</h4><div class="g-field">2부제 급식<span>4고 / 4저</span></div><div class="g-field">격주(0.5시간)<span>홀수주 / 짝수주</span></div><div class="g-field">원어민 동시<span>영어 + 원어민</span></div><div class="g-field">특별실 방과후<span>불가 시간 지정</span></div></div>` },
  { t: '⑦ 나눠 보고 내보내기',
    p: '교사별·학급별·특별실별 탭에서 각자의 시간표를 보고, 한글(.hwpx)·엑셀 파일이나 인쇄로 내보냅니다. 이 안내는 위쪽 "사용법"에서 다시 볼 수 있습니다.',
    art: () => '<div><div class="g-tabs"><span>전체</span><span>교사별</span><span>학급별</span><span>특별실별</span><b></b></div><div class="g-mini"><div></div><div></div><div></div></div></div><div class="g-col"><span class="btn">한글·엑셀</span><span class="btn">인쇄</span></div>' },
];
function guideShow(i) {
  gi = Math.max(0, Math.min(GUIDE.length - 1, i));
  const g = GUIDE[gi], last = gi === GUIDE.length - 1;
  gd.innerHTML = `<div class="g-in"><div class="g-art" aria-hidden="true">${g.art()}</div>
    <div class="g-txt"><p class="g-step">${gi + 1} / ${GUIDE.length}</p><h2 id="gTitle">${esc(g.t)}</h2><p>${esc(g.p)}</p></div>
    <div class="g-foot">${last ? '<button class="btn" data-g="skip">예시로 둘러보기</button>' : '<button class="btn" data-g="skip">건너뛰기</button>'}
      <span class="g-dots">${GUIDE.map((_, j) => `<button data-g="${j}" aria-label="${j + 1}번째 장" aria-current="${j === gi}"></button>`).join('')}</span>
      <button class="btn" data-g="prev" ${gi ? '' : 'disabled'}>이전</button>
      <button class="btn primary" data-g="${last ? 'wizard' : 'next'}">${last ? '초기 설정 시작' : '다음 →'}</button></div></div>`;
  gd.querySelector('.g-foot .primary').focus();
}
function guideOpen(i = 0) { closeMenu(false); if (!gd.open) gd.showModal(); guideShow(i); }
gd.addEventListener('close', () => { try { localStorage.setItem(GK, '1'); } catch {} });
gd.addEventListener('click', e => {
  const b = e.target.closest('[data-g]');
  if (!b) { if (e.target === gd) gd.close(); return; }
  const a = b.dataset.g;
  if (a === 'next') guideShow(gi + 1);
  else if (a === 'prev') guideShow(gi - 1);
  else if (a === 'skip') gd.close();
  else if (a === 'wizard') { gd.close(); wizStart(true); }
  else guideShow(+a);
});
gd.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') { e.preventDefault(); guideShow(gi + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); guideShow(gi - 1); }
});

/* ---------- 초기 설정 (학급 수 → 교시 → 전담 → 확인) ---------- */
const wz = $('#wiz'), WSTEPS = ['학급 수', '교시', '전담 선생님', '확인'];
let W = null;
async function wizStart(confirm) {
  const blank = state.sample && !Object.keys(state.fixed).length && !Object.keys(state.protect).length;
  if (confirm && !blank && !await ask('처음부터 다시 설정할까요?',
    '학급 수, 교시, 전담 선생님을 차례로 새로 입력합니다. 지금 시간표의 전담·강사 목록, 직접 고친 칸, 비워 둘 시간은 모두 지워집니다. 주당 시수와 특별실은 그대로 둡니다. 마친 뒤에도 되돌리기(Ctrl+Z)로 지금 상태로 돌아올 수 있습니다.',
    '새로 설정하기', '취소')) return;
  const d = JSON.parse(JSON.stringify(state));
  Object.assign(d, { teachers: [], fixed: {}, protect: {}, sample: false, hold: false }); delete d.base;
  { const s0 = TT.sample(); Object.assign(d, { periods: s0.periods, lunch: s0.lunch }); if (state.sample) d.classes = s0.classes; }   // 교시·점심은 학교 기본값에서 시작
  W = { i: 0, d, msg: '', ok: false };
  closeMenu(false); wizShow(); if (!wz.open) wz.showModal(); wizFocus();
}
const wzSubj = (d, id) => (d.subjects.find(s => s.id === id) || {}).name || '과목 없음';
function wizShow() {
  const { i, d } = W;
  let body;
  if (i === 0) body = `<h2>학년별 학급 수</h2><p>학년마다 반이 몇 개인지 적어 주세요. 없는 학년은 0으로 둡니다.</p>
    <div class="wz-cls">${d.classes.map((n, g) => `<label>${g + 1}학년<input class="wz-n" type="number" min="0" max="20" data-w="cls" data-g="${g}" value="${n}"></label>`).join('')}</div>`;
  else if (i === 1) body = `<h2>요일별 교시 수</h2><p>학년마다 요일별로 몇 교시까지 하는지 적고, 점심이 몇 교시 뒤인지 정해 주세요(최대 7교시). 학교 기본값으로 채워 두었습니다.</p>
    <table class="wz-per"><thead><tr><th></th>${DAYS.map(dn => `<th>${dn}</th>`).join('')}<th>점심<br><small>몇 교시 뒤</small></th><th>주 합계</th></tr></thead><tbody>
    ${d.periods.map((r, g) => `<tr><td>${g + 1}학년</td>${r.map((v, di) => `<td><input type="number" min="0" max="${MAXP}" data-w="per" data-g="${g}" data-d="${di}" value="${v}" aria-label="${g + 1}학년 ${DAYS[di]}요일"></td>`).join('')}
      <td><input type="number" min="1" max="${MAXP}" data-w="lun" data-g="${g}" value="${d.lunch[g]}" aria-label="${g + 1}학년 점심"></td><td class="wz-tot" data-tot="${g}">${r.reduce((a, b) => a + b, 0)}</td></tr>`).join('')}</tbody></table>
    <div class="stagger-bar"><label class="check"><input type="checkbox" data-w="stagger" ${d.staggerLunch ? 'checked' : ''}>2부제 급식 시차 적용 (학년별 점심이 다를 때 4교시를 저·고학년으로 분리)</label>
      <div class="bar presets"><span class="muted">빠른 설정:</span>
        <button type="button" class="btn small" data-w="presetStagger" data-v="3">1~3학년 3교시 뒤 · 4~6학년 4교시 뒤</button>
        <button type="button" class="btn small" data-w="presetStagger" data-v="4">1~4학년 3교시 뒤 · 5~6학년 4교시 뒤</button>
        <button type="button" class="btn small" data-w="presetStagger" data-v="0">1부제(모두 4교시 뒤)</button></div></div>`;
  else if (i === 2) body = `<h2>전담 선생님과 강사</h2><p>과목, 학년, 학급당 주 시간을 한 줄로 적고 Enter를 누르세요. 격주(0.5시간)나 원어민 동시 수업(함께)도 바로 적을 수 있습니다. 다 적었으면 빈칸에서 Enter를 누르세요.</p>
    <div class="wz-add"><input type="text" id="wzQ" placeholder="예: 영어 34 2 / 음악 5 0.5 / 원어민 영어 56 1 함께" aria-label="전담 추가"><button class="btn primary" data-w="add">추가</button></div>
    <p class="wz-msg${W.ok ? ' ok' : ''}" role="status">${esc(W.msg)}</p>
    <ul class="wz-list">${d.teachers.map(t => W.edit === t.id ? wizEditRow(d, t) : `<li class="wz-item" data-w="edit" data-t="${t.id}" tabindex="0" title="눌러서 고치기"><span class="sw ${kc(t)}" style="${tcol(t)}"></span><b>${esc(t.name)}</b>${esc(wzSubj(d, t.subj))} · ${t.grades.join('·')}학년 · 학급당 주 ${t.h}시간${t.week ? ' · 격주(' + wLabel(t.week) + ')' : ''}${t.cls ? ' · ' + esc(t.cls) + '반' : ''}${t.pair ? ' · 전담과 함께' : ''}${t.block === 1 ? ' · 연강' : ''}${kc(t) === 'co' && !t.pair ? ' · 협력강사' : kc(t) === 'fac' ? ' · 담임 수업(특별실)' : ''}<span class="wz-hint">고치기</span><button class="btn x" data-w="del" data-t="${t.id}" aria-label="${esc(t.name)} 빼기">×</button></li>`).join('') || '<li class="muted">아직 없습니다. 위 칸에 적거나 아래 예시를 눌러 보세요.</li>'}</ul>
    <div class="wz-ex">예시 넣기 ${['영어 34 2', '영어 5 3', '영어 6 3', '과학 5 3', '과학 6 3', '체육 34 1 협력', '음악 5 0.5', '도덕 5 0.5 짝수주', '원어민 영어 56 1 함께', '도덕 3-4 1'].map(x => `<button data-w="ex" data-v="${x}">${x}</button>`).join('')}</div>`;
  else {
    const p = TT.generate(d), rows = Object.values(p.rows);
    const want = Math.round(rows.reduce((a, r) => a + r.want, 0) * 10) / 10, lack = Math.round(rows.reduce((a, r) => a + Math.max(0, r.want - r.placed) + (r.forced || 0), 0) * 10) / 10;
    body = `<h2>이대로 시작할까요?</h2><p>"시작하기"를 누르면 바로 자동 배치합니다. 주당 시수와 특별실은 지금 값 그대로 쓰며, 설정 탭에서 언제든 바꿀 수 있습니다.</p>
      <div class="wz-sum"><div>학급<b>${d.classes.reduce((a, n) => a + n, 0)}개</b></div><div>전담·강사<b>${d.teachers.length}개</b></div><div>넣을 수업<b>주 ${fmtH(want)}시간</b></div></div>
      ${!d.teachers.length ? '<p class="wz-msg">전담 선생님이 없으면 담임 수업만 채워집니다. 나중에 설정 탭에서 추가해도 됩니다.</p>'
        : lack > 0 ? `<p class="wz-msg">자리가 모자라 다른 반 수업과 겹치게 들어가는 수업이 있습니다: ${esc(d.teachers.filter(t => p.rows[t.id] && (p.rows[t.id].placed + 1e-6 < p.rows[t.id].want || p.rows[t.id].forced)).map(t => `${t.name}(주 ${fmtH(p.rows[t.id].want)}시간 중 ${fmtH(Math.max(0, p.rows[t.id].want - p.rows[t.id].placed) + (p.rows[t.id].forced || 0))}시간)`).join(', '))}.
            한 사람이 같은 시간에 두 반을 가르칠 수 없어 넘는 시간은 겹치게 넣고, 표에서 빨간 테두리로 보여 줍니다.</p>` : '<p class="wz-msg ok">모든 수업이 자리에 들어갑니다.</p>'}`;
  }
  wz.innerHTML = `<div class="g-in"><ol class="wz-steps">${WSTEPS.map((s, j) => `<li class="${j < i ? 'done' : ''}"${j === i ? ' aria-current="step"' : ''}>${j + 1}. ${s}</li>`).join('')}</ol>
    <div class="wz-body">${body}</div>
    <div class="g-foot"><button class="btn" data-w="cancel">닫기</button><span class="g-dots"></span>
      <button class="btn" data-w="prev" ${i ? '' : 'disabled'}>이전</button><button class="btn primary" data-w="next">${i === 3 ? '시작하기' : '다음 →'}</button></div></div>`;
}
function wizEditRow(d, t) {
  const opt = (v, txt, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(txt)}</option>`;
  return `<li class="wz-edit" data-id="${t.id}"><span class="sw ${kc(t)}" style="${tcol(t)}"></span>
    <label>이름<input type="text" data-e="name" value="${esc(t.name)}" maxlength="20"></label>
    <label>구분<select data-e="kind">${opt('jd', '전담', kc(t))}${opt('co', '협력강사', kc(t))}${opt('fac', '담임 수업(특별실)', kc(t))}</select></label>
    <label>과목<select data-e="subj">${d.subjects.map(s => opt(s.id, s.name, t.subj)).join('')}</select></label>
    <label>학년<input type="text" class="gr" inputmode="numeric" data-e="grades" value="${t.grades.join('')}" placeholder="34"></label>
    <label>학급당 주<input type="number" class="n" min="0" max="${MAXP}" data-e="h" value="${t.h}"></label>
    <label>주기<select data-e="week">${opt('', '매주', t.week || '')}${opt('odd', '격주·홀수주', t.week || '')}${opt('even', '격주·짝수주', t.week || '')}</select></label>
    <label>함께 들어가기<select data-e="pair">${opt('', '단독', t.pair ? '@subj' : '')}${opt('@subj', '전담과 함께(원어민)', t.pair ? '@subj' : '')}</select></label>
    <label>연속<select data-e="block">${opt('0', '과목 따름', String(t.block || 0))}${opt('1', '2시간 연속', String(t.block || 0))}${opt('-1', '1시간씩', String(t.block || 0))}</select></label>
    <label>담당 반<input type="text" class="cs" data-e="cls" value="${esc(t.cls)}" placeholder="전체"></label>
    <span class="wz-eb"><button class="btn small primary" data-w="save">저장</button><button class="btn small" data-w="unedit">취소</button></span></li>`;
}
// 고치던 줄을 저장한다. 바꿀 것이 없거나 고치는 줄이 없으면 true
function wizSave() {
  const li = wz.querySelector('.wz-edit'), t = li && W.d.teachers.find(x => x.id === li.dataset.id);
  if (!t) { W.edit = null; return true; }
  const v = k => li.querySelector(`[data-e="${k}"]`).value, grades = parseGrades(v('grades'));
  if (!grades.length) { W.msg = '학년을 적어 주세요. 예: 34'; W.ok = false; wizShow(); li && wz.querySelector('[data-e="grades"]')?.focus(); return false; }
  t.name = v('name').trim().slice(0, 20) || t.name; t.kind = ['jd', 'co', 'fac'].includes(v('kind')) ? v('kind') : 'jd';
  if (W.d.subjects.some(s => s.id === v('subj'))) t.subj = v('subj');
  t.grades = grades; t.h = TT.int(v('h'), 0, MAXP, t.h); t.week = v('week') === 'odd' || v('week') === 'even' ? v('week') : '';
  t.pair = t.kind !== 'fac' ? v('pair') : ''; if (t.pair) t.kind = 'co';
  t.block = Number(v('block')) === 1 ? 1 : Number(v('block')) === -1 ? -1 : 0;
  t.cls = v('cls').replace(/[^\d,~\- ]/g, '').trim().slice(0, 30);
  W.edit = null; W.msg = `${t.name}: 고쳤습니다.`; W.ok = true;
  return true;
}
function wizFocus() { (wz.querySelector('.wz-edit input') || wz.querySelector('#wzQ') || wz.querySelector('.wz-body input') || wz.querySelector('[data-w=next]')).focus(); }
// 이름이 같은 줄(한 사람)이 맡는 주당 시간과, 그 사람이 수업할 수 있는 칸(맡은 학년의 교시·수업 요일 기준)
function personLoad(st, name) {
  const rows = st.teachers.filter(t => t.name.trim() === name.trim() && TT.kc(t) !== 'fac');
  let need = 0; const per = [0, 0, 0, 0, 0];
  for (const t of rows) {
    const cl = TT.classesOf(st, t); need += cl.length * t.h * (t.week ? 0.5 : 1);
    for (let d = 0; d < 5; d++) if (t.days[d]) for (const [g] of cl) per[d] = Math.max(per[d], st.periods[g - 1][d]);
  }
  return { need: Math.round(need * 10) / 10, cap: per.reduce((a, b) => a + b, 0), per: DAYS.map((dn, d) => per[d] ? dn + per[d] : '').filter(Boolean).join('·') };
}
function quickSummary(st, r) {
  const base = r.week
    ? `${r.name}: 추가했습니다(${r.grades.join('·')}학년, 격주 ${wLabel(r.week)} ${r.h}시간 = 주 평균 ${fmtH(r.h * 0.5)}시간). ${r.week === 'odd' ? '짝수주' : '홀수주'} 수업을 추가하면 한 칸에 짝지어집니다.`
    : `${r.name}: 추가했습니다(${r.grades.join('·')}학년, 학급당 주 ${r.h}시간${r.pair ? ' · 전담 수업에 함께 들어가기' : ''}${r.block === 1 ? ' · 2시간 연속' : ''}).`;
  const zeroG = r.grades.filter(g => TT.eff(st, r.subj, g) <= 0);
  if (zeroG.length && !r.pair) {
    const sjNm = (st.subjects.find(s => s.id === r.subj) || {}).name || '이 과목';
    return base + ` (참고: '설정 > 주당 시수'에서 ${zeroG.join('·')}학년 ${sjNm}이 0시간입니다. 시수를 맞춰 주세요.)`;
  }
  return base;
}
function wizAdd(txt) {
  const keep = state; let r;
  state = W.d; try { r = parseQuick(txt); } finally { state = keep; }
  if (typeof r === 'string') { W.msg = r; W.ok = false; }
  else {
    W.d.teachers.push(r); W.msg = quickSummary(W.d, r); W.ok = true;
    const over = personLoad(W.d, r.name);
    if (over.need > over.cap) { W.ok = false; W.msg = `${r.name}: 넣었습니다. 다만 한 사람이 주 ${fmtH(over.need)}시간을 맡는데 수업할 수 있는 시간은 ${over.per} = ${over.cap}칸이라, ${fmtH(over.need - over.cap)}시간은 같은 시간에 겹치게 들어갑니다(빨간 테두리로 표시).`; }
  }
  wizShow(); wizFocus();
  return typeof r !== 'string';
}
function wizGo(n) {
  if (W.edit && !wizSave()) return;
  if (n > 0 && W.i === 2) { const q = $('#wzQ'); if (q && q.value.trim() && !wizAdd(q.value)) return; }
  if (n > 0 && W.i === 3) return wizFinish();
  W.i = Math.max(0, Math.min(3, W.i + n)); W.msg = ''; wizShow(); wizFocus();
}
function wizFinish() {
  const d = W.d; W = null; wz.close();
  state = d; focusT = null; mode = 'edit'; resetPick(); drawer = { kind: '', k: '' }; quickMsg = '';
  if (location.hash !== '#all') location.hash = '#all';
  changed('fresh');
  flash = { cls: 'ok', txt: '새로 설정해 배치했습니다. 칸을 누르면 고칠 수 있고, 되돌리기(Ctrl+Z)로 설정 전으로 돌아갈 수 있습니다.' };
  renderStatus();
}
wz.addEventListener('input', e => {
  const el = e.target, w = el.dataset.w, g = +el.dataset.g; if (!W || !w) return;
  if (w === 'cls') W.d.classes[g] = TT.int(el.value, 0, 20, 0);
  else if (w === 'per') { W.d.periods[g][+el.dataset.d] = TT.int(el.value, 0, MAXP, 0); const t = wz.querySelector(`[data-tot="${g}"]`); if (t) t.textContent = W.d.periods[g].reduce((a, b) => a + b, 0); }
  else if (w === 'lun') W.d.lunch[g] = TT.int(el.value, 1, MAXP, 4);
  else if (w === 'stagger') W.d.staggerLunch = el.checked;
});
wz.addEventListener('click', e => {
  const b = e.target.closest('[data-w]'); if (!b || !W || b.tagName === 'INPUT') return;
  const w = b.dataset.w;
  if (w === 'next') wizGo(1);
  else if (w === 'prev') wizGo(-1);
  else if (w === 'cancel') { W = null; wz.close(); }
  else if (w === 'add') { const q = $('#wzQ'); if (q.value.trim()) wizAdd(q.value); else q.focus(); }
  else if (w === 'ex') wizAdd(b.dataset.v);
  else if (w === 'del') { W.d.teachers = W.d.teachers.filter(t => t.id !== b.dataset.t); if (W.edit === b.dataset.t) W.edit = null; W.msg = ''; wizShow(); wizFocus(); }
  else if (w === 'edit') { if (W.edit && !wizSave()) return; W.edit = b.dataset.t; W.msg = ''; wizShow(); wizFocus(); }
  else if (w === 'save') { if (wizSave()) { wizShow(); wizFocus(); } }
  else if (w === 'unedit') { W.edit = null; W.msg = ''; wizShow(); wizFocus(); }
  else if (w === 'presetStagger') { applyStaggerPreset(W.d, +b.dataset.v); wizShow(); }
});
wz.addEventListener('keydown', e => {
  if (!W || e.isComposing) return;
  const el = e.target;
  if (e.key === 'Escape' && W.edit) { e.preventDefault(); W.edit = null; W.msg = ''; wizShow(); wizFocus(); return; }
  if (e.key !== 'Enter') return;
  if (el.closest('.wz-edit') && el.tagName !== 'BUTTON') { e.preventDefault(); if (wizSave()) { wizShow(); wizFocus(); } }
  else if (el.classList.contains('wz-item')) { e.preventDefault(); el.click(); }
  else if (el.id === 'wzQ') { e.preventDefault(); if (el.value.trim()) wizAdd(el.value); else wizGo(1); }
  else if (el.tagName === 'INPUT') { e.preventDefault(); wizGo(1); }
});
wz.addEventListener('close', () => { W = null; });
wz.addEventListener('cancel', e => { if (W && W.edit) e.preventDefault(); });   // 고치는 중 Esc는 고치기만 취소

/* ---------- 표 내보내기 ---------- */
function matrixRows() {
  const tl = tlOf();
  const rows = [['학급', ...DAYS.flatMap(d => tl.slots.map(sl => d + sl.short))]];
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) {
    const r = [`${g}-${c}`];
    for (let d = 0; d < 5; d++) for (const sl of tl.slots) {
      if (sl.p >= state.periods[g - 1][d] || tl.slotOf(g, sl.p).idx !== sl.idx) { r.push(''); continue; }
      const x = cellInfo(g, c, d, sl.p);
      if (x.split) {
        const oN = x.split.o.t ? `(${x.split.o.t.name})` : '', eN = x.split.e.t ? `(${x.split.e.t.name})` : '';
        r.push(`${x.split.o.short || '-'}${oN}/${x.split.e.short || '-'}${eN}`);
      } else {
        const co = x.coNames?.length ? '+' + x.coNames.join(',') : '';
        r.push(x.txt + (x.t ? `(${x.t.name}${co})` : ''));
      }
    }
    rows.push(r);
  }
  return rows;
}
function exportXlsx() {
  if (!window.XLSX) return ask('엑셀 파일을 만들 수 없습니다', '인터넷에 연결된 상태에서 다시 열어 주세요. 그동안은 표 복사를 쓰면 엑셀에 붙여 넣을 수 있습니다.', '확인');
  const tl = tlOf(), wb = XLSX.utils.book_new();
  const blockTL = (title, fn) => [[title], ['', ...DAYS], ...tl.slots.map((sl, si) => [sl.label, ...DAYS.map((_, d) => fn(d, si))]), []];
  const blockP = (title, mp, fn) => [[title], ['', ...DAYS], ...Array.from({ length: mp }, (_, p) => [p + 1 + '교시', ...DAYS.map((_, d) => fn(d, p))]), []];
  const sheet = (name, rows, empty) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows.length ? rows : [[empty]]), name);
  sheet('전체', matrixRows());
  const tr = [];
  for (const { name, rows } of people()) {
    const ids = new Set(rows.map(t => t.id)), m = {};
    for (const [k, v] of Object.entries(plan.grid)) {
      const [g, c, d, p] = k.split('-').map(Number), si = tl.slotOf(g, p).idx;
      for (const pt of cellParts(v)) {
        const hit = ids.has(pt.t) || (pt.co || []).some(co => ids.has(co.t));
        if (hit) ((m[d + '-' + si] ||= [])).push(`${g}-${c}${pt.w ? '(' + (pt.w === 'odd' ? '홀' : '짝') + ')' : ''}`);
      }
    }
    tr.push(...blockTL(`${name} (${kc(rows[0]) === 'co' ? '협력강사' : '전담'}, ${[...new Set(rows.map(t => subj(t.subj)?.name || ''))].join('·')})`, (d, si) => (m[d + '-' + si] || []).join(' / ')));
  }
  sheet('교사별', tr, '교사 없음');
  const cr = [];
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) {
    const mp = rowsFor([g]);
    cr.push(...blockP(`${g}학년 ${c}반`, mp, (d, p) => {
      const x = cellInfo(g, c, d, p);
      if (x.split) return `홀:${x.split.o.s?.name || '-'}${x.split.o.t ? '(' + x.split.o.t.name + ')' : ''} / 짝:${x.split.e.s?.name || '-'}${x.split.e.t ? '(' + x.split.e.t.name + ')' : ''}`;
      const co = x.coNames?.length ? '+' + x.coNames.join(',') : '';
      return x.s ? x.s.name + (x.t ? ` (${kc(x.t) === 'fac' && x.r ? x.r.name : x.t.name}${co})` : '') : x.v?.memo || '';
    }));
  }
  sheet('학급별', cr, '학급 없음');
  const rr = [];
  for (const r of state.rooms) {
    const m = {}, offSet = new Set(r.off || []);
    for (const [k, v] of Object.entries(plan.grid)) {
      const [g, c, d, p] = k.split('-').map(Number), si = tl.slotOf(g, p).idx;
      for (const pt of cellParts(v)) {
        if (pt.r === r.id) {
          const t = teacher(pt.t);
          (m[d + '-' + si] ||= []).push(`${g}-${c} ${subj(pt.s)?.name || ''}${t && kc(t) !== 'fac' ? ' (' + t.name + ')' : ''}${pt.w ? '[' + (pt.w === 'odd' ? '홀' : '짝') + ']' : ''}`);
        }
      }
    }
    rr.push(...blockTL(r.name, (d, si) => m[d + '-' + si]?.length ? m[d + '-' + si].join(' / ') : TT.isOff(offSet, d, tl.slots[si]) ? '(불가)' : ''));
  }
  sheet('특별실별', rr, '특별실 없음');
  XLSX.writeFile(wb, '시간표.xlsx');
}

/* ---------- 한글 파일(.hwpx) ---------- */
function loadScript(src, globalName) {
  return new Promise((res, rej) => {
    if (window[globalName]) return res();
    const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('load ' + src));
    document.head.appendChild(sc);
  });
}
const rowsFor = gs => Math.max(1, ...gs.map(g => Math.max(...state.periods[g - 1])));
const offAt = (gs, d, p) => gs.every(g => p >= state.periods[g - 1][d]);
function hwpxPages(kind) {
  const pages = [], tl = tlOf(), blank = n => Array.from({ length: n }, () => Array(5).fill(null));
  if (kind === 'teachers') for (const { name, rows } of people()) {
    const ids = new Set(rows.map(t => t.id)), gs = [...new Set(rows.flatMap(t => t.grades))].filter(g => state.classes[g - 1]);
    const n = tl.ns, rowLabels = tl.slots.map(s => s.short), cells = blank(n), subs = new Set(rows.map(t => t.subj));
    const offSets = rows.map(t => new Set(t.off || []));
    for (let si = 0; si < n; si++) for (let d = 0; d < 5; d++) {
      const sl = tl.slots[si];
      const noCls = gs.length && offAt(gs, d, sl.p);
      const blk = rows.every((t, i) => !t.days[d] || TT.isOff(offSets[i], d, sl));
      cells[si][d] = { kind: noCls || blk ? 'off' : 'paper', a: blk && !noCls ? '불가' : '' };
    }
    const hits = {}; let total = 0;
    for (const [k, v] of Object.entries(plan.grid)) {
      const [g, c, d, p] = k.split('-').map(Number), si = tl.slotOf(g, p).idx;
      for (const pt of cellParts(v)) {
        const isMain = ids.has(pt.t), isCo = (pt.co || []).some(co => ids.has(co.t));
        if (!isMain && !isCo) continue;
        total += pt.w ? 0.5 : 1;
        ((hits[d + '-' + si] ||= [])).push({ g, c, s: pt.s, r: pt.r, w: pt.w, isCo });
      }
    }
    for (const [ds, arr] of Object.entries(hits)) {
      const [d, si] = ds.split('-').map(Number);
      if (arr.length === 1) {
        const x = arr[0];
        cells[si][d] = { kind: 'lesson', a: `${x.g}-${x.c}`, b: [subs.size > 1 ? subj(x.s)?.name : '', room(x.r)?.name || '', x.w ? wLabel(x.w) : '', x.isCo ? '합동' : ''].filter(Boolean).join(' · ') };
      } else {
        const o = arr.find(x => x.w === 'odd') || arr[0], e = arr.find(x => x.w === 'even') || arr[1];
        cells[si][d] = { kind: 'lesson', a: `${o.g}-${o.c}/${e.g}-${e.c}`, b: '홀수주 / 짝수주' };
      }
    }
    const t0 = rows[0];
    pages.push({ title: `${name} 시간표`, sub: `${kc(t0) === 'co' ? '협력강사' : '전담'} · ${[...subs].map(id => subj(id)?.name || '').join('·')} · ${gs.join('·')}학년 · 주 ${fmtH(Math.round(total * 10) / 10)}시간`, rows: n, rowLabels, cells });
  }
  if (kind === 'classes' || kind === 'grade') for (let g = 1; g <= G; g++) {
    if (kind === 'grade' && g !== classGrade) continue;
    for (let c = 1; c <= state.classes[g - 1]; c++) {
      const n = rowsFor([g]), cells = blank(n);
      for (let p = 0; p < n; p++) for (let d = 0; d < 5; d++) {
        if (p >= state.periods[g - 1][d]) { cells[p][d] = { kind: 'off' }; continue; }
        const v = plan.grid[key(g, c, d, p)];
        if (v?.split) {
          const o = partDesc(v.odd), e = partDesc(v.even);
          cells[p][d] = { kind: o.t || e.t ? 'lesson' : 'paper', a: `${o.s?.short || '-'}/${e.s?.short || '-'}`, b: `홀:${o.t ? o.t.name : '담임'} / 짝:${e.t ? e.t.name : '담임'}` };
          continue;
        }
        const x = v || {}, sj = subj(x.s), t = teacher(x.t), r = room(x.r), cos = (x.co || []).map(co => teacher(co.t)?.name).filter(Boolean);
        const who = t ? (kc(t) === 'fac' ? (r ? r.name : '') : t.name + (cos.length ? '+' + cos.join(',') : '') + (r ? ' · ' + r.name : '')) : sj && x.memo ? x.memo : '';
        cells[p][d] = { kind: t ? 'lesson' : sj ? 'paper' : 'free', a: sj ? sj.name : x.memo || '', b: who };
      }
      pages.push({ title: `${g}학년 ${c}반 시간표`, sub: `점심은 ${state.lunch[g - 1]}교시 뒤 · 색이 있는 칸은 전담·강사 수업`, rows: n, cells });
    }
  }
  if (kind === 'rooms') for (const r of state.rooms) {
    const n = tl.ns, rowLabels = tl.slots.map(s => s.short), cells = blank(n), offSet = new Set(r.off || []), hits = {}; let total = 0;
    for (let si = 0; si < n; si++) for (let d = 0; d < 5; d++) {
      const blk = TT.isOff(offSet, d, tl.slots[si]);
      cells[si][d] = { kind: blk ? 'off' : 'paper', a: blk ? '불가' : '' };
    }
    for (const [k, v] of Object.entries(plan.grid)) {
      const [g, c, d, p] = k.split('-').map(Number), si = tl.slotOf(g, p).idx;
      for (const pt of cellParts(v)) if (pt.r === r.id) {
        total += pt.w ? 0.5 : 1;
        ((hits[d + '-' + si] ||= [])).push({ g, c, s: pt.s, t: teacher(pt.t), w: pt.w });
      }
    }
    for (const [ds, arr] of Object.entries(hits)) {
      const [d, si] = ds.split('-').map(Number);
      if (arr.length === 1) {
        const x = arr[0];
        cells[si][d] = { kind: 'lesson', a: `${x.g}-${x.c}`, b: (subj(x.s)?.name || '') + (x.t && kc(x.t) !== 'fac' ? ' · ' + x.t.name : ' · 담임') + (x.w ? ' · ' + wLabel(x.w) : '') };
      } else {
        const o = arr.find(x => x.w === 'odd') || arr[0], e = arr.find(x => x.w === 'even') || arr[1];
        cells[si][d] = { kind: 'lesson', a: `${o.g}-${o.c}/${e.g}-${e.c}`, b: '홀수주 / 짝수주' };
      }
    }
    pages.push({ title: `${r.name} 사용 시간표`, sub: `주 ${fmtH(Math.round(total * 10) / 10)}시간 사용`, rows: n, rowLabels, cells });
  }
  return pages;
}
async function exportHwpx(kind, btn) {
  const pages = hwpxPages(kind);
  if (!pages.length) return ask('만들 시간표가 없습니다', kind === 'rooms' ? '설정의 특별실에서 쓸 곳을 추가해 주세요.' : '설정에서 학급과 전담·강사를 먼저 입력해 주세요.', '확인');
  const label = btn.textContent; btn.disabled = true; btn.textContent = '만드는 중…';
  try {
    await Promise.all([loadScript('js/vendor/jszip.min.js', 'JSZip'), loadScript('js/hwpx-template.js', 'HwpxTemplate'), loadScript('js/export-hwpx.js', 'ExportHwpx')]);
    const day = new Date(), ymd = day.toLocaleDateString('sv-SE').replace(/-/g, '');
    const blob = await window.ExportHwpx.build({ pages, foot: `${day.toLocaleDateString('ko-KR')} 기준 · 전담 시간표 설계` });
    const name = { teachers: '교사별', classes: '학급별', grade: classGrade + '학년', rooms: '특별실별' }[kind];
    const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = `전담시간표_${name}_${ymd}.hwpx`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  } catch (err) {
    console.error('HWPX export', err);
    ask('한글 파일을 만들지 못했습니다', '인터넷 연결을 확인하고 다시 시도해 주세요. 그동안은 인쇄나 엑셀 파일을 쓸 수 있습니다.', '확인');
  } finally { btn.disabled = false; btn.textContent = label; }
}

/* ---------- 입력 처리 ---------- */
function parseGrades(txt) {
  const out = new Set(), s = String(txt).replace(/학년/g, '');
  for (const m of s.matchAll(/([1-6])\s*[-~]\s*([1-6])/g)) for (let g = Math.min(+m[1], +m[2]); g <= Math.max(+m[1], +m[2]); g++) out.add(g);
  for (const ch of s.replace(/([1-6])\s*[-~]\s*([1-6])/g, '')) if (ch >= '1' && ch <= '6') out.add(+ch);
  return [...out].sort((a, b) => a - b);
}
function nextColor() {
  const used = new Array(NCOL).fill(0);
  for (const t of state.teachers) used[((t.color % NCOL) + NCOL) % NCOL]++;
  return used.indexOf(Math.min(...used));
}
const newRow = o => ({
  id: uid('t'), name: '새 교사', kind: 'jd', subj: state.subjects[0]?.id ?? null, grades: [], h: 1, color: nextColor(),
  room: '', cls: '', start: 0, sd: 0, sp: 0, dir: 1, maxDay: 0, days: [true, true, true, true, true],
  week: '', block: 0, pair: '', off: [], ...o,
});
// "영어 34 2", "보건 5 0.5", "도덕 5 0.5 짝수주", "원어민 영어 56 1 합동", "뮤지컬 음악 6 2 연강 협력"
function parseQuick(txt) {
  txt = String(txt).trim().replace(/\s+/g, ' ');
  if (!txt) return '과목, 학년, 시수를 적어 주세요. 예: 영어 34 2';
  let sj = null, at = -1, len = 0;
  for (const s of [...state.subjects].sort((a, b) => b.name.length - a.name.length)) {
    for (const nm of [s.name, s.name.replace(/\s/g, '')]) { const i = txt.indexOf(nm); if (i >= 0 && !sj) { sj = s; at = i; len = nm.length; } }
  }
  if (!sj) { const tok = txt.split(' '), i = tok.findIndex(w => state.subjects.some(s => s.short === w)); if (i >= 0) { sj = state.subjects.find(s => s.short === tok[i]); at = tok.slice(0, i).join(' ').length + (i ? 1 : 0); len = tok[i].length; } }
  if (!sj) return `"${txt}"에서 과목을 찾지 못했습니다. '주당 시수' 표에 있는 과목 이름을 넣어 주세요. 예: 영어 34 2`;
  const name = txt.slice(0, at).trim().slice(0, 20), o = { subj: sj.id };
  let grades = null, h = null; const only = [], cnums = [];
  for (const w of txt.slice(at + len).trim().split(' ').filter(Boolean)) {
    const rm = state.rooms.find(r => r.name === w);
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
    else if (h === null && /^\d+(시간|시수)?$/.test(w)) h = TT.int(parseInt(w, 10), 0, MAXP, 1);
    else return `"${w}"를 읽지 못했습니다. 과목 뒤에 학년과 학급당 주 시수를 적어 주세요. 예: 영어 34 2`;
  }
  if (cnums.length) { if (!grades || grades.length !== 1) return '반 번호를 적을 때는 학년을 하나만 적어 주세요. 예: 도덕 3 4반 1 또는 도덕 3-4 1'; for (const c of cnums) only.push([grades[0], c]); }
  if (only.length) {
    const gs = [...new Set(only.map(x => x[0]))];
    if (gs.length > 1 || (grades && grades.some(g => g !== gs[0]))) return '한 번에 한 학년의 반만 적어 주세요. 예: 도덕 3-4 1, 도덕 3-2,4 1';
    const bad = only.find(([g, c]) => c < 1 || c > state.classes[g - 1]);
    if (bad) return `${bad[0]}학년에는 ${bad[1]}반이 없습니다(지금 ${state.classes[bad[0] - 1]}개 반). 학급 수를 먼저 확인해 주세요.`;
    grades = gs; o.cls = [...new Set(only.map(x => x[1]))].sort((a, b) => a - b).join(',');
  }
  if (!grades || !grades.length) return '몇 학년을 맡는지 적어 주세요. 예: 영어 34 2';
  o.grades = grades; o.h = h ?? Math.min(MAXP, Math.ceil(eff(sj.id, grades[0])) || 1);
  if (h === null && eff(sj.id, grades[0]) === 0.5 && !o.week) o.week = 'odd';
  o.name = name || (o.cls ? `${sj.name}(${grades[0]}-${o.cls})` : sj.name + (state.teachers.filter(t => t.subj === sj.id).length + 1));
  return newRow(o);
}
function quickAdd() {
  const el = $('#quick'), r = parseQuick(el.value);
  if (typeof r === 'string') { quickMsg = r; quickOk = false; refresh(); el.focus?.(); return; }
  state.teachers.push(r); state.sample = false; quickOk = true;
  quickMsg = quickSummary(state, r);
  changed('set'); const q = $('#quick'); if (q) { q.value = ''; q.focus(); }
}
function applyStaggerPreset(st, v) {
  if (v === 3) { st.lunch = [3, 3, 3, 4, 4, 4]; st.staggerLunch = true; }
  else if (v === 4) { st.lunch = [3, 3, 3, 3, 4, 4]; st.staggerLunch = true; }
  else { st.lunch = [4, 4, 4, 4, 4, 4]; st.staggerLunch = false; }
}
function clearOff(kind, id) {
  const obj = kind === 'r' ? room(id) : teacher(id); if (!obj || !obj.off?.length) return;
  obj.off = []; state.sample = false;
  if (kind === 't') dropBase(obj.id);
  else for (const t of state.teachers) if (t.room === obj.id) dropBase(t.id);
  changed('set');
}
function toggleOff(kind, id, keys) {
  const obj = kind === 'r' ? room(id) : teacher(id); if (!obj) return;
  const set = new Set(obj.off || []);
  const allOn = keys.every(k => set.has(k));
  for (const k of keys) allOn ? set.delete(k) : set.add(k);
  obj.off = [...set].sort();
  state.sample = false;
  if (kind === 't') dropBase(obj.id);
  else for (const t of state.teachers) if (t.room === obj.id) dropBase(t.id);
  changed('set');
}
const KEEPS = new Set(['sname', 'sshort', 'rname', 'tname', 'hold']);
const REPLACE = new Set(['tstart', 'tsd', 'tsp', 'tdir', 'tmax', 'tday', 'tweek', 'tblock', 'tpair']);
document.addEventListener('change', e => {
  const el = e.target, f = el.dataset.f;
  if (el.id === 'eT') { const t = teacher(el.value); if (t && subj(t.subj)) $('#eS').value = t.subj; return; }
  if (!f) return;
  if (f === 'fclass') { findCls = el.value; flash = null; return render(); }
  if (f === 'stone') { stOne = el.checked; flash = null; return render(); }
  if (f === 'altname') { const x = alts().find(y => y.id === el.dataset.a); if (x) { x.name = el.value.trim().slice(0, 20) || x.name; pushUndo(); snap = JSON.stringify(state); persist(); render(); } return; }
  if (f === 'staggerLunch') { state.staggerLunch = el.checked; state.sample = false; delete state.base; changed('set', true); return; }
  const g = +el.dataset.g, s = subj(el.dataset.s), t = teacher(el.dataset.t), r = room(el.dataset.r);
  const n = (lo, hi, def = 0) => TT.int(el.value, lo, hi, def);
  const nh = (lo, hi, def = 0) => TT.half(el.value, lo, hi, def);
  if ((f[0] === 's' && !s) || (f[0] === 't' && !t) || (f[0] === 'r' && !r)) return;
  if (f === 'classes') state.classes[g] = n(0, 20);
  else if (f === 'periods') state.periods[g][+el.dataset.d] = n(0, MAXP);
  else if (f === 'lunch') state.lunch[g] = n(1, MAXP, 4);
  else if (f === 'hours') state.hours[el.dataset.s][g] = nh(0, 12);
  else if (f === 'delta') state.delta[el.dataset.s][g] = nh(-9, 9);
  else if (f === 'hold') state.hold = el.checked;
  else if (f === 'sname') s.name = el.value.trim().slice(0, 20) || s.name;
  else if (f === 'sshort') s.short = [...el.value.trim()].slice(0, 2).join('') || [...s.name][0];
  else if (f === 'sblock') s.block = el.checked;
  else if (f === 'rname') r.name = el.value.trim().slice(0, 20) || r.name;
  else if (f === 'tname') t.name = el.value.trim().slice(0, 20) || t.name;
  else if (f === 'tkind') { t.kind = ['jd', 'co', 'fac'].includes(el.value) ? el.value : 'jd'; if (t.kind === 'fac') t.pair = ''; }
  else if (f === 'tsubj') { if (subj(el.value)) t.subj = el.value; }
  else if (f === 'th') t.h = n(0, MAXP);
  else if (f === 'tgrades') t.grades = parseGrades(el.value);
  else if (f === 'tcls') t.cls = el.value.replace(/[^\d,~\- ]/g, '').trim().slice(0, 30);
  else if (f === 'troom') t.room = room(el.value) ? el.value : '';
  else if (f === 'tweek') t.week = el.value === 'odd' || el.value === 'even' ? el.value : '';
  else if (f === 'tblock') t.block = Number(el.value) === 1 ? 1 : Number(el.value) === -1 ? -1 : 0;
  else if (f === 'tpair') { t.pair = String(el.value || '').trim().slice(0, 24); if (t.pair && t.kind !== 'co') t.kind = 'co'; }
  else if (f === 'tstart') t.start = n(0, 20);
  else if (f === 'tsd') t.sd = n(0, 5);
  else if (f === 'tsp') t.sp = n(0, MAXP);
  else if (f === 'tdir') t.dir = el.value === '-1' ? -1 : 1;
  else if (f === 'tmax') t.maxDay = n(0, MAXP);
  else if (f === 'tday') { const d = +el.dataset.d; if (d >= 0 && d < 5) { t.days[d] = el.checked; if (!t.days.some(Boolean)) t.days[d] = true; } }
  else return;
  if (f !== 'hold') state.sample = false;
  if (REPLACE.has(f)) dropBase(t.id);
  changed(KEEPS.has(f) ? 'keep' : 'set', f !== 'tweek' && f !== 'tpair' && f !== 'tblock' && f !== 'tkind');
});
document.addEventListener('click', async e => {
  const inMenu = cm.contains(e.target), td = !inMenu && e.target.closest('td[data-k]');
  if (!inMenu) { const same = td && td.dataset.k === menuK && !cm.hidden; closeMenu(false); if (same) return; }
  if (td) { flash = null; return cellClick(td.dataset.k, !!td.closest('.mx'), td); }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act; flash = null; hover = null;
  if (inMenu) menuAct(a);
  else if (a === 'done') { if (mode === 'cmp') cmpSide = 'now'; endTask(); }
  else if (a === 'stamp') stampStart('');
  else if (a === 'stPick') stampName(b.dataset.v);
  else if (a === 'alts') { drawer = drawer.kind === 'alts' ? { kind: '', k: '' } : { kind: 'alts', k: '' }; render(); if (drawer.kind) $('#altName')?.focus(); }
  else if (a === 'altSave') altSave();
  else if (a === 'altLoad') altLoad(b.dataset.a);
  else if (a === 'altCmp') { if (mode === 'cmp' && cmpId === b.dataset.a) { mode = 'edit'; cmpSide = 'now'; } else { mode = 'cmp'; cmpId = b.dataset.a; cmpSide = 'now'; resetPick(); focusT = null; } if (location.hash !== '#all') location.hash = '#all'; render(); }
  else if (a === 'cmpSide') { cmpSide = b.dataset.v === 'alt' ? 'alt' : 'now'; render(); }
  else if (a === 'altDel') { const x = alts().find(y => y.id === b.dataset.a); if (x && await ask(`"${x.name}"을(를) 지울까요?`, '저장해 둔 이 안이 사라집니다. 지금 시간표는 그대로입니다.', '지우기', '취소')) { state.alts = alts().filter(y => y !== x); if (cmpId === x.id && mode === 'cmp') { mode = 'edit'; cmpSide = 'now'; } changed('keep'); } }
  else if (a === 'adv') { const id = b.dataset.t; advOpen.has(id) ? advOpen.delete(id) : advOpen.add(id); render(); }
  else if (a === 'rOff') { const id = b.dataset.r; roomOffOpen.has(id) ? roomOffOpen.delete(id) : roomOffOpen.add(id); render(); }
  else if (a === 'tOff') { const id = b.dataset.t; tOffOpen.has(id) ? tOffOpen.delete(id) : tOffOpen.add(id); render(); }
  else if (a === 'offCell') toggleOff(b.dataset.k, b.dataset.id, [b.dataset.o]);
  else if (a === 'offDay') { const d = b.dataset.d; toggleOff(b.dataset.k, b.dataset.id, tlOf().slots.map(sl => `${d}-${sl.id}`)); }
  else if (a === 'offSlot') { const s = b.dataset.s; toggleOff(b.dataset.k, b.dataset.id, DAYS.map((_, d) => `${d}-${s}`)); }
  else if (a === 'offClear') clearOff(b.dataset.k, b.dataset.id);
  else if (a === 'presetStagger') { applyStaggerPreset(state, +b.dataset.v); state.sample = false; delete state.base; changed('set'); }
  else if (a === 'goSet') { setTab = b.dataset.v || 'rows'; drawer = { kind: '', k: '' }; location.hash = '#setup'; render(); }
  else if (a === 'guide') guideOpen(0);
  else if (a === 'wizard') wizStart(true);
  else if (a === 'toMove' || a === 'toFind') { const t = teacher(focusT); if (t) { mode = a === 'toMove' ? 'move' : 'find'; resetPick(); mvDir = t.dir; findCls = ''; drawer = { kind: '', k: '' }; render(); } }
  else if (a === 'focus') { focusT = b.dataset.t && focusT !== b.dataset.t ? b.dataset.t : null; mv = null; if (teacher(focusT)) mvDir = teacher(focusT).dir; render(); }
  else if (a === 'unsel') { sel = null; render(); }
  else if (a === 'mvOk') commitMove();
  else if (a === 'mvFlip') nudge(0, 0, true);
  else if (a === 'mvCancel') cancelMove();
  else if (a === 'mvAuto') { const t = teacher(focusT); if (t) { t.start = t.sd = t.sp = 0; dropBase(t.id); changed('keep'); flash = { cls: 'ok', txt: `${t.name} 수업을 자동 배치로 돌렸습니다. 다른 수업은 그대로 두고 빈 곳에 다시 놓았습니다.` }; renderStatus(); } }
  else if (a === 'check') { drawer = drawer.kind === 'check' ? { kind: '', k: '' } : { kind: 'check', k: '' }; render(); }
  else if (a === 'closeDrawer') closeDrawer();
  else if (a === 'saveCell') saveCell(false);
  else if (a === 'autoCell') saveCell(true);
  else if (a === 'undo') undoIt();
  else if (a === 'redo') redoIt();
  else if (a === 'fresh') { const old = plan; changed('fresh'); const n = moved(old, plan); flash = { cls: 'ok', txt: `처음부터 다시 배치했습니다(달라진 수업 ${n}시간). 직접 고정한 칸은 그대로입니다. 되돌리기(Ctrl+Z)로 돌아갈 수 있습니다.` }; renderStatus(); }
  else if (a === 'grade') { classGrade = +b.dataset.g; render(); }
  else if (a === 'stab') { setTab = b.dataset.v; wantFocus = true; render(); }
  else if (a === 'dmode') { deltaMode = b.dataset.v === '1'; render(); }
  else if (a === 'addSubj') { const id = uid('s'); state.subjects.push({ id, name: '새 과목', short: '새', block: false }); state.hours[id] = [0,0,0,0,0,0]; state.delta[id] = [0,0,0,0,0,0]; state.sample = false; changed('keep'); $('#sn_' + id)?.select(); }
  else if (a === 'delSubj') {
    const s = subj(b.dataset.s); if (!s) return;
    if (!await ask(`${s.name} 과목을 지울까요?`, '이 과목을 맡은 선생님과 고정한 칸도 함께 지워집니다.', '지우기', '취소')) return;
    state.subjects = state.subjects.filter(x => x !== s); delete state.hours[s.id]; delete state.delta[s.id];
    state.teachers = state.teachers.filter(t => t.subj !== s.id);
    for (const k in state.fixed) { const v = state.fixed[k]; if (v.s === s.id) delete state.fixed[k]; else if (v.t && !teacher(v.t)) v.t = null; }
    state.sample = false; changed('set');
  }
  else if (a === 'addT') { const r = newRow({}); state.teachers.push(r); quickMsg = ''; state.sample = false; changed('set'); $('#tn_' + r.id)?.select(); }
  else if (a === 'quick') quickAdd();
  else if (a === 'delT') {
    state.teachers = state.teachers.filter(t => t.id !== b.dataset.t);
    for (const k in state.fixed) if (state.fixed[k].t === b.dataset.t) delete state.fixed[k];
    quickMsg = ''; state.sample = false; changed('set');
  }
  else if (a === 'addRoom') { const id = uid('r'); state.rooms.push({ id, name: '새 특별실', off: [] }); state.sample = false; changed('keep'); $('#rn_' + id)?.select(); }
  else if (a === 'delRoom') {
    const r = room(b.dataset.r); if (!r) return;
    const n = state.teachers.filter(t => t.room === r.id).length;
    if (n && !await ask(`${r.name}을(를) 지울까요?`, `이곳을 쓰는 선생님 ${n}명은 특별실 없이 남습니다.`, '지우기', '취소')) return;
    state.rooms = state.rooms.filter(x => x !== r);
    for (const t of state.teachers) if (t.room === r.id) t.room = '';
    for (const v of Object.values(state.fixed)) if (v.r === r.id) delete v.r;
    state.sample = false; changed('set');
  }
  else if (a === 'unfix') { if (await ask('고정한 칸을 모두 풀까요?', '직접 고친 내용이 사라지고 그 칸들은 자동 배치로 돌아갑니다.', '모두 풀기', '취소')) { state.fixed = {}; changed('keep'); } }
  else if (a === 'unprot') { if (await ask('비워 둘 시간을 모두 풀까요?', '비워 둔 칸에도 전담·강사 수업이 들어갈 수 있게 됩니다.', '모두 풀기', '취소')) { state.protect = {}; changed('keep'); } }
  else if (a === 'reset') { if (await ask('예시 값으로 초기화할까요?', '입력한 학급 수, 시수, 전담·강사, 고정한 칸이 모두 지워집니다.', '초기화', '취소')) { state = sample(); focusT = null; resetPick(); quickMsg = ''; deltaMode = false; classGrade = 3; changed('keep'); } }
  else if (a === 'export') { const u = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' })); const l = document.createElement('a'); l.href = u; l.download = FILE; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
  else if (a === 'import') $('#file').click();
  else if (a === 'print') window.print();
  else if (a === 'copy') {
    try { await navigator.clipboard.writeText(matrixRows().map(r => r.join('\t')).join('\n')); b.textContent = '복사됨'; } catch { b.textContent = '복사 실패'; }
    setTimeout(() => { b.textContent = '표 복사'; }, 1500);
  }
  else if (a === 'xlsx') exportXlsx();
  else if (a === 'hwpx') exportHwpx(b.dataset.v, b);
  else if (a === 'folder') pickFolder();
  else if (a === 'refolder') reconnect();
});
document.addEventListener('keydown', e => {
  if (dlg.open || gd.open || wz.open) return;
  const el = e.target, tag = el.tagName, typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA', mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey && !typing && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    e.preventDefault();
    return e.code === 'KeyY' || e.shiftKey ? redoIt() : undoIt();
  }
  if (!cm.hidden) {
    if (e.key === 'Escape') { e.preventDefault(); return closeMenu(true); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab') {
      e.preventDefault();
      const bs = [...cm.querySelectorAll('button')], i = bs.indexOf(document.activeElement), dn = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey);
      return bs[((i + (dn ? 1 : -1)) % bs.length + bs.length) % bs.length]?.focus();
    }
    if (e.key === 'Enter' && cm.contains(el)) return;
  }
  if (e.key === 'Escape') {
    if (drawer.kind) closeDrawer();
    else if (mode === 'move' && mv) cancelMove();
    else if (MODES[mode]) endTask();
    return;
  }
  if (e.key === 'Enter') {
    if (e.isComposing) return;
    if (el.id === 'quick') { e.preventDefault(); quickAdd(); }
    else if (el.id === 'altName') { e.preventDefault(); altSave(); }
    else if (el.id === 'stIn') { e.preventDefault(); stampName(el.value); }
    else if (drawer.kind === 'cell' && drw.contains(el) && tag !== 'BUTTON') { e.preventDefault(); saveCell(false); }
    else if (typing || tag === 'BUTTON' || tag === 'A') return;
    else if (mode === 'move' && mv && mv.pin && route() === 'all') { e.preventDefault(); commitMove(); }
    else if (el.dataset?.k) { e.preventDefault(); flash = null; cellClick(el.dataset.k, !!el.closest('.mx'), el); }
    return;
  }
  if (mode === 'cmp' && e.code === 'Space' && !typing && tag !== 'BUTTON' && route() === 'all') { e.preventDefault(); cmpSide = cmpSide === 'alt' ? 'now' : 'alt'; return render(); }
  if (mode !== 'move' || !focusT || route() !== 'all' || typing || mod || e.altKey) return;
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (step) { e.preventDefault(); nudge(step[0], step[1], false); }
  else if (e.code === 'KeyR' || (e.code === 'Space' && tag !== 'BUTTON')) { e.preventDefault(); nudge(0, 0, true); }
});
// 마우스를 올린 칸: 옮기기는 그 칸에서 시작하는 모습을 미리 보여 주고, 맞바꾸기·빈 곳 찾기는 되는지와 이유를 알려 준다
document.addEventListener('mouseover', e => {
  const wi = e.target.closest && e.target.closest('.msgs li[data-wi]');
  if (wi) { if (+wi.dataset.wi !== noteOn) { noteOn = +wi.dataset.wi; showNote(noteOn); } return; }
  if (noteOn >= 0 && !(e.target.closest && e.target.closest('.msgs'))) { noteOn = -1; hideNote(); }
  if (mode === 'edit' && lastRoute === 'all' && e.target.closest) {
    const td = e.target.closest('.mx td[data-k]');
    if (td && plan.bad.has(td.dataset.k)) { hover = { cls: 'bad', txt: badWhy(td.dataset.k) }; return renderStatus(); }
    if (hover && hover.cls === 'bad') { hover = null; renderStatus(); }
  }
  if (mode === 'cmp' && lastRoute === 'all' && e.target.closest) { const td = e.target.closest('.mx td[data-k]'); const h = td ? cmpHover(td.dataset.k) : null; if (h || hover) { hover = h; renderStatus(); } return; }
  if (mode === 'edit' || lastRoute !== 'all' || !e.target.closest) return;
  const td = e.target.closest('.mx td[data-k]'), k = td && td.dataset.k;
  if (!td) {
    if (e.target.closest('.mx')) return;
    if (hover || (mode === 'move' && mv && !mv.pin)) { if (mode === 'move' && mv && !mv.pin) { mv = null; paint(); } hover = null; renderStatus(); }
    return;
  }
  if (flash && flash.k === k) return;
  if (mode === 'move') {
    const t = teacher(focusT); if (!t || (mv && mv.pin)) return;
    const cur = curAt(t, k);
    if (typeof cur === 'string') { if (mv) { mv = null; paint(); } hover = { cls: 'no', txt: cur }; flash = null; return renderStatus(); }
    if (!(mv && sameCur(mv.cur, cur))) showMove(cur, false);
    return;
  }
  if ((mode === 'swap' && !sel) || (mode === 'stamp' && !stName)) return;
  const m = mode === 'find' ? fmap[k] : mode === 'stamp' ? stmap[k] : smap[k];
  if (mode === 'swap' && k === sel) hover = null;
  else hover = { cls: m ? m.lv : 'no', txt: `${cellName(k)}: ${LVWORD[m ? m.lv : 'no']}${m && m.why ? ' (' + m.why + ')' : m ? '' : ' (고른 학급이 아님)'}` };
  flash = null; renderStatus();
});
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let ok = false; try { ok = loadState(JSON.parse(await f.text())); } catch {}
  if (ok) changed('keep'); else ask('불러올 수 없는 파일입니다', '이 도구에서 내보낸 ' + FILE + ' 파일을 골라 주세요.', '확인');
});
window.addEventListener('hashchange', () => { wantFocus = true; render(); });
let noteOn = -1;
document.addEventListener('focusin', e => { const wi = e.target.closest && e.target.closest('.msgs li[data-wi]'); if (wi) { noteOn = +wi.dataset.wi; showNote(noteOn); } else if (noteOn >= 0 && !(e.target.closest && e.target.closest('.msgs'))) { noteOn = -1; hideNote(); } });
window.addEventListener('resize', () => { closeMenu(false); fitMatrix(); });
document.addEventListener('scroll', e => { if (!cm.contains(e.target)) closeMenu(false); }, true);

/* ---------- 휴대폰 안내 (CSS가 좁은 화면에서만 보여 줌) ---------- */
(() => {
  const n = document.getElementById('mnote'), MK = 'nt-mnote-closed';
  try { if (localStorage.getItem(MK)) n.hidden = true; } catch {}
  document.getElementById('mnoteX').addEventListener('click', () => { n.hidden = true; try { localStorage.setItem(MK, '1'); } catch {} });
})();

/* ---------- 시작 ---------- */
(async function init() {
  try { const raw = localStorage.getItem(LS); if (raw) loadState(JSON.parse(raw)); } catch {}
  generate(); render(); renderSave();
  let seen = true; try { seen = !!localStorage.getItem(GK); } catch {}
  if (!seen) guideOpen(0);
  if (!FS_OK) return;
  try {
    const h = await idb('readonly', s => s.get('dir'));
    if (h) { if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') await useFolder(h); else pendingHandle = h; }
  } catch {}
  renderSave();
})();
