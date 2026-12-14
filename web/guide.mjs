import { classSpecs, commonActions, commonNames, parseAction } from './rules.mjs';
import { detailButtons, restoreDetails } from './details.mjs';

export const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

const groups = [
  ['플레이어 규칙', ['core', 'growth', 'bonds', 'downtime', 'spells']],
  ['직업', classSpecs.map((spec) => spec.id)],
  ['GM 자료', ['gm', 'items', 'hirelings', 'monsters', 'events']],
  ['기록과 출처', ['sheets', 'credits']],
];

export function inline(text, chapters = {}) {
  const markup = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)|(https?:\/\/[^\s)]+)/g;
  let result = '';
  let offset = 0;
  for (const match of text.matchAll(markup)) {
    result += escape(text.slice(offset, match.index));
    const [, bold, label, target, address] = match;
    if (bold) result += `<strong>${escape(bold)}</strong>`;
    else {
      const source = target ?? address;
      const chapter = Object.entries(chapters).find(([, value]) => value.file + '.md' === source);
      const href = chapter ? '#guide/' + chapter[0] : /^https?:\/\//i.test(source) ? source : '';
      result += href ? `<a href="${escape(href)}">${escape(label ?? address)}</a>` : escape(label ?? source);
    }
    offset = match.index + match[0].length;
  }
  return result + escape(text.slice(offset));
}

function resultMarkup(description, chapters) {
  return inline(description.replace(/(^|\s)(10\+|12\+|7[~+]9?|6(?:-| 이하)):/g, '$1**$2:**'), chapters);
}

export function actionCard(action, chapters) {
  const ability = action.label.match(/ · ([A-Z]{3})$/)?.[1] ?? action.track ?? '';
  return `<details class="action">
    <summary><span class="action-summary-text">${escape(action.name)}</span><span class="tag">${escape(ability)}</span></summary>
    <div class="action-body">
      ${action.label !== action.name ? `<p class="hint">${escape(action.label)}</p>` : ''}
      <p>${resultMarkup(action.description, chapters)}</p>
      ${action.extra.map((line) => `<p>${inline(line, chapters)}</p>`).join('')}
    </div>
  </details>`;
}

const cleanHeading = (text) => text.replace(/^\d+(?:-\d+)?\s*[|.]\s*/, '');

export function ruleArticle(chapter, key, chapters) {
  const lines = chapter.content.split('\n').filter((line) => !line.startsWith('# '));
  let body = '';
  let hasDetails = false;
  for (let i = 0; i < lines.length;) {
    const line = lines[i++];
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      const [, marks, label] = line.match(/^(#{2,4}) (.*)$/) ?? [];
      if (marks) body += `<h${marks.length}>${inline(cleanHeading(label), chapters)}</h${marks.length}>`;
    } else if (line.startsWith('|')) {
      const rows = [line];
      while (lines[i]?.startsWith('|')) rows.push(lines[i++]);
      const cells = (row) => row.trim().slice(1, -1).split('|').map((cell) => cell.trim());
      const [head, , ...items] = rows.map(cells);
      const th = (cell) => `<th scope="col">${inline(cell, chapters)}</th>`;
      const tr = (row) => `<tr>${row.map((cell) => `<td>${inline(cell, chapters)}</td>`).join('')}</tr>`;
      body += `<div class="table-scroll" tabindex="0" role="region" aria-label="규칙 표"><table>
        <thead><tr>${head.map(th).join('')}</tr></thead><tbody>${items.map(tr).join('')}</tbody>
      </table></div>`;
    } else if (line.startsWith('> ')) {
      body += `<blockquote>${inline(line.slice(2), chapters)}</blockquote>`;
    } else if (line.startsWith('- ')) {
      const action = parseAction(line);
      const isAction = key === 'spells' || classSpecs.some(({ id }) => key === id) || (key === 'core' && commonNames.includes(action?.name));
      if (isAction && action) {
        hasDetails = true;
        while (lines[i]?.startsWith('- ') && !parseAction(lines[i])) action.extra.push(lines[i++].slice(2));
        body += actionCard(action, chapters);
      } else {
        const items = [line];
        while (lines[i]?.startsWith('- ') && !(isAction && parseAction(lines[i]))) items.push(lines[i++]);
        body += `<ul>${items.map((item) => `<li>${inline(item.slice(2), chapters)}</li>`).join('')}</ul>`;
      }
    } else if (/^\d+\. /.test(line)) {
      const items = [line];
      while (/^\d+\. /.test(lines[i] ?? '')) items.push(lines[i++]);
      body += `<ol>${items.map((item) => `<li>${inline(item.replace(/^\d+\. /, ''), chapters)}</li>`).join('')}</ol>`;
    } else {
      body += `<p>${inline(line, chapters)}</p>`;
    }
  }
  return `<article class="article"><div class="detail-heading"><h1>${escape(chapter.title)}</h1>
    ${hasDetails ? detailButtons() : ''}
  </div>${body}</article>`;
}

function quickGuide(chapters) {
  return `<section class="action-section" id="common-actions">
    <div class="section-head"><div class="detail-heading"><h2>공통 기본 액션</h2>${detailButtons()}</div>
      <p class="muted">액션을 누르면 발동 조건과 판정 결과를 볼 수 있습니다.</p></div>
    <div class="action-grid">${commonActions(chapters).map((action) => actionCard(action, chapters)).join('')}</div>
  </section>
  <section>
    <div class="section-head"><h2>직업별 규칙</h2></div>
    <div class="index-links">${classSpecs.map((spec) => `<a href="#guide/${spec.id}"><strong>${spec.name}</strong><small>${spec.role}</small></a>`).join('')}</div>
  </section>`;
}

function hero() {
  return `<div class="hero">
    <div>
      <p class="eyebrow">한국어 하우스 룰 · v1.0</p>
      <h1>던전월드<br>영웅 개편판</h1>
      <p class="lead">세션 중 필요한 규칙을 찾고, 캐릭터를 만들어 파티에 합류하세요.</p>
      <div class="toolbar"><a class="button" href="#character">캐릭터 만들기</a><a class="button secondary" href="#party">파티 룸 열기</a></div>
    </div>
    <section class="roll-card" aria-label="기본 판정 빠른 참조">
      <h2>2d6 + 능력치 수정치</h2>
      <dl><div><dt>10 이상</dt><dd>좋은 성공</dd></div>
      <div><dt>7~9</dt><dd>성공과 함께 대가 또는 선택</dd></div>
      <div><dt>6 이하</dt><dd>XP 1 획득, GM 액션 발생</dd></div></dl>
    </section>
  </div>`;
}

export function renderGuide(root, chapters, section) {
  const active = chapters[section] ? section : '';
  root.innerHTML = `${active ? '' : hero()}
    <div class="layout"><aside class="sidebar" aria-label="룰북 목차">
      <fieldset><label class="field" for="rules-search">룰북 검색</label><input id="rules-search" type="search" placeholder="액션, 주문, 아이템 검색" autocomplete="off"></fieldset>
      <details class="guide-index"${matchMedia('(min-width: 781px)').matches ? ' open' : ''}>
      <summary>룰북 목차</summary>
      <nav aria-label="룰북 장">
      <a href="#guide"${active ? '' : ' aria-current="page"'}>빠른 참조</a>
      </nav>
      ${groups.map(([title, ids], i) => `<details ${i < 2 || ids.includes(active) ? 'open' : ''}>
        <summary>${title}</summary><nav aria-label="${title}">${ids.map((id) =>
          `<a href="#guide/${id}"${id === active ? ' aria-current="page"' : ''}>${chapters[id].title}</a>`).join('')}</nav>
      </details>`).join('')}
      </details>
    </aside>
    <div class="main-column" id="guide-content" data-detail-scope="guide">${active ? ruleArticle(chapters[active], active, chapters) : quickGuide(chapters)}</div></div>`;
  const box = root.querySelector('#rules-search');
  const content = root.querySelector('#guide-content');
  const original = content.innerHTML;
  restoreDetails(content);
  box.addEventListener('input', () => {
    const term = box.value.trim().toLocaleLowerCase();
    if (!term) {
      content.innerHTML = original;
      restoreDetails(content);
      return;
    }
    const rows = [];
    for (const [id, chapter] of Object.entries(chapters)) {
      const matches = chapter.content.split('\n').filter((line) => !line.startsWith('# ') && line.toLocaleLowerCase().includes(term));
      if (chapter.title.toLocaleLowerCase().includes(term) || matches.length) rows.push({ id, chapter, matches });
    }
    content.innerHTML = `<div class="section-head"><h2>검색 결과</h2><p aria-live="polite">${rows.length}개 장에서 찾았습니다.</p></div>
      <div class="search-results">${rows.map(({ id, chapter, matches }) => `<article class="panel">
        <h3><a href="#guide/${id}">${escape(chapter.title)}</a></h3>
        ${matches.slice(0, 3).map((line) => `<p class="hint">${inline(line.replace(/^[#>| -]+/, '').replaceAll('|', ' · '), chapters)}</p>`).join('')}
      </article>`).join('')}</div>`;
  });
}
