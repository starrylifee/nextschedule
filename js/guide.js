/* 사용법 안내: 실제 화면처럼 생긴 작은 창 안에서 마우스가 움직이며 조작하는 모습을 보여 준다(움직이는 안내서).
   장마다 각본(run)이 있고, 끝나면 처음부터 다시 돈다. 움직임 줄이기 설정이면 마지막 모습만 보여 준다. app.js보다 먼저 불러온다. */
(function () {
'use strict';
const gd = document.getElementById('guide'), KEY = 'elem-timetable-guide';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STOP = Symbol('stop');
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 작은 화면 조각 ---------- */
const HR = '국수사과도체음미국수수국과사체음국미도수창국';
const hr = (r, c) => HR[(r * 3 + c * 7) % HR.length];
// 행 = 반, 열 = 요일·교시. cols는 [{d:'월', p:'1'}...] 순서
function cols(days = ['월', '화'], per = 5) { const out = []; for (const d of days) for (let p = 1; p <= per; p++) out.push({ d, p: String(p) }); return out; }
function grid({ rows = ['3-1', '3-2', '3-3', '3-4', '3-5', '3-6'], cs = cols(), cell = () => null } = {}) {
  const days = []; for (const c of cs) { const last = days[days.length - 1]; if (last && last.d === c.d) last.n++; else days.push({ d: c.d, n: 1 }); }
  let h = '<b></b>' + days.map(x => `<em class="dd" style="grid-column:span ${x.n}">${x.d}</em>`).join('');
  if (cs.some(c => c.p)) h += '<b></b>' + cs.map((c, j) => `<em data-h="${j}">${c.p}</em>`).join('');
  rows.forEach((name, r) => {
    h += `<b>${name}</b>`;
    cs.forEach((_, c) => {
      const v = cell(r, c);
      h += v === 'off' ? `<i class="off" data-c="${r}-${c}"></i>` : `<i data-c="${r}-${c}" class="${v?.cls || ''}">${esc(v?.txt ?? hr(r, c))}</i>`;
    });
  });
  return `<div class="d-grid" style="--cols:${cs.length}">${h}</div>`;
}
const TABS = ['전체', '교사별', '학급별', '특별실별', '설정'];
const win = (tab, body) => `<div class="d-win"><div class="d-top"><b>전담 시간표 설계</b><span class="d-tabs">${TABS.map(t => `<span data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</span>`).join('')}</span><span class="d-save" hidden>✓ 자동 저장됨</span></div><div class="d-body">${body}</div></div>`;
const status = txt => `<div class="d-status"><span class="tx">${esc(txt)}</span></div>`;
const input = (id, ph, w) => `<span class="d-in" id="${id}"${w ? ` style="width:${w}"` : ''}><span class="tx" data-ph="${esc(ph)}"></span></span>`;
// 계단: 반 r의 수업 칸 = ((r - rot) mod n) + off
const stair = (n, off = 0, rot = 0) => Array.from({ length: n }, (_, r) => (((r - rot) % n) + n) % n + off);
const CUR = '<svg viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.5 4 7.5-3 1.5-4-7.5L4 19z" fill="#fff" stroke="#1C1F23" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const MENU = ['고치기', '다른 칸과 바꾸기', '영어1 시간 옮기기', '비워 둘 시간으로 정하기'];

/* ---------- 각본 실행기 ---------- */
class Run {
  constructor(art) { this.art = art; this.live = true; this.paused = false; this.fast = REDUCED; this.cur = art.querySelector('.d-cur'); this.cap = art.querySelector('.d-say'); }
  q(sel) { return this.art.querySelector(sel); }
  async wait(ms) {
    if (!this.live) throw STOP;
    if (this.fast) return;
    let left = ms;
    while (left > 0) { await sleep(40); if (!this.live) throw STOP; if (!this.paused) left -= 40; }
  }
  at(el) { const a = this.art.getBoundingClientRect(), r = el.getBoundingClientRect(); return [r.left - a.left + Math.min(r.width * .55, 40), r.top - a.top + r.height * .62]; }
  async move(sel, ms = 650) {
    const el = typeof sel === 'string' ? this.q(sel) : sel; if (!el) return;
    const [x, y] = this.at(el);
    this.cur.style.transition = this.fast ? 'none' : `transform ${ms}ms cubic-bezier(.45,0,.2,1), opacity .2s`;
    this.cur.style.transform = `translate(${x}px, ${y}px)`; this.cur.style.opacity = this.fast ? 0 : 1;
    await this.wait(ms + 60);
  }
  async click(sel) {
    if (sel) await this.move(sel);
    if (this.fast) return;
    const rip = document.createElement('span'); rip.className = 'd-rip';
    const m = /translate(([-d.]+)px, ([-d.]+)px)/.exec(this.cur.style.transform) || [0, 0, 0];
    rip.style.left = (m[1] - 10) + "px"; rip.style.top = (m[2] - 10) + "px"; this.art.appendChild(rip);
    this.cur.classList.add('down'); await this.wait(160); this.cur.classList.remove('down');
    setTimeout(() => rip.remove(), 600); await this.wait(140);
  }
  focus(sel) { this.art.querySelectorAll('.d-in.focus').forEach(x => x.classList.remove('focus')); this.q(sel)?.classList.add('focus'); }
  async type(sel, text, per = 95) {
    this.focus(sel); const tx = this.q(sel + ' .tx');
    for (const ch of text) { tx.textContent += ch; await this.wait(ch === ' ' ? per * 1.6 : per); }
  }
  async key(label, hold = 220) {
    const box = this.q('.d-keys'), k = document.createElement('kbd'); k.textContent = label;
    box.replaceChildren(k);
    if (this.fast) return;
    await this.wait(120); k.classList.add('down'); await this.wait(hold); k.classList.remove('down'); await this.wait(260);
    k.classList.add('gone'); setTimeout(() => k.remove(), 400);
  }
  say(text) { this.cap.textContent = text; this.cap.hidden = !text; if (!this.fast) { this.cap.classList.remove('in'); void this.cap.offsetWidth; this.cap.classList.add('in'); } }
  cell(r, c) { return this.q(`.d-grid i[data-c="${r}-${c}"]`); }
  set(r, c, cls, txt) {
    const el = this.cell(r, c); if (!el) return;
    el.className = cls || ''; el.textContent = txt ?? hr(r, c);
    if (cls && !this.fast) { el.classList.add('pop'); }
  }
  status(txt, kind = '') { const s = this.q('.d-status'); if (!s) return; s.className = 'd-status ' + kind; s.querySelector('.tx').textContent = txt; }
  menu(nearSel, items = MENU) {
    this.q('.d-menu')?.remove();
    const el = this.q(nearSel), a = this.art.getBoundingClientRect(), r = el.getBoundingClientRect();
    const m = document.createElement('div'); m.className = 'd-menu' + (this.fast ? '' : ' pop');
    m.innerHTML = items.map((t, i) => `<p data-m="${i}">${esc(t)}</p>`).join('');
    m.style.left = (r.right - a.left + 6) + 'px'; m.style.top = (r.top - a.top - 4) + 'px';
    this.art.appendChild(m); return m;
  }
  unmenu() { this.q('.d-menu')?.remove(); }
  hi(sel) { this.art.querySelectorAll('.hi').forEach(x => x.classList.remove('hi')); if (sel) this.q(sel)?.classList.add('hi'); }
}

/* ---------- 장면 ---------- */
const EN = 't4', SC = 't2';
const GUIDE = [
  { t: '전담 시간표를 자동으로 짜 줍니다',
    p: '전담·협력강사 수업을 반 차례대로 계단처럼 놓고, 나머지 칸은 담임 수업으로 채웁니다. 우리 학교 값만 넣으면 됩니다.',
    html: () => win('전체', `<div class="d-col">${status('전담 수업을 배치하고 있습니다')}${grid()}</div>`),
    async run(R) {
      R.say('영어 전담 수업이 반 차례대로 계단처럼 들어가요');
      for (const [r, c] of stair(6).entries()) { R.set(r, c, EN, '영'); await R.wait(230); }
      await R.wait(500);
      R.say('과학 전담도 겹치지 않게 이어서 들어가요');
      for (const [r, c] of stair(6, 4).entries()) { R.set(r, c, SC, '과'); await R.wait(230); }
      await R.wait(500);
      R.status('전담 수업 24시간을 모두 넣었습니다. 나머지 칸은 담임 수업입니다.', 'ok');
      R.say('나머지 칸은 담임 수업으로 채워져요');
      await R.wait(2200);
    } },
  { t: '① 우리 학교 정보 넣기',
    p: '처음에는 위쪽의 "초기 설정"을 누르세요. 학년별 학급 수와 요일별 교시를 차례로 적으면 됩니다. 과목별 주당 시수는 설정 탭에서 확인합니다.',
    html: () => `<div class="d-wiz"><ol class="d-steps"><li class="on">1. 학급 수</li><li>2. 교시</li><li>3. 전담 선생님</li><li>4. 확인</li></ol>
      <div class="d-wb" data-s="1"><h5>학년별 학급 수를 적어 주세요</h5><div class="d-cls">${[1, 2, 3, 4, 5, 6].map(g => `<label>${g}학년${input('g' + g, '', '100%')}</label>`).join('')}</div></div>
      <div class="d-wb" data-s="2" hidden><h5>요일별 교시 (기본값)</h5><table class="d-per"><tr><th></th>${'월화수목금'.split('').map(d => `<th>${d}</th>`).join('')}</tr>
        ${[['1·2학년', '45455'], ['3·4학년', '56465'], ['5·6학년', '66566']].map(([n, v], i) => `<tr data-r="${i}"><th>${n}</th>${[...v].map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>
      <div class="d-wf"><span class="d-btn">이전</span><span class="d-btn pri" id="wnext">다음 →</span></div></div>`,
    async run(R) {
      R.say('학년별 학급 수를 차례로 적어요');
      await R.click('#g1'); await R.type('#g1', '4');
      for (const [g, n] of [[2, '4'], [3, '6'], [4, '6'], [5, '5'], [6, '5']]) { await R.key('Tab', 120); await R.type('#g' + g, n); }
      await R.wait(300);
      await R.click('#wnext');
      R.q('.d-steps li.on').classList.replace('on', 'done'); R.q('.d-steps li:nth-child(2)').classList.add('on');
      R.q('[data-s="1"]').hidden = true; R.q('[data-s="2"]').hidden = false;
      R.say('교시는 기본값이 들어 있어요. 학교와 다른 칸만 고치면 돼요');
      for (let i = 0; i < 3; i++) { R.hi(`.d-per tr[data-r="${i}"]`); await R.wait(650); }
      R.hi(); await R.click('#wnext');
      R.q('.d-steps li.on').classList.replace('on', 'done'); R.q('.d-steps li:nth-child(3)').classList.add('on');
      R.say('다음은 전담 선생님 차례예요');
      await R.wait(2000);
    } },
  { t: '② 전담 선생님 추가',
    p: '"영어 34 2"처럼 과목, 학년, 학급당 주 시간을 한 줄로 적고 Enter를 누르면 선생님이 추가되고 바로 배치됩니다.',
    html: () => win('설정', `<div class="d-col" style="width:18rem"><div class="d-bar">${input('q', '빠른 추가: 영어 34 2', '13rem')}<span class="d-btn pri">추가</span></div><div class="d-list"></div></div>${grid({ rows: ['3-1', '3-2', '3-3', '4-1', '4-2', '4-3'] })}`),
    async run(R) {
      R.say('과목, 학년, 학급당 주 시간을 한 줄로 적어요');
      await R.click('#q'); await R.type('#q', '영어 34 2', 120);
      R.say('Enter를 누르면');
      await R.key('Enter ⏎');
      R.q('#q .tx').textContent = '';
      R.q('.d-list').insertAdjacentHTML('beforeend', `<div class="d-row${R.fast ? '' : ' pop'}"><i class="sw ${EN}"></i><b>영어1</b><span>영어 · 3·4학년 · 주 2시간</span></div>`);
      R.say('선생님이 추가되고 바로 배치돼요');
      await R.wait(300);
      for (const [r, c] of stair(6).entries()) { R.set(r, c, EN, '영'); R.set(r, c + 6, EN, '영'); await R.wait(170); }
      await R.wait(2200);
    } },
  { t: '③ 칸을 누르면 할 일 메뉴',
    p: '전체 화면에서 칸을 누르면 그 옆에 메뉴가 뜹니다. 고치기, 다른 칸과 바꾸기, 시간 옮기기, 비워 둘 시간 정하기를 고르면 됩니다.',
    html: () => win('전체', `<div class="d-col">${status('칸을 누르면 할 일 메뉴가 뜹니다')}${grid({ cell: (r, c) => c === stair(6)[r] ? { cls: EN, txt: '영' } : c === stair(6, 4)[r] ? { cls: SC, txt: '과' } : null })}</div>`),
    async run(R) {
      R.say('바꾸고 싶은 칸을 눌러요');
      await R.click(R.cell(2, 2));
      R.cell(2, 2).classList.add('sel');
      R.menu('.d-grid i[data-c="2-2"]');
      R.say('이 칸에서 할 수 있는 일이 바로 옆에 떠요');
      await R.wait(500);
      for (let i = 0; i < MENU.length; i++) { await R.move(`.d-menu [data-m="${i}"]`, 380); R.hi(`.d-menu [data-m="${i}"]`); await R.wait(550); }
      await R.wait(1800);
    } },
  { t: '④ 계단을 통째로 옮기기',
    p: '메뉴에서 "시간 옮기기"를 고르고 칸에 마우스를 올리면 그 자리에서 시작하는 모습이 미리 보입니다. 방향키로 한 칸씩 밀고 Enter로 정합니다.',
    html: () => win('전체', `<div class="d-col">${status('칸을 누르면 할 일 메뉴가 뜹니다')}${grid({ cell: (r, c) => c === stair(6)[r] ? { cls: EN, txt: '영' } : null })}</div>`),
    async run(R) {
      let off = 0, rot = 0;
      const draw = pv => {
        R.art.querySelectorAll('.d-grid i.' + EN).forEach(el => { const [r, c] = el.dataset.c.split('-').map(Number); R.set(r, c, '', null); });
        stair(6, off, rot).forEach((c, r) => R.set(r, c, EN + (pv ? ' pv' : ''), '영'));
      };
      R.say('영어 칸을 눌러 "시간 옮기기"를 골라요');
      await R.click(R.cell(0, 0)); R.menu('.d-grid i[data-c="0-0"]');
      await R.wait(350); await R.click('.d-menu [data-m="2"]'); R.unmenu();
      draw(true);
      R.status('←→ 시작 시간  ·  ↑↓ 시작 반  ·  R 순서 뒤집기  ·  Enter 정하기', 'move');
      R.say('→ 키로 계단을 한 칸씩 밀어요');
      for (let k = 0; k < 2; k++) { await R.key('→'); off++; draw(true); await R.wait(350); }
      R.say('↓ 키로 시작 반을 바꿔요');
      await R.key('↓'); rot++; draw(true); await R.wait(500);
      R.say('Enter로 정하면 끝이에요');
      await R.key('Enter ⏎'); draw(false);
      R.status('영어1 수업을 옮겼습니다. 걸리는 담임 수업은 자리를 바꿨습니다.', 'ok');
      await R.wait(2400);
    } },
  { t: '⑤ 비워 둘 시간과 되돌리기',
    p: '통합학급처럼 전담 수업을 넣지 않을 칸은 "비워 둘 시간"으로 정하면 수업이 비켜 갑니다. 잘못 바꿨으면 Ctrl+Z로 되돌립니다. 바꾼 내용은 자동으로 저장됩니다.',
    html: () => win('전체', `<div class="d-col">${status('칸을 누르면 할 일 메뉴가 뜹니다')}${grid({ cell: (r, c) => c === stair(6)[r] ? { cls: EN, txt: '영' } : c === stair(6, 5)[r] ? { cls: SC, txt: '과' } : null })}</div>`),
    async run(R) {
      R.say('통합학급 시간처럼 전담을 넣지 않을 칸을 눌러요');
      await R.click(R.cell(2, 2)); R.menu('.d-grid i[data-c="2-2"]');
      await R.wait(350); await R.click('.d-menu [data-m="3"]'); R.unmenu();
      R.set(2, 2, 'hz', '통합'); R.set(2, 6, EN, '영');
      R.status('3-3 월3교시를 비워 둘 시간으로 정했습니다. 영어1 수업이 화요일 2교시로 옮겨 갔습니다.', 'ok');
      R.say('전담 수업이 알아서 비켜 가요');
      R.q('.d-save').hidden = false;
      await R.wait(1800);
      R.say('잘못 바꿨으면 Ctrl+Z로 되돌려요');
      await R.key('Ctrl + Z', 300);
      R.set(2, 2, EN, '영'); R.set(2, 6, '', null);
      R.status('되돌렸습니다.', '');
      R.say('바꾼 내용은 자동으로 저장돼요');
      await R.wait(2200);
    } },
  { t: '⑥ 2부제 급식 · 격주(0.5시간) · 함께 들어가기',
    p: '학급·교시에서 2부제 급식을 켜면 4교시가 저·고학년으로 나뉘고 교사 점심시간이 자동 보장됩니다. "음악 5 0.5", "원어민 영어 56 1 함께"처럼 격주·원어민 동시 수업과 특별실 방과후 불가 시간도 넣을 수 있습니다.',
    html: () => win('설정', `<div class="d-col" style="width:19rem"><label class="d-sw"><span>2부제 급식</span><i id="sw"></i></label><div class="d-bar">${input('q', '빠른 추가: 영어 34 2', '14.5rem')}<span class="d-btn pri">추가</span></div><div class="d-list"></div></div><div class="d-gwrap"></div>`),
    async run(R) {
      const ROWS = ['1-1', '1-2', '1-3', '5-1', '5-2', '5-3'];
      const draw = (split, co) => {
        const cs = split ? [1, 2, 3, '4고', '4저', 5, 6].map(p => ({ d: '월', p: String(p) })) : cols(['월'], 6);
        const lunchCol = split ? 3 : -1;
        R.q('.d-gwrap').innerHTML = grid({ rows: ROWS, cs, cell: (r, c) => {
          const low = r < 3;
          if (split && c === 3 && low) return 'off';
          if (split && c === 4 && !low) return 'off';
          if (low && c >= (split ? 5 : 4)) return 'off';
          const eng = !low && c === r - 2;
          return eng ? { cls: EN + (co ? ' co' : ''), txt: co ? '영+원' : '영' } : null;
        } });
        if (lunchCol >= 0 && !R.fast) R.art.querySelectorAll('.d-grid em[data-h="3"], .d-grid em[data-h="4"]').forEach(x => x.classList.add('pop', 'em-hi'));
      };
      draw(false, false);
      R.say('2부제 급식을 켜면');
      await R.click('#sw'); R.q('#sw').classList.add('on');
      draw(true, false);
      R.say('4교시가 고학년(4고)·저학년(4저)으로 나뉘어요');
      await R.wait(1800);
      R.say('원어민은 "함께"를 붙이면 영어 수업에 같이 들어가요');
      await R.click('#q'); await R.type('#q', '원어민 영어 56 1 함께', 90);
      await R.key('Enter ⏎'); R.q('#q .tx').textContent = '';
      R.q('.d-list').insertAdjacentHTML('beforeend', `<div class="d-row${R.fast ? '' : ' pop'}"><i class="sw t5"></i><b>원어민</b><span>영어 · 5·6학년 · 함께</span></div>`);
      draw(true, true);
      await R.wait(2400);
    } },
  { t: '⑦ 나눠 보고 내보내기',
    p: '교사별·학급별·특별실별 탭에서 각자의 시간표를 보고, 한글(.hwpx)·엑셀 파일이나 인쇄로 내보냅니다. 이 안내는 위쪽 "사용법"에서 다시 볼 수 있습니다.',
    html: () => win('전체', `<div class="d-col" style="flex:1"><div class="d-bar"><span class="sp"></span><span class="d-btn" id="hw">한글 파일(.hwpx)</span><span class="d-btn">엑셀</span><span class="d-btn">인쇄</span></div><div class="d-view">${grid({ cell: (r, c) => c === stair(6)[r] ? { cls: EN, txt: '영' } : c === stair(6, 5)[r] ? { cls: SC, txt: '과' } : null })}</div></div>`),
    async run(R) {
      const tab = t => { R.art.querySelectorAll('.d-tabs span').forEach(x => x.classList.toggle('on', x.dataset.tab === t)); };
      const card = (name, cells) => `<div class="d-card"><h6>${name} 시간표</h6>${grid({ rows: ['1', '2', '3', '4', '5'], cs: '월화수목금'.split('').map(d => ({ d, p: '' })), cell: (r, c) => cells[r * 5 + c] ? { cls: name === '영어1' ? EN : SC, txt: cells[r * 5 + c] } : { cls: 'blank', txt: '' } })}</div>`;
      R.say('교사별 탭에서 선생님마다 시간표를 봐요');
      await R.click('.d-tabs [data-tab="교사별"]'); tab('교사별');
      const e = Array(25).fill(''); e[0] = '3-1'; e[6] = '3-2'; e[12] = '3-3'; e[18] = '3-4'; e[24] = '3-5'; e[5] = '3-6';
      const s = Array(25).fill(''); s[2] = '4-1'; s[8] = '4-2'; s[14] = '4-3'; s[20] = '4-4'; s[11] = '4-5';
      R.q('.d-view').innerHTML = `<div class="d-cards${R.fast ? '' : ' pop'}">${card('영어1', e)}${card('과학1', s)}</div>`;
      await R.wait(1500);
      R.say('한글·엑셀 파일이나 인쇄로 내보내요');
      await R.click('#hw');
      R.art.insertAdjacentHTML('beforeend', `<div class="d-toast${R.fast ? '' : ' pop'}">⬇ 전담시간표_교사별.hwpx</div>`);
      await R.wait(1600);
      R.say('학급별·특별실별 탭도 같은 방법이에요');
      await R.click('.d-tabs [data-tab="학급별"]'); tab('학급별');
      await R.wait(2000);
    } },
];

/* ---------- 창 ---------- */
let gi = 0, run = null, onWizard = () => {};
function stop() { if (run) { run.live = false; run = null; } }
async function play() {
  stop();
  const art = gd.querySelector('.g-art'); if (!art) return;
  const g = GUIDE[gi];
  art.innerHTML = g.html() + `<div class="d-cur">${CUR}</div><div class="d-keys"></div><div class="d-say" hidden></div>`;
  const R = run = new Run(art);
  syncPause();
  try {
    await R.wait(450);
    await g.run(R);
    if (R.fast) return;
    if (R.live) play();
  } catch (e) { if (e !== STOP) console.error(e); }
}
function syncPause() {
  const b = gd.querySelector('[data-g="pause"]'); if (!b) return;
  const p = !!run?.paused;
  b.textContent = p ? '▶ 재생' : '❚❚ 멈춤'; b.setAttribute('aria-pressed', p);
}
function show(i) {
  gi = Math.max(0, Math.min(GUIDE.length - 1, i));
  const g = GUIDE[gi], last = gi === GUIDE.length - 1;
  gd.innerHTML = `<div class="g-in"><div class="g-art" aria-hidden="true"></div>
    <div class="g-txt"><p class="g-step">${gi + 1} / ${GUIDE.length}${REDUCED ? '' : '<span class="g-ctl"><button class="btn small" data-g="pause" aria-pressed="false">❚❚ 멈춤</button><button class="btn small" data-g="replay">↻ 처음부터</button></span>'}</p><h2 id="gTitle">${esc(g.t)}</h2><p>${esc(g.p)}</p></div>
    <div class="g-foot">${last ? '<button class="btn" data-g="skip">예시로 둘러보기</button>' : '<button class="btn" data-g="skip">건너뛰기</button>'}
      <span class="g-dots">${GUIDE.map((_, j) => `<button data-g="${j}" aria-label="${j + 1}번째 장" aria-current="${j === gi}"></button>`).join('')}</span>
      <button class="btn" data-g="prev" ${gi ? '' : 'disabled'}>이전</button>
      <button class="btn primary" data-g="${last ? 'wizard' : 'next'}">${last ? '초기 설정 시작' : '다음 →'}</button></div></div>`;
  gd.querySelector('.g-foot .primary').focus();
  play();
}
function open(i = 0) { if (!gd.open) gd.showModal(); show(i); }
gd.addEventListener('close', () => { stop(); try { localStorage.setItem(KEY, '1'); } catch {} });
gd.addEventListener('click', e => {
  const b = e.target.closest('[data-g]');
  if (!b) { if (e.target === gd) gd.close(); return; }
  const a = b.dataset.g;
  if (a === 'next') show(gi + 1);
  else if (a === 'prev') show(gi - 1);
  else if (a === 'skip') gd.close();
  else if (a === 'wizard') { gd.close(); onWizard(); }
  else if (a === 'pause') { if (run) { run.paused = !run.paused; syncPause(); } }
  else if (a === 'replay') play();
  else show(+a);
});
gd.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') { e.preventDefault(); show(gi + 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); show(gi - 1); }
});

window.Guide = { open, KEY, el: gd, onWizard: fn => { onWizard = fn; }, count: GUIDE.length };
})();
