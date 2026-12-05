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
    };
  }
  const run = (style, value) => '<hp:run charPrIDRef="' + style + '"><hp:t>' + escapeText(value) + '</hp:t></hp:run>';
  const paragraph = (style, runs, pageBreak) => '<hp:p id="0" paraPrIDRef="' + style + '" styleIDRef="0" pageBreak="' + Number(!!pageBreak) +
    '" columnBreak="0" merged="0">' + runs + '</hp:p>';
  function cell(row, col, width, height, fill, body) {
    return '<hp:tc name="" header="' + Number(row === 0) + '" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="' + fill + '">' +
      '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' + body + '</hp:subList>' +
      '<hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/><hp:cellSpan colSpan="1" rowSpan="1"/>' +
      '<hp:cellSz width="' + width + '" height="' + height + '"/><hp:cellMargin left="200" right="200" top="150" bottom="150"/></hp:tc>';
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
    const body = doc.pages.map((pg, i) =>
      paragraph(s.left, (i ? '' : controls) + run(s.title, pg.title), i > 0) +
      paragraph(s.left, run(s.sub, pg.sub || '')) +
      table(pg, s, i) +
      paragraph(s.left, run(s.foot, doc.foot || ''))).join('');
    const sectionXml = serialize(section.documentElement).replace(/\s*\/>$/, '>') + body + '</hs:sec>';
    zip.file('Contents/header.xml', serialize(header));
    zip.file('Contents/section0.xml', sectionXml);
    zip.file('Preview/PrvText.txt', doc.pages.map(p => p.title).join('\r\n'));
    zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
    return zip.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip', compression: 'DEFLATE' });
  }
  window.ExportHwpx = { build };
})();
