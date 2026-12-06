/* 시간표를 한글 문서(.hwpx)의 실제 표로 만든다. 한 쪽에 한 사람(한 반, 한 실)씩.
   수업시수계산기(nextyear)의 한글 출력과 같은 방식: 빈 한글 문서 틀에 서식과 표를 넣고 JSZip으로 묶는다. 단위는 HWPUNIT(1pt = 100). */
(function () {
  'use strict';
  const HC = 'http://www.hancom.co.kr/hwpml/2011/core';
  const HH = 'http://www.hancom.co.kr/hwpml/2011/head';
  const serialize = node => new XMLSerializer().serializeToString(node);
  const first = (node, tag) => node.getElementsByTagNameNS('*', tag)[0];
  // A4 세로, 여백 10mm: 쓸 수 있는 폭 53858, 높이 78516
  const W = 53858, H = 78516, COL0 = 5200, COLW = Math.floor((W - COL0) / 5), HEAD = 2400;

  function escapeText(value) {
    return String(value).replace(/[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  async function readXml(zip, name) {
    return new DOMParser().parseFromString(await zip.file(name).async('string'), 'application/xml');
  }

  function styles(header) {
    // 빈 문서의 필수 속성·글꼴 참조를 그대로 두고 필요한 서식만 덧붙인다
    function add(group, change) {
      const list = first(header, group);
      const el = list.firstElementChild.cloneNode(true);
      const id = Number(list.lastElementChild.getAttribute('id')) + 1;
      el.setAttribute('id', id);
      change(el);
      list.appendChild(el);
      list.setAttribute('itemCnt', list.children.length);
      return id;
    }
    const font = (size, color, bold) => add('charProperties', el => {
      el.setAttribute('height', size);
      el.setAttribute('textColor', color);
      const ref = first(el, 'fontRef');
      for (const key of ref.getAttributeNames()) ref.setAttribute(key, '0');   // 함초롬돋움
      if (bold) el.insertBefore(header.createElementNS(HH, 'hh:bold'), first(el, 'underline'));
    });
    const border = fill => add('borderFills', el => {
      for (const edge of ['leftBorder', 'rightBorder', 'topBorder', 'bottomBorder']) {
        first(el, edge).setAttribute('type', 'SOLID');
        first(el, edge).setAttribute('color', '#9AA6B2');
      }
      const brush = header.createElementNS(HC, 'hc:fillBrush');
      const color = header.createElementNS(HC, 'hc:winBrush');
      color.setAttribute('faceColor', fill);
      color.setAttribute('hatchColor', '#000000');
      color.setAttribute('alpha', '0');
      brush.appendChild(color);
      el.appendChild(brush);
    });
    const noBorder = () => add('borderFills', el => {
      for (const edge of ['leftBorder', 'rightBorder', 'topBorder', 'bottomBorder']) first(el, edge).setAttribute('type', 'NONE');
    });
    const align = horizontal => add('paraProperties', el => {
      first(el, 'align').setAttribute('horizontal', horizontal);
      first(el, 'breakSetting').setAttribute('breakNonLatinWord', 'BREAK_WORD');
      el.setAttribute('snapToGrid', '0');
      for (const spacing of el.getElementsByTagNameNS('*', 'lineSpacing')) spacing.setAttribute('value', '120');
    });
    return {
      left: align('LEFT'), center: align('CENTER'),
      title: font(2200, '#1E3A5F', true), sub: font(1150, '#526170', false), head: font(1300, '#1E3A5F', true),
      main: font(1700, '#1C1F23', true), small: font(1050, '#526170', false), foot: font(900, '#8A8F98', false),
      paper: border('#FFFFFF'), lesson: border('#EAF2FC'), headFill: border('#E8EFF6'), off: border('#EDEFF2'), free: border('#F7F7F5'),
      // 한 장에 모으기(교육계획서 양식)
      sName: font(1150, '#1C1F23', true), sHead: font(900, '#1E3A5F', true), sCell: font(950, '#1C1F23', false), sSmall: font(780, '#526170', false),
      sTitle: font(1800, '#1C1F23', true), titleFill: border('#A8D8DC'), none: noBorder(),
      // 전교 시간표: 선생님 색(웹앱 --t0~--t15와 같음)
      mCell: font(900, '#1C1F23', true), mSmall: font(680, '#1C1F23', true), mGrade: font(1000, '#1E3A5F', true),
      tFill: ['#F6B5A8', '#F9D58A', '#BFE0A0', '#9ADBD0', '#A9CDF5', '#C9B9F2', '#F2B3DA', '#D9C3A5', '#B8E3F0', '#E0E08A',
        '#F7C59F', '#A7E3B5', '#B5C3F5', '#E7B5F2', '#F2D0C9', '#C5DDD6'].map(c => border(c)),
    };
  }
  const run = (style, value) => '<hp:run charPrIDRef="' + style + '"><hp:t>' + escapeText(value) + '</hp:t></hp:run>';
  const paragraph = (style, runs, pageBreak) => '<hp:p id="0" paraPrIDRef="' + style + '" styleIDRef="0" pageBreak="' + Number(!!pageBreak) +
    '" columnBreak="0" merged="0">' + runs + '</hp:p>';
  function cell(row, col, width, height, fill, body, colSpan = 1, rowSpan = 1, margin = 150) {
    return '<hp:tc name="" header="' + Number(row === 0) + '" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="' + fill + '">' +
      '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' + body + '</hp:subList>' +
      '<hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/><hp:cellSpan colSpan="' + colSpan + '" rowSpan="' + rowSpan + '"/>' +
      '<hp:cellSz width="' + width + '" height="' + height + '"/><hp:cellMargin left="' + Math.min(200, margin + 50) + '" right="' + Math.min(200, margin + 50) + '" top="' + margin + '" bottom="' + margin + '"/></hp:tc>';
  }
  // page: { title, sub, rows, rowLabels?, cells[p][d] = { a: 굵은 글, b: 작은 글, kind: 'lesson'|'paper'|'free'|'off' } }
  function table(page, s, index) {
    const labels = page.rowLabels || Array.from({ length: page.rows }, (_, p) => String(p + 1));
    const wide = labels.some(l => String(l).length > 2);
    const col0 = wide ? 7600 : COL0, colw = Math.floor((W - col0) / 5);
    const rowH = Math.floor((H - 9000 - HEAD) / Math.max(page.rows, 5));
    let rows = '<hp:tr>' + cell(0, 0, col0, HEAD, s.headFill, paragraph(s.center, run(s.head, '교시'))) +
      ['월', '화', '수', '목', '금'].map((d, i) => cell(0, i + 1, colw, HEAD, s.headFill, paragraph(s.center, run(s.head, d)))).join('') + '</hp:tr>';
    for (let p = 0; p < page.rows; p++) {
      const lb = String(labels[p] ?? p + 1);
      rows += '<hp:tr>' + cell(p + 1, 0, col0, rowH, s.headFill, paragraph(s.center, run(lb.length > 2 ? s.small : s.head, lb)));
      for (let d = 0; d < 5; d++) {
        const c = page.cells[p][d] || { kind: 'off' };
        const body = paragraph(s.center, run(s.main, c.a || '')) + (c.b ? paragraph(s.center, run(s.small, c.b)) : '');
        rows += cell(p + 1, d + 1, colw, rowH, s[c.kind] || s.paper, body);
      }
      rows += '</hp:tr>';
    }
    const tbl = '<hp:tbl id="' + (1000 + index) + '" zOrder="' + index + '" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="NONE" repeatHeader="0" rowCnt="' + (page.rows + 1) + '" colCnt="6" cellSpacing="0" borderFillIDRef="' + s.paper + '" noAdjust="0">' +
      '<hp:sz width="' + (col0 + colw * 5) + '" widthRelTo="ABSOLUTE" height="' + (HEAD + rowH * page.rows) + '" heightRelTo="ABSOLUTE" protect="0"/>' +
      '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
      '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="200" right="200" top="150" bottom="150"/>' + rows + '</hp:tbl>';
    return paragraph(s.left, '<hp:run charPrIDRef="' + s.sub + '">' + tbl + '<hp:t/></hp:run>');
  }

  const tblXml = (index, rows, rowCnt, colCnt, width, height, s) =>
    '<hp:tbl id="' + (1000 + index) + '" zOrder="' + index + '" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="NONE" repeatHeader="0" rowCnt="' + rowCnt + '" colCnt="' + colCnt + '" cellSpacing="0" borderFillIDRef="' + s.paper + '" noAdjust="0">' +
    '<hp:sz width="' + width + '" widthRelTo="ABSOLUTE" height="' + height + '" heightRelTo="ABSOLUTE" protect="0"/>' +
    '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
    '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="200" right="200" top="150" bottom="150"/>' + rows + '</hp:tbl>';
  const inPara = (s, tbl, pageBreak) => paragraph(s.left, '<hp:run charPrIDRef="' + s.sub + '">' + tbl + '<hp:t/></hp:run>', pageBreak);

  /* 한 장에 모으기: 교육계획서처럼 A4 한 쪽에 작은 시간표 8개(2열 × 4줄). 두 표는 가운데 빈 칸을 둔 13칸짜리 표 하나로 만든다. */
  const GAP = 1800, PAIRS = 4;
  function sheetPair(A, B, s, index) {
    const half = Math.floor((W - GAP) / 2), c0 = 3400, cw = Math.floor((half - c0) / 5), wh = c0 + cw * 5;
    const n = Math.max(A.rows, B ? B.rows : 0), NAME = 1500, HD = 1150;
    const rowH = Math.floor((Math.floor((H - 3600) / PAIRS) - 1300 - NAME - HD) / Math.max(n, 6));
    const label = (pg, p) => { const l = String((pg.rowLabels || [])[p] ?? p + 1); return /^\d+$/.test(l) ? l + '교시' : l; };
    const side = (pg, row, col0) => {
      if (row === 0) return cell(0, col0, wh, NAME, s.paper, paragraph(s.left, run(s.sName, pg.title)), 6, 1, 80);
      if (row === 1) return cell(1, col0, c0, HD, s.headFill, paragraph(s.center, run(s.sHead, ''))) +
        ['월', '화', '수', '목', '금'].map((d, i) => cell(1, col0 + i + 1, cw, HD, s.headFill, paragraph(s.center, run(s.sHead, d)), 1, 1, 80)).join('');
      const p = row - 2, has = p < pg.rows;
      let h = cell(row, col0, c0, rowH, s.headFill, paragraph(s.center, run(s.sHead, has ? label(pg, p) : '')), 1, 1, 60);
      for (let d = 0; d < 5; d++) {
        const c = has ? pg.cells[p][d] || { kind: 'off' } : { kind: 'off' };
        const body = paragraph(s.center, run(s.sCell, c.a || '')) + (c.b ? paragraph(s.center, run(s.sSmall, c.b)) : '');
        h += cell(row, col0 + d + 1, cw, rowH, c.kind === 'off' ? s.free : s.paper, body, 1, 1, 60);
      }
      return h;
    };
    let rows = '';
    for (let r = 0; r < n + 2; r++) {
      rows += '<hp:tr>' + side(A, r, 0);
      if (B) rows += (r === 0 ? cell(0, 6, GAP, NAME + HD + rowH * n, s.none, paragraph(s.left, run(s.sSmall, '')), 1, n + 2, 0) : '') + side(B, r, 7);
      rows += '</hp:tr>';
    }
    return tblXml(index, rows, n + 2, B ? 13 : 6, B ? wh * 2 + GAP : wh, NAME + HD + rowH * n, s);
  }
  function sheetBody(doc, s, controls) {
    const bar = tblXml(900, '<hp:tr>' + cell(0, 0, W, 2400, s.titleFill, paragraph(s.center, run(s.sTitle, doc.title || '')), 1, 1, 100) + '</hp:tr>', 1, 1, W, 2400, s);
    let body = paragraph(s.left, controls + '<hp:run charPrIDRef="' + s.sub + '">' + bar + '<hp:t/></hp:run>');
    for (let i = 0, k = 0; i < doc.pages.length; i += 2, k++) {
      const newPage = k > 0 && k % PAIRS === 0;
      if (!newPage) body += paragraph(s.left, run(s.sSmall, ''));
      body += inPara(s, sheetPair(doc.pages[i], doc.pages[i + 1], s, k), newPage);
    }
    return body + paragraph(s.left, run(s.foot, doc.foot || ''));
  }

  /* 전교 시간표: 교육계획서처럼 두 학년씩 한 표(줄 = 반, 칸 = 요일·교시). 줄이 너무 낮아지면 학년 묶음째 다음 쪽으로 넘긴다.
     doc.matrix = { days: [{ d: '월', n: 6 }...], grades: [{ g, rows: [{ c, cells: [{ a, color, kind }] }] }], legend: [{ name, color }] } */
  // GAP: 표 사이 빈 줄 하나의 실제 높이, FOOT: 맨 아래 날짜 줄
  const M = { G0: 1300, C0: 1000, HD: 1050, MIN: 1500, MAX: 2500, GAP: 1350, TITLE: 2400, FOOT: 1600 };
  function matrixBlock(grades, days, s, rowH, index) {
    const nCol = days.reduce((a, x) => a + x.n, 0), cw = Math.floor((W - M.G0 - M.C0) / nCol), width = M.G0 + M.C0 + cw * nCol;
    const fill = c => c.kind === 'off' ? s.off : c.color >= 0 ? s.tFill[c.color % s.tFill.length] : s.paper;
    const txt = (st, v) => paragraph(s.center, run(st, v));
    let rows = '', r = 0, height = 0;
    const dayRow = first => {
      let h = '<hp:tr>' + (first ? cell(r, 0, M.G0 + M.C0, M.HD * 2, s.headFill, txt(s.sHead, '학년 / 반'), 2, 2, 40) : cell(r, 0, M.G0 + M.C0, M.HD, s.headFill, txt(s.sHead, ''), 2, 1, 40));
      let col = 2;
      for (const x of days) { h += cell(r, col, cw * x.n, M.HD, s.headFill, txt(s.sHead, x.d), x.n, 1, 30); col += x.n; }
      rows += h + '</hp:tr>'; r++; height += M.HD;
      if (!first) return;
      h = '<hp:tr>'; col = 2;
      for (const x of days) for (let p = 1; p <= x.n; p++) h += cell(r, col++, cw, M.HD, s.headFill, txt(s.sHead, String(p)), 1, 1, 30);
      rows += h + '</hp:tr>'; r++; height += M.HD;
    };
    grades.forEach((gr, gi) => {
      dayRow(gi === 0);
      gr.rows.forEach((cr, ci) => {
        let h = '<hp:tr>';
        if (ci === 0) h += cell(r, 0, M.G0, rowH * gr.rows.length, s.headFill, txt(s.mGrade, String(gr.g)) + txt(s.sHead, '학년'), 1, gr.rows.length, 40);
        h += cell(r, 1, M.C0, rowH, s.headFill, txt(s.mGrade, String(cr.c)), 1, 1, 30);
        cr.cells.forEach((c, j) => { h += cell(r, 2 + j, cw, rowH, fill(c), txt([...(c.a || '')].length > 2 ? s.mSmall : s.mCell, c.a || ''), 1, 1, 20); });
        rows += h + '</hp:tr>'; r++; height += rowH;
      });
    });
    return tblXml(index, rows, r, 2 + nCol, width, height, s);
  }
  function matrixLegend(legend, s, index) {
    const per = 6, sw = 700, nw = Math.floor(W / per) - sw;
    let rows = '';
    for (let i = 0, r = 0; i < legend.length; i += per, r++) {
      rows += '<hp:tr>';
      for (let j = 0; j < per; j++) {
        const x = legend[i + j];
        rows += cell(r, j * 2, sw, 900, x ? s.tFill[x.color % s.tFill.length] : s.none, paragraph(s.center, run(s.sSmall, '')), 1, 1, 20) +
          cell(r, j * 2 + 1, nw, 900, s.none, paragraph(s.left, run(s.sCell, x ? x.name : '')), 1, 1, 20);
      }
      rows += '</hp:tr>';
    }
    const n = Math.ceil(legend.length / per);
    return tblXml(index, rows, n, per * 2, (sw + nw) * per, 900 * n, s);
  }
  function matrixBody(doc, s, controls) {
    const m = doc.matrix, blocks = [];
    for (let i = 0; i < m.grades.length; i += 2) blocks.push(m.grades.slice(i, i + 2));   // 1·2, 3·4, 5·6학년
    const fixed = b => M.HD * (b.length + 1) + M.GAP, classes = b => b.reduce((a, g) => a + g.rows.length, 0);
    const legendH = (m.legend.length ? 900 * Math.ceil(m.legend.length / 6) + M.GAP : 0) + M.FOOT;
    // 쪽 나누기: 줄 높이가 M.MIN보다 낮아지지 않게 학년 묶음을 채운다
    const pages = [];
    let cur = [], room = H - M.TITLE - M.GAP - legendH;
    for (const b of blocks) {
      const need = fixed(b) + classes(b) * M.MIN;
      if (cur.length && need > room) { pages.push(cur); cur = []; room = H - legendH; }
      cur.push(b); room -= need;
    }
    if (cur.length) pages.push(cur);
    const bar = tblXml(900, '<hp:tr>' + cell(0, 0, W, M.TITLE, s.titleFill, paragraph(s.center, run(s.sTitle, doc.title || '')), 1, 1, 100) + '</hp:tr>', 1, 1, W, M.TITLE, s);
    let body = paragraph(s.left, controls + '<hp:run charPrIDRef="' + s.sub + '">' + bar + '<hp:t/></hp:run>'), idx = 0;
    pages.forEach((pg, pi) => {
      const avail = H - (pi ? 0 : M.TITLE + M.GAP) - legendH - pg.reduce((a, b) => a + fixed(b), 0);
      const rowH = Math.max(M.MIN, Math.min(M.MAX, Math.floor(avail / pg.reduce((a, b) => a + classes(b), 0))));
      pg.forEach((b, bi) => {
        if (!(pi && !bi)) body += paragraph(s.left, run(s.sSmall, ''));
        body += inPara(s, matrixBlock(b, m.days, s, rowH, idx++), pi > 0 && bi === 0);
      });
    });
    if (m.legend.length) body += paragraph(s.left, run(s.sSmall, '')) + inPara(s, matrixLegend(m.legend, s, idx++));
    return body + paragraph(s.left, run(s.foot, doc.foot || ''));
  }

  async function build(doc) {
    const zip = await window.JSZip.loadAsync(window.HwpxTemplate, { base64: true });
    const header = await readXml(zip, 'Contents/header.xml');
    const section = await readXml(zip, 'Contents/section0.xml');
    const s = styles(header);
    const page = first(section, 'pagePr');
    page.setAttribute('width', '59528');
    page.setAttribute('height', '84186');
    page.setAttribute('landscape', 'WIDELY');   // A4 세로
    const margin = first(page, 'margin');
    for (const side of ['left', 'right', 'top', 'bottom']) margin.setAttribute(side, '2835');
    for (const side of ['header', 'footer']) margin.setAttribute(side, '0');
    const controls = serialize(first(section, 'run'));   // 구역 설정(용지 등)은 첫 문단에 그대로 둔다
    section.documentElement.replaceChildren();
    const body = doc.matrix ? matrixBody(doc, s, controls) : doc.sheet ? sheetBody(doc, s, controls) : doc.pages.map((pg, i) =>
      paragraph(s.left, (i ? '' : controls) + run(s.title, pg.title), i > 0) +
      paragraph(s.left, run(s.sub, pg.sub || '')) +
      table(pg, s, i) +
      paragraph(s.left, run(s.foot, doc.foot || ''))).join('');
    const sectionXml = serialize(section.documentElement).replace(/\s*\/>$/, '>') + body + '</hs:sec>';
    zip.file('Contents/header.xml', serialize(header));
    zip.file('Contents/section0.xml', sectionXml);
    zip.file('Preview/PrvText.txt', doc.matrix ? doc.title || '' : doc.pages.map(p => p.title).join('\r\n'));
    zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
    return zip.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip', compression: 'DEFLATE' });
  }
  window.ExportHwpx = { build };
})();
