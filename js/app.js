/* 화면, 입력, 저장. 배치 계산은 js/engine.js(TT)에 있다. */
'use strict';
const { DAYS, P, G, NCOL, key, uid, kc } = TT;
const LS = 'elem-timetable-v1', FILE = '시간표-데이터.json';
const EMBEDDED = (() => { try { return window.self !== window.top; } catch { return true; } })();
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 상태 ---------- */
const sample = TT.sample;
let state = sample(), plan = { grid: {}, warn: [], bad: new Set(), rows: {}, spare: [], unplaced: [] };
let focusT = null, classGrade = 3, deltaMode = false, quickMsg = '', quickOk = false;

function loadState(data) {
  const s = TT.normalize(data);
  if (!s) return false;
  state = s; focusT = null;
  return true;
}
const subj = id => state.subjects.find(s => s.id === id);
const teacher = id => state.teachers.find(t => t.id === id);
const room = id => TT.roomOf(state, id);
const eff = (sid, g) => TT.eff(state, sid, g);
const slots = g => TT.slots(state, g);
const KIND = { jd: '전담', co: '협력강사', fac: '담임 수업(특별실 사용)' };
const tHours = t => TT.rowHours(state, t);
const tcol = t => `--tc:var(--t${((t.color % NCOL) + NCOL) % NCOL})`;
function generate() { plan = TT.generate(state); }

/* ---------- 그리기 ---------- */
function cellInfo(g, c, d, p) {
  const k = key(g, c, d, p);
  if (p >= state.periods[g - 1][d]) return { k, cls: 'off', txt: '', title: '', style: '', mark: '' };
  const v = plan.grid[k], s = v && subj(v.s), t = v && teacher(v.t), r = v && room(v.r), pr = state.protect[k];
  let cls = !v || !v.s ? 'free' : t ? kc(t) : 'hr';
  if (v?.m) cls += ' fx';
  if (v?.memo) cls += ' memo';
  if (plan.bad.has(k)) cls += ' bad';
  const who = t ? (kc(t) === 'co' ? `${t.name}(협력) + 담임 임장` : kc(t) === 'fac' ? `담임 · ${r ? r.name : t.name} 사용` : `${t.name}(전담)`) : s ? '담임' : '여유';
  const title = `${g}-${c} ${DAYS[d]} ${p + 1}교시 · ${s ? s.name : '비어 있음'} · ${who}${r && !(t && kc(t) === 'fac') ? ' · ' + r.name : ''}${v?.memo ? ' · ' + v.memo : ''}`
    + (pr ? ` · 보호 시간(${pr.lv === 'hard' ? '절대 넣지 않기' : '가능하면 피하기'}${pr.memo ? ', ' + pr.memo : ''})` : '') + (plan.bad.has(k) ? ' · 같은 시간에 겹침' : '');
  return { k, cls, txt: s ? s.short : '', title, style: t ? tcol(t) : '', mark: pr ? `<i class="pm ${pr.lv === 'hard' ? 'hard' : 'soft'}"></i>` : '', v, s, t, r };
}
function chips() {
  return state.teachers.map(t => `<button class="chip ${kc(t)}" style="${tcol(t)}" data-act="focus" data-t="${t.id}" aria-pressed="${focusT === t.id}">
    <i></i>${esc(t.name)} <small>${t.grades.join('·')}학년 ${esc(subj(t.subj)?.name || '?')} · 주 ${tHours(t)}</small></button>`).join('');
}
function viewAll() {
  let head1 = '<th class="cl" rowspan="2">학급</th>', head2 = '';
  DAYS.forEach(d => { head1 += `<th class="d0" colspan="${P}">${d}</th>`; for (let p = 0; p < P; p++) head2 += `<th class="${p ? '' : 'd0'}">${p + 1}</th>`; });
  let rows = '';
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) {
    rows += `<tr class="${c === 1 ? 'gs' : ''}"><th class="cl">${g}-${c}</th>`;
    for (let d = 0; d < 5; d++) for (let p = 0; p < P; p++) {
      const x = cellInfo(g, c, d, p);
      const dim = focusT && x.v?.t !== focusT ? ' dim' : '';
      rows += x.cls === 'off' ? `<td class="off${p ? '' : ' d0'}"></td>`
        : `<td class="${x.cls}${p ? '' : ' d0'}${dim}" style="${x.style}" data-k="${x.k}" tabindex="0" title="${esc(x.title)}">${esc(x.txt)}${x.mark}</td>`;
    }
    rows += '</tr>';
  }
  const spare = [];
  for (let g = 1; g <= G; g++) { const sp = plan.spare[g - 1]; if (sp) spare.push(`<span class="stat ${sp.plan < 0 ? 'w' : ''}">${g}학년 여유 ${sp.lo === sp.hi ? sp.lo : sp.lo + '~' + sp.hi}칸</span>`); }
  const nprot = Object.keys(state.protect).length;
  return `${state.sample ? `<section class="panel banner noprint"><b>예시 데이터로 채워 둔 화면입니다.</b> <a href="#setup">설정</a>에서 학급 수, 시수, 교사를 우리 학교 값으로 바꾸면 바로 다시 배치됩니다.</section>` : ''}
  <section class="panel">
    <div class="row noprint">${chips()}${focusT ? '<button class="btn" data-act="focus" data-t="">전체 보기</button>' : ''}</div>
    <p class="note noprint">교사를 누르면 그 교사의 동선만 남습니다. 칸을 누르면 직접 고치거나 보호 시간으로 정할 수 있습니다. 고친 칸은 고정되어 자동 배치가 건드리지 않습니다.</p>
    <div class="row" style="margin-top:8px">${spare.join('')}
      ${plan.bad.size ? `<span class="stat w">같은 시간 겹침 ${plan.bad.size}칸</span>` : ''}${nprot ? `<span class="stat">보호 시간 ${nprot}칸</span>` : ''}
      <span class="row noprint" style="margin-left:auto"><button class="btn" data-act="copy">표 복사(엑셀용)</button> ${EMBEDDED ? '' : '<button class="btn" data-act="xlsx">엑셀 파일</button> <button class="btn" data-act="print">인쇄</button>'}</span></div>
    ${plan.warn.length ? `<ul class="warn">${plan.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
  </section>
  <section class="panel"><div class="wrap"><table class="mx"><thead><tr>${head1}</tr><tr>${head2}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend"><span><b class="jd" style="--tc:var(--t4)"></b>전담(색 = 교사)</span><span><b class="co" style="--tc:var(--t6)"></b>협력강사 + 담임 임장</span>
      <span><b class="fac" style="--tc:var(--t9)"></b>담임 수업(특별실 사용)</span><span><b class="hr"></b>담임</span><span><b class="free"></b>여유(외부 강의 가능)</span><span><b class="hr fx"></b>직접 고정한 칸</span>
      <span><b class="hr"><i class="pm hard"></i></b>보호 시간</span><span><b class="off"></b>수업 없음</span></div>
  </section>`;
}
function mini(cellFn) {
  let h = `<table class="mini"><thead><tr><th></th>${DAYS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
  for (let p = 0; p < P; p++) { h += `<tr><th>${p + 1}</th>`; for (let d = 0; d < 5; d++) h += cellFn(d, p); h += '</tr>'; }
  return h + '</tbody></table>';
}
const seqPct = r => r && r.seqAll ? Math.round(r.seqOk / r.seqAll * 100) + '%' : '';
// 이름이 같은 줄은 한 사람으로 묶는다(학년마다 시수가 다른 전담은 줄을 나눠 적는다)
function people() {
  const m = new Map();
  for (const t of state.teachers) if (kc(t) !== 'fac') { const n = t.name.trim(); if (!m.has(n)) m.set(n, []); m.get(n).push(t); }
  return [...m].map(([name, rows]) => ({ name, rows }));
}
function viewTeachers() {
  const ppl = people();
  if (!ppl.length) return `<section class="panel">등록된 전담 교사나 강사가 없습니다. <a href="#setup">설정</a>에서 추가하세요.</section>`;
  const by = {};
  for (const [k, v] of Object.entries(plan.grid)) if (v.t) { const [g, c, d, p] = k.split('-'); (by[v.t] ||= {})[d + '-' + p] = { g, c, k }; }
  return `<div class="cards">${ppl.map(({ name, rows }) => {
    const m = {}; let n = 0, want = 0, ok = 0, all = 0;
    for (const t of rows) { for (const [dp, x] of Object.entries(by[t.id] || {})) { m[dp] = { ...x, t }; n++; } want += tHours(t); const r = plan.rows[t.id]; if (r) { ok += r.seqOk; all += r.seqAll; } }
    const t0 = rows[0], sj = [...new Set(rows.map(t => subj(t.subj)?.name || '?'))].join('·');
    return `<section class="panel card"><h3><span class="sw ${kc(t0)}" style="${tcol(t0)}"></span>${esc(name)}
      <small class="${n !== want ? 'w' : ''}">${kc(t0) === 'co' ? '협력강사' : '전담'} · ${esc(sj)} · 주 ${n}${n !== want ? '/' + want : ''}시간${all ? ' · 순서 ' + Math.round(ok / all * 100) + '%' : ''}</small></h3>
      ${mini((d, p) => { const x = m[d + '-' + p]; return x ? `<td class="${kc(x.t)}${plan.bad.has(x.k) ? ' bad' : ''}" style="${tcol(x.t)}" data-k="${x.k}" tabindex="0">${x.g}-${x.c}</td>` : '<td></td>'; })}</section>`;
  }).join('')}</div>
  <p class="note">순서는 반 차례대로(예: 1반 다음 2반) 이어진 비율입니다. 이름이 같은 줄은 한 사람의 시간표로 합쳐 보여 줍니다.</p>`;
}
function viewRooms() {
  const cards = [];
  const card = (title, sub, m) => `<section class="panel card"><h3>${esc(title)}<small>${esc(sub)}</small></h3>${mini((d, p) => {
    const x = m[d + '-' + p]; if (!x) return '<td></td>';
    const st = x.t ? tcol(x.t) : '';
    return `<td class="${x.t ? kc(x.t) : 'hr'}${plan.bad.has(x.k) ? ' bad' : ''}" style="${st}" data-k="${x.k}" tabindex="0">${x.g}-${x.c}<small>${esc(x.t && kc(x.t) !== 'fac' ? x.t.name : '담임')}</small></td>`; })}</section>`;
  for (const r of state.rooms) {
    const m = {}, who = new Set(); let n = 0;
    for (const [k, v] of Object.entries(plan.grid)) if (v.r === r.id) { const [g, c, d, p] = k.split('-'), t = teacher(v.t); m[d + '-' + p] = { g, c, k, t }; n++; who.add(t && kc(t) !== 'fac' ? t.name : '담임'); }
    cards.push(card(r.name, `주 ${n}시간 사용${who.size ? ' · ' + [...who].join(', ') : ''}`, m));
  }
  for (const t of state.teachers) if (kc(t) === 'fac' && !room(t.room)) {
    const m = {}; let n = 0;
    for (const [k, v] of Object.entries(plan.grid)) if (v.t === t.id) { const [g, c, d, p] = k.split('-'); m[d + '-' + p] = { g, c, k, t }; n++; }
    cards.push(card(t.name, `주 ${n}시간 사용 · 담임`, m));
  }
  if (!cards.length) return `<section class="panel">등록된 특별실이 없습니다. <a href="#setup">설정</a>의 '특별실'에서 과학실, 체육관 같은 곳을 추가하고 수업 줄에서 쓸 곳을 고르세요.</section>`;
  return `<div class="cards">${cards.join('')}</div>
  <p class="note">한 특별실은 한 시간에 한 학급만 씁니다. 여러 선생님이 같은 특별실을 쓰면 서로 겹치지 않게 배치합니다.</p>`;
}
function viewClasses() {
  const g = classGrade;
  let tabs = ''; for (let i = 1; i <= G; i++) if (state.classes[i - 1]) tabs += `<button class="btn ${i === g ? 'pri' : ''}" data-act="grade" data-g="${i}">${i}학년</button>`;
  let cards = '';
  for (let c = 1; c <= state.classes[g - 1]; c++) cards += `<section class="panel card"><h3>${g}학년 ${c}반</h3>${mini((d, p) => {
    const x = cellInfo(g, c, d, p);
    return x.cls === 'off' ? '<td class="off"></td>'
      : `<td class="${x.cls}" style="${x.style}" data-k="${x.k}" tabindex="0" title="${esc(x.title)}">${esc(x.txt)}${x.t ? `<small>${esc(kc(x.t) === 'fac' && x.r ? x.r.name : x.t.name)}</small>` : x.v?.memo ? `<small>${esc(x.v.memo)}</small>` : ''}${x.mark}</td>`;
  })}</section>`;
  return `<div class="row noprint">${tabs}</div><div class="cards">${cards}</div>`;
}
function viewSetup() {
  const gh = Array.from({ length: G }, (_, i) => `<th>${i + 1}학년</th>`).join('');
  const cls = state.classes.map((n, i) => `<td><input class="n" type="number" min="0" max="20" id="cls${i}" data-f="classes" data-g="${i}" value="${n}"></td>`).join('');
  const per = DAYS.map((d, di) => `<tr><td>${d}</td>${state.periods.map((r, gi) => `<td><input class="n" type="number" min="0" max="${P}" id="per${gi}_${di}" data-f="periods" data-g="${gi}" data-d="${di}" value="${r[di]}"></td>`).join('')}</tr>`).join('');
  const lun = state.lunch.map((n, i) => `<td><input class="n" type="number" min="1" max="${P}" id="lun${i}" data-f="lunch" data-g="${i}" value="${n}"></td>`).join('');
  const hrs = state.subjects.map(s => `<tr>
    <td><input class="nm" type="text" id="sn_${s.id}" data-f="sname" data-s="${s.id}" value="${esc(s.name)}" aria-label="과목 이름">
        <input class="sh" type="text" maxlength="2" id="ss_${s.id}" data-f="sshort" data-s="${s.id}" value="${esc(s.short)}" aria-label="줄임말"></td>
    ${Array.from({ length: G }, (_, gi) => {
      const b = state.hours[s.id][gi], dl = state.delta[s.id][gi];
      return `<td>${deltaMode
        ? `<input class="dl" type="number" min="-9" max="9" id="dl_${s.id}_${gi}" data-f="delta" data-s="${s.id}" data-g="${gi}" value="${dl}" aria-label="증감">`
        : `<input class="n" type="number" min="0" max="12" id="h_${s.id}_${gi}" data-f="hours" data-s="${s.id}" data-g="${gi}" value="${b}" title="연 ${b * 34}시간(34주 기준)">`}
        <span class="eff" data-o="eff_${s.id}_${gi}">${dl ? (deltaMode ? b : '') + (dl > 0 ? '+' : '') + dl : ''}</span></td>`; }).join('')}
    <td><input type="checkbox" id="sb_${s.id}" data-f="sblock" data-s="${s.id}" ${s.block ? 'checked' : ''} aria-label="2시간 연속"></td>
    <td><button class="btn x" data-act="delSubj" data-s="${s.id}" aria-label="${esc(s.name)} 삭제">×</button></td></tr>`).join('');
  const sum = Array.from({ length: G }, (_, gi) => state.subjects.reduce((a, s) => a + eff(s.id, gi + 1), 0));
  const rms = state.rooms.map(r => `<span><input class="nm" type="text" id="rn_${r.id}" data-f="rname" data-r="${r.id}" value="${esc(r.name)}" aria-label="특별실 이름"><button class="btn x" data-act="delRoom" data-r="${r.id}" aria-label="${esc(r.name)} 삭제">×</button></span>`).join('');
  const tch = state.teachers.map(t => { const r = plan.rows[t.id], want = tHours(t), short = r && r.placed < want; return `<tr>
    <td><span class="sw ${kc(t)}" data-o="sw_${t.id}" style="${tcol(t)};vertical-align:middle"></span>
      <input class="nm" type="text" id="tn_${t.id}" data-f="tname" data-t="${t.id}" value="${esc(t.name)}" aria-label="이름"></td>
    <td><select id="tk_${t.id}" data-f="tkind" data-t="${t.id}"><option value="jd" ${kc(t) === 'jd' ? 'selected' : ''}>전담</option><option value="co" ${kc(t) === 'co' ? 'selected' : ''}>협력강사(담임 임장)</option><option value="fac" ${kc(t) === 'fac' ? 'selected' : ''}>담임 수업(특별실 사용)</option></select></td>
    <td><select id="tsj_${t.id}" data-f="tsubj" data-t="${t.id}">${subj(t.subj) ? '' : '<option value="" selected>과목 선택</option>'}${state.subjects.map(s => `<option value="${s.id}" ${s.id === t.subj ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></td>
    <td><input class="gr" type="text" inputmode="numeric" id="tg_${t.id}" data-f="tgrades" data-t="${t.id}" value="${t.grades.join('')}" placeholder="34" aria-label="담당 학년"></td>
    <td><input class="n" type="number" min="0" max="6" id="th_${t.id}" data-f="th" data-t="${t.id}" value="${t.h}" aria-label="학급당 주 시수"></td>
    <td><input class="cs" type="text" id="tc_${t.id}" data-f="tcls" data-t="${t.id}" value="${esc(t.cls)}" placeholder="전체" aria-label="담당 반"></td>
    <td><select id="tr_${t.id}" data-f="troom" data-t="${t.id}"><option value="">없음</option>${state.rooms.map(x => `<option value="${x.id}" ${x.id === t.room ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td>
    <td><input class="n" type="number" min="0" max="20" id="ts_${t.id}" data-f="tstart" data-t="${t.id}" value="${t.start || ''}" placeholder="자동" aria-label="시작 반"></td>
    <td><select id="td_${t.id}" data-f="tdir" data-t="${t.id}"><option value="1" ${t.dir === 1 ? 'selected' : ''}>1반 → 끝 반</option><option value="-1" ${t.dir === -1 ? 'selected' : ''}>끝 반 → 1반</option></select></td>
    <td><input class="n" type="number" min="0" max="${P}" id="tm_${t.id}" data-f="tmax" data-t="${t.id}" value="${t.maxDay || ''}" placeholder="자동" aria-label="하루 최대 수업 수"></td>
    <td class="days">${DAYS.map((d, di) => `<label><input type="checkbox" id="ty_${t.id}_${di}" data-f="tday" data-t="${t.id}" data-d="${di}" ${t.days[di] ? 'checked' : ''}>${d}</label>`).join('')}</td>
    <td data-o="tsum_${t.id}" class="${short ? 'neg' : ''}">${short ? r.placed + '/' : ''}${want}</td>
    <td data-o="tseq_${t.id}">${seqPct(r)}</td>
    <td><button class="btn x" data-act="delT" data-t="${t.id}" aria-label="${esc(t.name)} 삭제">×</button></td></tr>`; }).join('');
  const nfix = Object.keys(state.fixed).length, nprot = Object.keys(state.protect).length;
  return `<div class="set">
  <section class="panel"><h2>1. 학급 수와 요일별 교시 수</h2><div class="wrap"><table class="grid">
    <thead><tr><th></th>${gh}</tr></thead><tbody><tr><td>학급 수</td>${cls}</tr>${per}<tr><td>점심(몇 교시 뒤)</td>${lun}</tr></tbody>
    <tfoot><tr><td>주당 칸</td>${Array.from({ length: G }, (_, i) => `<td data-o="slots${i}">${slots(i + 1)}</td>`).join('')}</tr></tfoot></table></div>
    <p class="note">요일 칸에는 그 학년이 그날 몇 교시까지 하는지 적습니다. 2시간 연속 수업은 점심을 사이에 두지 않게 놓습니다.</p></section>
  <section class="panel"><h2>2. 주당 시수</h2>
    <div class="row" style="margin-bottom:6px"><button class="btn ${deltaMode ? '' : 'pri'}" data-act="dmode" data-v="0">기준 시수</button><button class="btn ${deltaMode ? 'pri' : ''}" data-act="dmode" data-v="1">증감</button>
      <span class="note" style="margin:0">${deltaMode ? '기준에서 늘리거나 줄일 시간을 +1, -1처럼 적습니다. 기준 값은 그대로 남습니다.' : '학급당 주당 시간입니다. 파란 숫자는 적용 중인 증감입니다.'}</span></div>
    <div class="wrap"><table class="grid"><thead><tr><th>과목 · 줄임말</th>${gh}<th>2시간 연속</th><th></th></tr></thead><tbody>${hrs}</tbody>
    <tfoot><tr><td>편성 합계</td>${sum.map((n, i) => `<td data-o="sum${i}">${n}</td>`).join('')}<td></td><td></td></tr>
      <tr><td>여유 칸</td>${sum.map((n, i) => `<td data-o="spare${i}" class="${slots(i + 1) - n < 0 ? 'neg' : ''}">${slots(i + 1) - n}</td>`).join('')}<td></td><td></td></tr></tfoot></table></div>
    <div class="row" style="margin-top:8px"><button class="btn" data-act="addSubj">과목 추가</button></div></section>
  <section class="panel"><h2>3. 특별실</h2>
    <div class="rooms">${rms}<button class="btn" data-act="addRoom">특별실 추가</button></div>
    <p class="note">과학실, 체육관, 영어실처럼 한 시간에 한 학급만 쓸 수 있는 곳을 적습니다. 아래 수업 줄에서 쓸 곳을 고르면 특별실별 시간표가 만들어집니다. 한 곳을 여러 선생님이 함께 써도 됩니다.</p></section>
  <section class="panel"><h2>4. 전담 교사, 협력강사, 특별실 사용</h2>
    <div class="row" style="margin-bottom:6px"><input type="text" id="quick" placeholder="빠른 추가: 영어 34 2  (과목 · 학년 · 학급당 주 시수)" aria-label="빠른 추가"><button class="btn pri" data-act="quick">추가</button>
      <span class="msg${quickOk ? ' ok' : ''}" data-o="quickMsg">${esc(quickMsg)}</span></div>
    <div class="wrap"><table class="grid">
    <thead><tr><th>이름</th><th>구분</th><th>과목</th><th>학년</th><th>학급당<br>주 시수</th><th>담당 반</th><th>특별실</th><th>시작 반</th><th>순서</th><th>하루<br>최대</th><th>수업 요일</th><th>주 합계</th><th>순서대로</th><th></th></tr></thead><tbody>${tch}</tbody></table></div>
    <div class="row" style="margin-top:8px"><button class="btn" data-act="addT">줄 추가</button></div>
    <p class="note">빠른 추가 칸에 "영어 34 2"처럼 적고 엔터를 누르면 3·4학년 영어를 학급마다 주 2시간 맡는 줄이 생깁니다. 이름을 앞에 붙여 "김영어 영어 34 2"로 적어도 됩니다.
      담당 반은 비워 두면 그 학년 전체이고, "1-3"이나 "1,2,5"처럼 적으면 그 반만 맡습니다. 이름이 같은 줄은 한 사람으로 보고 시간이 겹치지 않게 합니다.
      시작 반을 비워 두면 가장 잘 이어지는 반부터 시작합니다. 반 차례는 되도록 지키되, 자리가 없으면 다른 반을 먼저 넣고 돌아옵니다.</p></section>
  <section class="panel"><h2>5. 저장과 불러오기</h2>
    <div class="row">${EMBEDDED ? '' : '<button class="btn" data-act="export">파일로 내보내기</button>'}<button class="btn" data-act="import">파일 불러오기</button>
      <button class="btn" data-act="unfix" data-o="unfix" ${nfix ? '' : 'disabled'}>고정한 칸 모두 풀기(${nfix})</button><button class="btn" data-act="unprot" data-o="unprot" ${nprot ? '' : 'disabled'}>보호 시간 모두 풀기(${nprot})</button>
      <button class="btn x" data-act="reset" style="padding:4px 10px">예시 값으로 초기화</button></div>
    <p class="note">${EMBEDDED ? '지금은 미리보기 화면이라 이 브라우저에만 임시 저장됩니다.'
      : '바꾼 내용은 이 브라우저에 바로 저장됩니다. 위쪽의 저장 폴더를 지정하면 그 폴더의 ' + FILE + ' 파일에도 자동 저장되고, 날짜별 백업 파일이 하루 하나씩 남습니다.'}</p></section></div>`;
}
const VIEWS = { all: viewAll, teachers: viewTeachers, classes: viewClasses, rooms: viewRooms, setup: viewSetup };
function route() { const h = location.hash.slice(1); return VIEWS[h] ? h : 'all'; }
function render() {
  const r = route();
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + r ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!state.classes[classGrade - 1]) classGrade = state.classes.findIndex(n => n > 0) + 1 || 1;
  $('#view').innerHTML = VIEWS[r]();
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
}
function changed(settings, keepInputs) {
  if (settings) state.sample = false;
  state.savedAt = Date.now();
  generate(); keepInputs ? refresh() : render(); persist();
}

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
  let h = lsOk ? `<span>${t ? '브라우저 저장 ' + t : ''}</span>` : '<span style="color:var(--warn)">브라우저에 저장하지 못했습니다. 파일로 내보내 두세요.</span>';
  if (FS_OK) {
    if (dirHandle) h += `<span style="color:var(--ok)">폴더 「${esc(dirHandle.name)}」 ${esc(folderMsg)}</span><button class="btn" data-act="folder">폴더 바꾸기</button>`;
    else if (pendingHandle) h += `<button class="btn pri" data-act="refolder">폴더 「${esc(pendingHandle.name)}」 다시 연결</button>`;
    else h += `<button class="btn pri" data-act="folder">저장 폴더 지정</button>`;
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
  if (load && loadState(data)) { generate(); render(); saveLocal(); }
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

/* ---------- 대화상자 ---------- */
const dlg = $('#dlg');
// 답: 예 true, 아니오 false, 그냥 닫음(Esc) null
function ask(title, body, yes, no) {
  return new Promise(res => {
    dlg.innerHTML = `<h2>${esc(title)}</h2><p style="margin:0">${esc(body)}</p><div class="row">${no ? `<button class="btn" value="no">${esc(no)}</button>` : ''}<button class="btn pri" value="yes" autofocus>${esc(yes)}</button></div>`;
    dlg.onclick = e => { const b = e.target.closest('button'); if (b) { dlg.close(); res(b.value === 'yes'); } };
    dlg.oncancel = () => res(null);
    dlg.onkeydown = null;
    dlg.showModal();
  });
}
function editCell(k) {
  const [g, c, d, p] = k.split('-').map(Number);
  if (!(c <= state.classes[g - 1] && p < state.periods[g - 1][d])) return;
  const v = plan.grid[k] || {}, fx = state.fixed[k], pr = state.protect[k];
  const rsel = fx && fx.r !== undefined ? fx.r || '-' : '';
  const opt = (val, txt, cur) => `<option value="${val}" ${val === cur ? 'selected' : ''}>${esc(txt)}</option>`;
  dlg.innerHTML = `<h2>${g}학년 ${c}반 · ${DAYS[d]}요일 ${p + 1}교시</h2>
    <label>과목<select id="eS"><option value="">비워 두기(여유)</option>${state.subjects.map(s => opt(s.id, s.name, v.s)).join('')}</select></label>
    <label>수업하는 사람<select id="eT"><option value="">담임</option>${state.teachers.map(t => opt(t.id, `${t.name} (${KIND[kc(t)]})`, v.t)).join('')}</select></label>
    <label>특별실<select id="eR">${opt('', '정해 둔 대로', rsel)}${opt('-', '쓰지 않음', rsel)}${state.rooms.map(r => opt(r.id, r.name, rsel)).join('')}</select></label>
    <label>메모 (외부 강의 이름 등)<input type="text" id="eM" maxlength="30" value="${esc(v.memo || '')}"></label>
    <label>보호 시간 (통합학급 수업처럼 전담·강사 수업을 넣지 않을 시간)<select id="eP">${opt('', '보호하지 않음', pr?.lv || '')}${opt('soft', '가능하면 넣지 않기', pr?.lv || '')}${opt('hard', '절대 넣지 않기', pr?.lv || '')}</select></label>
    <label>보호하는 이유<input type="text" id="ePM" maxlength="30" value="${esc(pr?.memo || '')}" placeholder="예: 통합학급 국어"></label>
    <p class="note">과목이나 사람을 바꿔 저장하면 이 칸은 고정되고 나머지가 여기에 맞춰 다시 배치됩니다. 보호 시간만 정하면 고정하지 않고 전담·강사 수업만 다른 자리로 옮깁니다.</p>
    <div class="row">${fx ? '<button class="btn" value="auto">고정 풀기</button>' : ''}<button class="btn" value="x">취소</button><button class="btn pri" value="ok">저장</button></div>`;
  $('#eT').onchange = e => { const t = teacher(e.target.value); if (t && subj(t.subj)) $('#eS').value = t.subj; };
  const done = val => {
    if (val === 'ok') {
      const s = subj($('#eS').value) ? $('#eS').value : null, t = s && teacher($('#eT').value) ? $('#eT').value : null;
      const rv = $('#eR').value, memo = $('#eM').value.trim().slice(0, 30), lv = $('#eP').value;
      if (lv === 'soft' || lv === 'hard') state.protect[k] = { lv, memo: $('#ePM').value.trim().slice(0, 30) }; else delete state.protect[k];
      const same = (v.s || null) === s && (v.t || null) === t && !rv && memo === (v.memo || '');
      if (fx || !same) { const e = { s, t, memo }; if (s && rv) e.r = rv === '-' ? '' : room(rv) ? rv : ''; state.fixed[k] = e; }
    }
    if (val === 'auto') delete state.fixed[k];
    dlg.close(); if (val !== 'x') changed(false);
  };
  dlg.onclick = e => { const b = e.target.closest('button'); if (b) done(b.value); };
  dlg.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); done('ok'); } };
  dlg.oncancel = null;
  dlg.showModal();
}

/* ---------- 표 내보내기 ---------- */
function matrixRows() {
  const rows = [['학급', ...DAYS.flatMap(d => Array.from({ length: P }, (_, p) => d + (p + 1)))]];
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++) {
    const r = [`${g}-${c}`];
    for (let d = 0; d < 5; d++) for (let p = 0; p < P; p++) { const x = cellInfo(g, c, d, p); r.push(x.txt + (x.t ? `(${x.t.name})` : '')); }
    rows.push(r);
  }
  return rows;
}
function exportXlsx() {
  if (!window.XLSX) return ask('엑셀 파일을 만들 수 없습니다', '인터넷에 연결된 상태에서 다시 열어 주세요. 그동안은 표 복사를 쓰면 엑셀에 붙여 넣을 수 있습니다.', '확인');
  const wb = XLSX.utils.book_new(), block = (title, fn) => [[title], ['', ...DAYS], ...Array.from({ length: P }, (_, p) => [p + 1 + '교시', ...DAYS.map((_, d) => fn(d, p))]), []];
  const sheet = (name, rows, empty) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows.length ? rows : [[empty]]), name);
  sheet('전체', matrixRows());
  const cells = Object.entries(plan.grid).map(([k, v]) => { const [g, c, d, p] = k.split('-'); return { g, c, dp: d + '-' + p, v }; });
  const tr = [];
  for (const { name, rows } of people()) {
    const ids = new Set(rows.map(t => t.id)), m = {};
    for (const x of cells) if (ids.has(x.v.t)) m[x.dp] = x.g + '-' + x.c;
    tr.push(...block(`${name} (${kc(rows[0]) === 'co' ? '협력강사' : '전담'}, ${[...new Set(rows.map(t => subj(t.subj)?.name || ''))].join('·')})`, (d, p) => m[d + '-' + p] || ''));
  }
  sheet('교사별', tr, '교사 없음');
  const cr = [];
  for (let g = 1; g <= G; g++) for (let c = 1; c <= state.classes[g - 1]; c++)
    cr.push(...block(`${g}학년 ${c}반`, (d, p) => { const x = cellInfo(g, c, d, p); return x.s ? x.s.name + (x.t ? ` (${kc(x.t) === 'fac' && x.r ? x.r.name : x.t.name})` : '') : x.v?.memo || ''; }));
  sheet('학급별', cr, '학급 없음');
  const rr = [];
  for (const r of state.rooms) {
    const m = {};
    for (const x of cells) if (x.v.r === r.id) { const t = teacher(x.v.t); m[x.dp] = `${x.g}-${x.c} ${subj(x.v.s)?.name || ''}${t && kc(t) !== 'fac' ? ' (' + t.name + ')' : ''}`; }
    rr.push(...block(r.name, (d, p) => m[d + '-' + p] || ''));
  }
  sheet('특별실별', rr, '특별실 없음');
  XLSX.writeFile(wb, '시간표.xlsx');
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
const newRow = o => ({ id: uid('t'), name: '새 교사', kind: 'jd', subj: state.subjects[0]?.id ?? null, grades: [], h: 1, color: nextColor(), room: '', cls: '', start: 0, dir: 1, maxDay: 0, days: [true, true, true, true, true], ...o });
// "영어 34 2", "김영어 영어 3-4 2시간", "체육 34 1 체육관"처럼 한 줄로 적은 것을 수업 줄로 바꾼다. 못 읽으면 안내 글을 돌려준다.
function parseQuick(txt) {
  txt = String(txt).trim().replace(/\s+/g, ' ');
  if (!txt) return '과목, 학년, 시수를 적어 주세요. 예: 영어 34 2';
  let sj = null, at = -1, len = 0;
  for (const s of [...state.subjects].sort((a, b) => b.name.length - a.name.length)) {
    for (const nm of [s.name, s.name.replace(/\s/g, '')]) { const i = txt.indexOf(nm); if (i >= 0 && !sj) { sj = s; at = i; len = nm.length; } }
  }
  if (!sj) { const tok = txt.split(' '), i = tok.findIndex(w => state.subjects.some(s => s.short === w)); if (i >= 0) { sj = state.subjects.find(s => s.short === tok[i]); at = tok.slice(0, i).join(' ').length + (i ? 1 : 0); len = tok[i].length; } }
  if (!sj) return `"${txt}"에서 과목을 찾지 못했습니다. 2번 표에 있는 과목 이름을 넣어 주세요. 예: 영어 34 2`;
  const name = txt.slice(0, at).trim().slice(0, 20), o = { subj: sj.id };
  let grades = null, h = null;
  for (const w of txt.slice(at + len).trim().split(' ').filter(Boolean)) {
    const rm = state.rooms.find(r => r.name === w);
    if (rm) o.room = rm.id;
    else if (/협력|강사/.test(w)) o.kind = 'co';
    else if (/^(특별실|담임)/.test(w)) o.kind = 'fac';
    else if (!grades && /^[1-6][1-6,·~-]*(학년)?$/.test(w)) grades = parseGrades(w);
    else if (h === null && /^\d+(시간|시수)?$/.test(w)) h = TT.int(parseInt(w, 10), 0, 6, 1);
    else return `"${w}"를 읽지 못했습니다. 과목 뒤에 학년과 학급당 주 시수를 적어 주세요. 예: 영어 34 2`;
  }
  if (!grades || !grades.length) return '몇 학년을 맡는지 적어 주세요. 예: 영어 34 2';
  o.grades = grades; o.h = h ?? Math.min(6, eff(sj.id, grades[0]) || 1);
  o.name = name || sj.name + (state.teachers.filter(t => t.subj === sj.id).length + 1);
  return newRow(o);
}
function quickAdd() {
  const el = $('#quick'), r = parseQuick(el.value);
  if (typeof r === 'string') { quickMsg = r; quickOk = false; refresh(); el.focus?.(); return; }
  state.teachers.push(r); quickOk = true; quickMsg = `${r.name} 줄을 추가했습니다(${r.grades.join('·')}학년, 학급당 주 ${r.h}시간).`;
  changed(true); $('#quick')?.focus?.();
}
document.addEventListener('change', e => {
  const el = e.target, f = el.dataset.f; if (!f) return;
  const g = +el.dataset.g, s = subj(el.dataset.s), t = teacher(el.dataset.t), r = room(el.dataset.r);
  const n = (lo, hi, def = 0) => TT.int(el.value, lo, hi, def);
  if ((f[0] === 's' && !s) || (f[0] === 't' && !t) || (f[0] === 'r' && !r)) return;
  if (f === 'classes') state.classes[g] = n(0, 20);
  else if (f === 'periods') state.periods[g][+el.dataset.d] = n(0, P);
  else if (f === 'lunch') state.lunch[g] = n(1, P, 4);
  else if (f === 'hours') state.hours[s.id][g] = n(0, 12);
  else if (f === 'delta') state.delta[s.id][g] = n(-9, 9);
  else if (f === 'sname') s.name = el.value.trim().slice(0, 20) || s.name;
  else if (f === 'sshort') s.short = [...el.value.trim()].slice(0, 2).join('') || [...s.name][0];
  else if (f === 'sblock') s.block = el.checked;
  else if (f === 'rname') r.name = el.value.trim().slice(0, 20) || r.name;
  else if (f === 'tname') t.name = el.value.trim().slice(0, 20) || t.name;
  else if (f === 'tkind') t.kind = ['jd', 'co', 'fac'].includes(el.value) ? el.value : 'jd';
  else if (f === 'tsubj') { if (subj(el.value)) t.subj = el.value; }
  else if (f === 'th') t.h = n(0, 6);
  else if (f === 'tgrades') t.grades = parseGrades(el.value);
  else if (f === 'tgrade') { if (g >= 1 && g <= G) t.grades = el.checked ? [...new Set([...t.grades, g])].sort((a, b) => a - b) : t.grades.filter(x => x !== g); }
  else if (f === 'tcls') t.cls = el.value.replace(/[^\d,~\- ]/g, '').trim().slice(0, 30);
  else if (f === 'troom') t.room = room(el.value) ? el.value : '';
  else if (f === 'tstart') t.start = n(0, 20);
  else if (f === 'tdir') t.dir = el.value === '-1' ? -1 : 1;
  else if (f === 'tmax') t.maxDay = n(0, P);
  else if (f === 'tday') { const d = +el.dataset.d; if (d >= 0 && d < 5) { t.days[d] = el.checked; if (!t.days.some(Boolean)) t.days[d] = true; } }
  else return;
  changed(true, true);
});
document.addEventListener('click', async e => {
  const td = e.target.closest('[data-k]'); if (td) return editCell(td.dataset.k);
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'focus') { focusT = b.dataset.t && focusT !== b.dataset.t ? b.dataset.t : null; render(); }
  else if (a === 'grade') { classGrade = +b.dataset.g; render(); }
  else if (a === 'dmode') { deltaMode = b.dataset.v === '1'; render(); }
  else if (a === 'addSubj') { const id = uid('s'); state.subjects.push({ id, name: '새 과목', short: '새', block: false }); state.hours[id] = [0,0,0,0,0,0]; state.delta[id] = [0,0,0,0,0,0]; changed(true); }
  else if (a === 'delSubj') {
    const s = subj(b.dataset.s); if (!s) return;
    if (!await ask(`${s.name} 과목을 지울까요?`, '이 과목을 맡은 교사와 고정한 칸도 함께 지워집니다.', '지우기', '취소')) return;
    state.subjects = state.subjects.filter(x => x !== s); delete state.hours[s.id]; delete state.delta[s.id];
    state.teachers = state.teachers.filter(t => t.subj !== s.id);
    for (const k in state.fixed) { const v = state.fixed[k]; if (v.s === s.id) delete state.fixed[k]; else if (v.t && !teacher(v.t)) v.t = null; }
    if (focusT && !teacher(focusT)) focusT = null;
    changed(true);
  }
  else if (a === 'addT') { state.teachers.push(newRow({})); quickMsg = ''; changed(true); }
  else if (a === 'quick') quickAdd();
  else if (a === 'delT') {
    state.teachers = state.teachers.filter(t => t.id !== b.dataset.t);
    for (const k in state.fixed) if (state.fixed[k].t === b.dataset.t) delete state.fixed[k];
    if (focusT === b.dataset.t) focusT = null; quickMsg = ''; changed(true);
  }
  else if (a === 'addRoom') { state.rooms.push({ id: uid('r'), name: '새 특별실' }); changed(true); }
  else if (a === 'delRoom') {
    const r = room(b.dataset.r); if (!r) return;
    const n = state.teachers.filter(t => t.room === r.id).length;
    if (n && !await ask(`${r.name}을(를) 지울까요?`, `이곳을 쓰는 수업 줄 ${n}개는 특별실 없이 남습니다.`, '지우기', '취소')) return;
    state.rooms = state.rooms.filter(x => x !== r);
    for (const t of state.teachers) if (t.room === r.id) t.room = '';
    for (const v of Object.values(state.fixed)) if (v.r === r.id) delete v.r;
    changed(true);
  }
  else if (a === 'unfix') { if (await ask('고정한 칸을 모두 풀까요?', '직접 고친 내용이 사라지고 전부 자동 배치로 돌아갑니다.', '모두 풀기', '취소')) { state.fixed = {}; changed(false); } }
  else if (a === 'unprot') { if (await ask('보호 시간을 모두 풀까요?', '보호해 둔 칸에도 전담·강사 수업이 들어갈 수 있게 됩니다.', '모두 풀기', '취소')) { state.protect = {}; changed(false); } }
  else if (a === 'reset') { if (await ask('예시 값으로 초기화할까요?', '입력한 학급 수, 시수, 교사, 고정한 칸이 모두 지워집니다.', '초기화', '취소')) { state = sample(); focusT = null; quickMsg = ''; deltaMode = false; classGrade = 3; changed(false); } }
  else if (a === 'export') { const u = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' })); const l = document.createElement('a'); l.href = u; l.download = FILE; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
  else if (a === 'import') $('#file').click();
  else if (a === 'print') window.print();
  else if (a === 'copy') {
    try { await navigator.clipboard.writeText(matrixRows().map(r => r.join('\t')).join('\n')); b.textContent = '복사됨'; } catch { b.textContent = '복사 실패'; }
    setTimeout(() => { b.textContent = '표 복사(엑셀용)'; }, 1500);
  }
  else if (a === 'xlsx') exportXlsx();
  else if (a === 'folder') pickFolder();
  else if (a === 'refolder') reconnect();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  if (e.target.dataset?.k) editCell(e.target.dataset.k);
  else if (e.target.id === 'quick') { e.preventDefault(); quickAdd(); }
});
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let ok = false; try { ok = loadState(JSON.parse(await f.text())); } catch {}
  if (ok) changed(false); else ask('불러올 수 없는 파일입니다', '이 도구에서 내보낸 ' + FILE + ' 파일을 골라 주세요.', '확인');
});
window.addEventListener('hashchange', render);

/* ---------- 시작 ---------- */
(async function init() {
  try { const raw = localStorage.getItem(LS); if (raw) loadState(JSON.parse(raw)); } catch {}
  generate(); render(); renderSave();
  if (!FS_OK) return;
  try {
    const h = await idb('readonly', s => s.get('dir'));
    if (h) { if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') await useFolder(h); else pendingHandle = h; }
  } catch {}
  renderSave();
})();
