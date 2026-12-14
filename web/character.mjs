import { escape, inline, actionCard } from './guide.mjs';
import { detailButtons, restoreDetails } from './details.mjs';
import {
  abilities, abilityKeys, array, startingScores, characterStats, modifier,
  activeGrowth, validGrowth, chooseGrowth, commonActions, spellList,
} from './rules.mjs';

const storageKey = 'dungeon-world.sheets.v1';
const relations = ['수호', '경쟁', '탐구', '인정', '신뢰', '교육', '의존', '속죄', '이해', '대립', '자유', '헌신'];
const gearOptions = {
  fighter: [['방어구', 1, '사슬 갑옷과 모험 장비', '비늘 갑옷'], ['추가 장비', 2, '치유 물약 2개', '방패', '해독제, 식량, 약초', '22G']],
  paladin: [['무장', 1, '미늘창', '장검과 방패'], ['추가 장비', 1, '모험 장비', '식량과 치유 물약']],
  thief: [['근접 무기', 1, '단검과 단검형 숏소드', '레이피어'], ['원거리 무기', 1, '투척 단검 3개', '낡은 활과 화살'], ['추가 장비', 1, '모험 장비', '치유 물약']],
  ranger: [['무장', 1, '사냥활과 숏소드', '사냥활과 창'], ['추가 보급', 1, '식량', '추가 화살']],
  bard: [['악기', 1, '만돌린', '류트', '피리', '뿔나팔', '바이올린', '옛 노래책'], ['의복', 1, '가죽 갑옷', '화려한 의복'], ['무장', 1, '레이피어', '낡은 활, 화살, 숏소드'], ['추가 장비', 1, '모험 장비', '붕대', '하플링 담뱃잎', '3G']],
  cleric: [['방어 장비', 1, '사슬 갑옷', '방패'], ['무장', 1, '전쟁망치', '철퇴', '지팡이와 붕대'], ['추가 장비', 1, '모험 장비와 식량', '치유 물약']],
  wizard: [['기본 장비 선택', 1, '가죽 갑옷', '책 가방과 치유 물약 3개'], ['무장', 1, '단검', '지팡이'], ['추가 장비', 1, '치유 물약', '해독제 3개']],
  druid: [['방어 장비', 1, '가죽 방어구', '나무 방패'], ['무장', 1, '곤봉', '지팡이', '창'], ['추가 장비', 1, '모험 장비', '약초와 찜질약', '하플링 담뱃잎', '해독제 3개']],
  barbarian: [['갑옷 액션', 1, '중갑과 강철', '가볍고 온전하게'], ['보급과 방어구', 1, '모험 장비와 식량', '사슬 갑옷'], ['무장', 1, '도끼', '양손검'], ['욕망', 2, '파괴', '권력', '쾌락', '정복', '부와 소유', '명예']],
};
const classNotes = {
  fighter: '전용 무기의 종류·거리·강화·외관',
  paladin: '사명, 은총, 계율',
  thief: '시작 독과 특기',
  ranger: '동물 동료의 이름·종류·특성·훈련',
  bard: '음유시인의 지식 분야와 다중직업 선택',
  cleric: '신의 이름·영역·교리, 기도 및 준비 주문',
  wizard: '마법 연구와 의식',
  druid: '고향과 익숙한 동물 형태',
  barbarian: '고향과 떠난 이유, 여행의 기념물',
};

export function savedCharacters() {
  try {
    const result = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(result) ? result.filter((value) => value?.id && value?.classId) : [];
  } catch {
    return [];
  }
}

const option = (value, label, selected) =>
  `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`;
const sign = (value) => value > 0 ? '+' + value : String(value);
const avatarPattern = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
export function avatarMarkup(source, name = '') {
  return source?.length <= 24000 && avatarPattern.test(source)
    ? `<img class="avatar" alt="${escape(name ? name + ' 프로필' : '프로필 이미지')}" src="${escape(source)}" width="64" height="64">`
    : '';
}

function newSheet(spec) {
  return {
    id: crypto.randomUUID(), name: '', classId: spec.id, race: spec.races[0]?.name, level: 1,
    base: startingScores(spec), increases: {}, growth: {}, gear: {}, relation: [],
    spellbook: [], prepared: [],
    alignment: '', goal: '', appearance: '', notes: '', avatar: '', xp: 0, currentHp: '',
  };
}

function profileAction(action) {
  return {
    name: action.name.slice(0, 80),
    ability: action.label?.match(/ · (STR|DEX|CON|INT|WIS|CHA)$/)?.[1] || '',
    description: [action.description, ...(action.extra || [])].filter(Boolean).join('\n').slice(0, 1200),
  };
}

function spellbookSlots(draft, spec) {
  const slots = [1, 1, 1];
  for (let level = 2; level <= draft.level; level += 1) slots.push(level);
  const growth = Object.entries(validGrowth(draft.growth, draft.level, spec));
  const expanded = growth.find(([, name]) => name === '확장 주문책');
  if (expanded) slots.push(Number(expanded[0]));
  return slots.sort((a, b) => b - a);
}

function fitsSpellbook(spells, slots) {
  return spells.map((spell) => spell.level).sort((a, b) => b - a)
    .every((level, index) => level <= (slots[index] ?? 0));
}

function spellsFor(draft, spec, chapters) {
  const all = spellList(chapters, spec.id).filter((spell) => spell.level <= draft.level)
    .map((spell) => ({ ...spell, free: spell.level === 0 ||
      (spec.id === 'wizard' && draft.race === '엘프' && spell.name === '마법 감지') }));
  const free = all.filter((spell) => spell.free);
  const available = all.filter((spell) => !spell.free);
  const slots = spec.id === 'wizard' ? spellbookSlots(draft, spec) : [];
  const known = spec.id === 'wizard' ? [] : available;
  if (spec.id === 'wizard') {
    for (const name of new Set(draft.spellbook ?? [])) {
      const spell = available.find((entry) => entry.name === name);
      if (spell && fitsSpellbook([...known, spell], slots)) known.push(spell);
    }
  }
  const budget = draft.level + 1;
  let used = 0;
  const prepared = [];
  for (const name of new Set(draft.prepared ?? [])) {
    const spell = known.find((entry) => entry.name === name);
    if (!spell || used + spell.level > budget) continue;
    prepared.push(spell);
    used += spell.level;
  }
  return { available, free, known, prepared, slots, budget, used };
}

function spellCheckbox(spell, kind, checked, disabled, chapters) {
  return `<div class="move-option">
    <label class="choice"><input type="checkbox" data-spell="${kind}" value="${escape(spell.name)}"
    ${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}><span><strong>${escape(spell.name)}</strong><small>${spell.level}레벨</small></span></label>
    <details><summary>효과 보기</summary><p>${inline(spell.description, chapters)}</p></details></div>`;
}

function preparationChoices({ known, prepared, used, budget }, chapters) {
  return known.map((spell) => {
    const checked = prepared.includes(spell);
    return spellCheckbox(spell, 'prepare', checked, !checked && used + spell.level > budget, chapters);
  }).join('');
}

function wizardSpellbook(draft, spec, chapters) {
  const spells = spellsFor(draft, spec, chapters);
  const { available, free, known, slots, used, budget } = spells;
  const levels = [...new Set(available.map((spell) => spell.level))];
  return `<section class="panel" id="wizard-spellbook" aria-labelledby="wizard-spellbook-title" tabindex="-1">
    <div class="detail-heading"><h2 id="wizard-spellbook-title">마법서</h2>
      <span class="tag">일반 주문 ${known.length} / ${slots.length}개 기록</span></div>
    <p class="hint">1레벨에는 주문 3개를 기록합니다. 레벨이 오를 때마다 그 레벨 이하의 주문을 하나씩 더 고를 수 있습니다.</p>
    <p class="hint">자동 기록·준비되는 소마법 · ${free.map((spell) => escape(spell.name)).join(', ')}</p>
    ${levels.map((level) => `<fieldset class="choice-set">
      <legend>마법서에 기록할 ${level}레벨 주문</legend>
      <div class="choices">${available.filter((spell) => spell.level === level).map((spell) => {
        const checked = known.includes(spell);
        return spellCheckbox(spell, 'learn', checked, !checked && !fitsSpellbook([...known, spell], slots), chapters);
      }).join('')}</div>
    </fieldset>`).join('')}
    <fieldset class="choice-set">
      <legend>준비 주문 · ${used} / ${budget}레벨</legend>
      ${known.length ? `<div class="choices">${preparationChoices(spells, chapters)}</div>`
        : '<p class="hint">위에서 마법서에 주문을 기록하면 여기에서 준비할 수 있습니다.</p>'}
    </fieldset>
    <p class="hint">확장 주문책을 고르면 해당 레벨의 기록 칸이 하나 더 생깁니다. 준비 시 주문 레벨을 조정하는 성장 효과는 메모에 기록할 수 있습니다.</p>
  </section>`;
}

function clericSpells(draft, spec, chapters) {
  const spells = spellsFor(draft, spec, chapters);
  const { free, used, budget } = spells;
  return `<section class="panel"><h2>주문</h2>
    <p class="hint">무료 주문 · ${free.map((spell) => escape(spell.name)).join(', ')}</p>
    <details class="inline-details"><summary>준비 주문 · ${used} / ${budget}레벨</summary>
      <div class="choices">${preparationChoices(spells, chapters)}</div>
    </details>
    <p class="hint">성장 액션으로 얻는 추가 주문이나 주문 레벨 조정은 직업 선택 메모에 기록할 수 있습니다.</p></section>`;
}

export function sharedCharacter(draft, spec, chapters) {
  const stats = characterStats(draft, spec);
  const race = spec.races.find((entry) => entry.name === draft.race && entry.description);
  const active = activeGrowth(validGrowth(draft.growth, draft.level, spec), spec);
  const listed = [...commonActions(chapters), ...spec.moves, ...(race ? [race] : []), ...active.values()];
  const { free, prepared } = spellsFor(draft, spec, chapters);
  if (spec.id === 'wizard' || spec.id === 'cleric') {
    const ability = spec.id === 'wizard' ? 'INT' : 'WIS';
    for (const spell of [...free, ...prepared]) {
      listed.push({ ...spell, label: spell.name + ' · ' + ability });
    }
  }
  if (active.has('혼혈')) {
    const other = spec.races.find((entry) => entry.name !== draft.race && entry.description);
    if (other) listed.push(other);
  }
  if (spec.id === 'bard') {
    for (const chosen of Object.values(draft.borrowed ?? {})) {
      if (active.has(chosen.grant) && typeof chosen.name === 'string') listed.push(chosen);
    }
  }
  const unique = new Map(listed.map((action) => [action.name, profileAction(action)]));
  const currentHp = draft.currentHp === '' ? stats.hp : Math.max(0, Math.min(stats.hp, Number(draft.currentHp) || 0));
  return {
    sheetId: draft.id,
    name: draft.name?.trim().slice(0, 40) || '이름 없는 캐릭터',
    classId: spec.id, className: spec.name, race: draft.race,
    level: draft.level, hp: stats.hp, currentHp, damage: spec.damage, growthDamage: stats.growthDamage,
    scores: stats.scores, avatar: draft.avatar || '',
    actions: [...unique.values()],
    heroes: spec.heroes.filter((hero) => hero.level <= draft.level),
  };
}

async function processAvatar(file) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 8_000_000) {
    throw new Error('8MB 이하의 PNG, JPG, WebP 또는 GIF를 선택하세요.');
  }
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new Error('이미지를 읽지 못했습니다.');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const crop = Math.min(image.width, image.height);
  for (const dimension of [160, 128, 96]) {
    canvas.width = canvas.height = dimension;
    context.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, dimension, dimension);
    const encoded = canvas.toDataURL('image/webp', .78);
    if (encoded.length <= 24000 && avatarPattern.test(encoded)) {
      image.close();
      return encoded;
    }
  }
  image.close();
  throw new Error('이미지 크기를 줄일 수 없습니다. 다른 파일을 선택하세요.');
}

function choices(name, values, selected, limit) {
  return `<div class="choices">${values.map((value) => {
    const checked = selected.includes(value);
    return `<label class="choice"><input type="checkbox" data-choice="${escape(name)}" data-limit="${limit}"
      value="${escape(value)}"${checked ? ' checked' : ''}${!checked && selected.length >= limit && limit > 1 ? ' disabled' : ''}><span>${escape(value)}</span></label>`;
  }).join('')}</div>`;
}

function buildSkillList(draft, spec, chapters) {
  const selected = Object.entries(draft.growth);
  const resolved = activeGrowth(draft.growth, spec);
  const group = (minimum) => spec.growth.filter((move) => move.min === minimum).map((move) => {
    const held = selected.find(([, id]) => id === move.id);
    const enabled = held || chooseGrowth(draft.growth, draft.level, spec, move);
    const explanation = (held ? `${held[0]}레벨${resolved.has(move.id) ? '' : ' · 대체됨'}` :
      move.only ? '2레벨 슬롯' : move.track) ?? '';
    return `<div class="move-option">
      <label class="choice"><input type="checkbox" data-skill value="${escape(move.id)}"${held ? ' checked' : ''}${enabled ? '' : ' disabled'}>
        <span><strong>${escape(move.name)}</strong><small>${escape(explanation)}${move.prerequisite ? ' · ' + escape(move.condition + ' ' + move.prerequisite) : ''}</small></span>
      </label><details><summary>규칙 보기</summary><p>${inline(move.description, chapters)}</p></details>
    </div>`;
  }).join('');
  return `<p class="hint">성장 액션 ${selected.length} / ${draft.level - 1}개 선택. 체크하면 조건을 만족하는 첫 레벨 칸에 넣습니다.</p>
    ${draft.level < 2 ? '<p class="notice">레벨 2부터 성장 액션을 고를 수 있습니다.</p>' : ''}
    <details class="inline-details" ${draft.level >= 2 ? 'open' : ''}><summary>레벨 2~5 성장 액션</summary><div class="choices">${group(2)}</div></details>
    <details class="inline-details" ${draft.level >= 6 ? 'open' : ''}><summary>레벨 6~10 성장 액션</summary><div class="choices">${group(6)}</div></details>`;
}

function bardInputs(draft, spec, classes) {
  const active = activeGrowth(draft.growth, spec);
  return [...active.values()].filter((move) => move.name.startsWith('다중직업')).map((grant) => {
    const catalog = Object.values(classes).filter((entry) => entry.id !== spec.id)
      .flatMap((entry) => entry.growth
        .filter((move) => (move.min === 2 || grant.min === 6) && !move.only && !move.prerequisite
          && !/동물 동료|전용 무기|변신|사명|주문책|주문|신성 마법|독|신앙|욕망/.test(move.description + move.name))
        .map((move) => ({ ...move, token: entry.id + ':' + move.id, className: entry.name })));
    return `<label class="field">${escape(grant.name)}
      <select data-borrowed="${escape(grant.name)}">${option('', '다른 직업 액션 선택', draft.borrowed?.[grant.name]?.token ?? '')}
        ${catalog.map((move) => option(JSON.stringify({ ...move, grant: grant.name }), `${move.className} · ${move.name}`,
          catalog.some((entry) => entry.token === draft.borrowed?.[grant.name]?.token) && move.token === draft.borrowed[grant.name].token
            ? JSON.stringify({ ...move, grant: grant.name }) : null)).join('')}
      </select><small class="hint">독립적으로 쓸 수 있는 액션인지 GM과 확인하세요.</small></label>`;
  }).join('');
}

function sheetPreview(draft, spec, chapters) {
  const stats = characterStats(draft, spec);
  const shared = sharedCharacter(draft, spec, chapters);
  return `<section class="panel">
    <div class="profile-line">${avatarMarkup(draft.avatar, draft.name)}<div><p class="eyebrow">캐릭터 미리보기</p><h2>${escape(shared.name)}</h2></div></div>
    <p class="hint">${escape(spec.name)} · ${draft.level}레벨 · ${escape(draft.race)}</p>
    <div class="stat-row"><div><strong>${shared.currentHp}/${stats.hp}</strong><small>현재 / 최대 HP</small></div>
      <div><strong>${spec.damage}${stats.growthDamage ? '+' + stats.growthDamage : ''}</strong><small>기본 피해</small></div>
      <div><strong>${stats.load}</strong><small>적재 한도</small></div></div>
    <details class="inline-details"><summary>공통·직업·성장 액션 ${shared.actions.length}개</summary>
      ${shared.actions.map((move) => actionCard({ ...move, label: move.name + (move.ability ? ' · ' + move.ability : ''), extra: [] }, chapters)).join('')}
    </details>
    <details class="inline-details" open><summary>영웅 특성</summary>
      ${shared.heroes.length ? `<ul class="sheet-list">${shared.heroes.map((hero) => `<li><strong>${hero.level}레벨</strong> ${escape(hero.text)}</li>`).join('')}</ul>` : '<p class="hint">3레벨부터 자동으로 해금됩니다.</p>'}
    </details>
  </section>`;
}

export function renderCharacter(root, chapters, classes, id) {
  let saved = savedCharacters().filter((item) => classes[item.classId]);
  let draft = structuredClone(saved.find((item) => item.id === id) ?? newSheet(classes.fighter));
  let status = '';

  function render(focusTarget) {
    const spec = classes[draft.classId];
    const stats = characterStats(draft, spec);
    const alignments = spec.gear.find((entry) => entry.name === '성향')?.description
      .split(' / ').map((entry) => entry.split(':')[0]) ?? [];
    root.innerHTML = `<div data-detail-scope="character"><div class="editor-head">
      <div class="detail-heading"><h1>캐릭터 시트</h1>${detailButtons()}</div>
      <p class="lead">직업과 레벨을 고르고 필요한 액션을 체크하세요. 완성한 시트는 이 브라우저에 저장됩니다.</p>
      <div class="toolbar">
        <label class="field">저장된 시트<select data-sheet>${option('', '새 캐릭터', saved.some((item) => item.id === draft.id) ? draft.id : '')}
          ${saved.map((item) => option(item.id, `${item.name || '이름 없는 캐릭터'} · ${classes[item.classId].name} ${item.level}레벨`, draft.id)).join('')}
        </select></label>
        <button class="button secondary" type="button" data-new>새 시트</button>
        ${spec.id === 'wizard' ? '<button class="button secondary" type="button" data-jump-spellbook aria-controls="wizard-spellbook">마법서 선택</button>' : ''}
        <button class="button" type="button" data-save>시트 저장</button>
      </div><p id="sheet-status" class="status" role="status">${escape(status)}</p>
    </div>
    <div class="editor"><div class="editor-main">
      <section class="panel">
        <h2>캐릭터 설정</h2><div class="form-grid">
          <label class="field">이름<input data-field="name" maxlength="40" value="${escape(draft.name)}"></label>
          <label class="field">직업<select data-field="classId">${Object.values(classes).map((value) => option(value.id, value.name, spec.id)).join('')}</select></label>
          <label class="field">레벨<select data-field="level">${Array.from({ length: 10 }, (_, i) => option(i + 1, i + 1 + '레벨', draft.level)).join('')}</select></label>
          <label class="field">종족<select data-field="race">${spec.races.map(({ name }) => option(name, name, draft.race)).join('')}</select></label>
          <label class="field">외모와 성격<input data-field="appearance" maxlength="120" value="${escape(draft.appearance)}"></label>
          <label class="field">성향<select data-field="alignment">${option('', '성향 선택', draft.alignment)}${alignments.map((name) => option(name, name, draft.alignment)).join('')}</select></label>
          <label class="field">현재 HP<input type="number" data-field="currentHp" min="0" max="${stats.hp}" placeholder="${stats.hp}" value="${escape(draft.currentHp)}"></label>
          <label class="field">경험치<input type="number" data-field="xp" min="0" max="999" value="${escape(draft.xp)}"></label>
          <label class="field full">개인 목표<input data-field="goal" maxlength="150" value="${escape(draft.goal)}"></label>
          <div class="full"><div class="profile-line">
            ${avatarMarkup(draft.avatar, draft.name)}<label class="field">프로필 이미지
            <input type="file" data-avatar accept="image/png,image/jpeg,image/webp,image/gif"></label>
            ${draft.avatar ? '<button class="button secondary" data-remove-avatar>삭제</button>' : ''}
          </div><small class="hint">이미지는 정사각형 미리보기로 변환됩니다. 파티에 시트를 공유할 때 함께 표시됩니다.</small></div>
        </div>
      </section>
      ${spec.id === 'wizard' ? wizardSpellbook(draft, spec, chapters) : ''}
      <section class="panel">
        <h2>능력치</h2><p class="hint">시작 점수 6개를 하나씩 배정합니다. 이미 사용 중인 점수를 고르면 두 능력치가 서로 바뀝니다.</p>
        <div class="scores">${abilityKeys.map((name) => `<label class="field">${abilities[name]} ${name}
          <select data-score="${name}">${array.map((score) => option(score, score, draft.base[name])).join('')}</select>
          <small>원점수 ${stats.scores[name]} · 수정치 ${sign(modifier(stats.scores[name]))}</small></label>`).join('')}</div>
        ${draft.level > 1 ? `<details class="inline-details"><summary>레벨별 능력치 상승</summary>
        <div class="scores">${Array.from({ length: draft.level - 1 }, (_, idx) => idx + 2).map((slot) =>
          `<label class="field">${slot}레벨<select data-increase="${slot}">${option('', '선택 안 함', draft.increases[slot] ?? '')}
          ${abilityKeys.map((key) => option(key, abilities[key] + ' +1', draft.increases[slot])).join('')}</select></label>`
        ).join('')}</div></details>` : ''}
      </section>
      <section class="panel"><h2>액션 선택</h2>
        <details class="inline-details"><summary>자동으로 받는 기본·종족 액션</summary>
          ${spec.moves.concat(spec.races.filter((race) => race.name === draft.race && race.description)).map((move) => actionCard(move, chapters)).join('')}
        </details>${buildSkillList(draft, spec, chapters)}${spec.id === 'bard' ? bardInputs(draft, spec, classes) : ''}
      </section>${spec.id === 'cleric' ? clericSpells(draft, spec, chapters) : ''}
      <section class="panel">
        <h2>장비와 인연</h2>
        <details class="inline-details"><summary>${spec.name} 시작 장비 규칙</summary>
          ${spec.gear.map((entry) => actionCard(entry, chapters)).join('')}
        </details>
        ${gearOptions[spec.id].map(([title, count, ...values]) => `<fieldset class="choice-set"><legend>${title} · ${count}개</legend>${choices(title, values, draft.gear[title] || [], count)}</fieldset>`).join('')}
        <fieldset class="choice-set"><legend>관계 성향 · 2개</legend>${choices('relation', relations, draft.relation, 2)}</fieldset>
        <label class="field">${classNotes[spec.id]} 및 메모<textarea data-field="notes" rows="3" maxlength="1800">${escape(draft.notes)}</textarea></label>
      </section>
    </div><aside class="editor-side" id="sheet-preview">${sheetPreview(draft, spec, chapters)}</aside></div></div>`;
    restoreDetails(root.querySelector('[data-detail-scope]'));
    if (focusTarget) {
      const element = [...root.querySelectorAll(focusTarget.selector)].find((target) => target.value === focusTarget.value);
      element?.focus({ preventScroll: true });
    }
  }

  function preserve(target, selector) {
    const expanded = [...root.querySelectorAll('.inline-details')].map((node) => node.open);
    const optionDetails = () => [...root.querySelectorAll('.move-option details')].map((detail) => {
      const input = detail.closest('.move-option').querySelector('input');
      return [`${input.dataset.spell ?? 'skill'}:${input.value}`, detail];
    });
    const openOptions = new Map(optionDetails().map(([key, detail]) => [key, detail.open]));
    render({ selector, value: target.value });
    [...root.querySelectorAll('.inline-details')].forEach((node, i) => {
      if (expanded[i] !== undefined && !selector.includes('field="level"')) node.open = expanded[i];
    });
    for (const [key, detail] of optionDetails()) {
      if (openOptions.has(key)) detail.open = openOptions.get(key);
    }
  }

  root.oninput = (event) => {
    const target = event.target;
    if (!target.matches('input[data-field], textarea[data-field]')) return;
    draft[target.dataset.field] = target.value;
    if (['name', 'currentHp'].includes(target.dataset.field)) {
      const preview = root.querySelector('#sheet-preview');
      preview.innerHTML = sheetPreview(draft, classes[draft.classId], chapters);
      restoreDetails(preview.closest('[data-detail-scope]'), preview);
    }
  };
  root.onchange = async ({ target }) => {
    status = '';
    if (target.matches('[data-sheet]')) {
      const stored = saved.find((item) => item.id === target.value);
      draft = stored ? structuredClone(stored) : newSheet(classes.fighter);
      return render();
    }
    if (target.matches('[data-avatar]')) {
      const editing = draft;
      try {
        const file = target.files[0];
        if (!file) return;
        const avatar = await processAvatar(file);
        if (draft !== editing || !target.isConnected) return;
        draft.avatar = avatar;
        status = '프로필 이미지를 적용했습니다. 시트를 저장하면 유지됩니다.';
      } catch (error) {
        if (draft !== editing || !target.isConnected) return;
        status = error.message;
      }
      return render();
    }
    if (target.dataset.field === 'classId') {
      const next = newSheet(classes[target.value]);
      draft = { ...draft, ...Object.fromEntries(['classId', 'race', 'base', 'growth', 'increases', 'gear', 'alignment', 'currentHp'].map((key) => [key, next[key]])), borrowed: {}, spellbook: [], prepared: [] };
      status = '새 직업의 기본 설정을 적용했습니다.';
      return render({ selector: '[data-field="classId"]', value: target.value });
    }
    if (target.dataset.field === 'level') {
      draft.level = Number(target.value);
      draft.growth = validGrowth(draft.growth, draft.level, classes[draft.classId]);
      draft.increases = Object.fromEntries(Object.entries(draft.increases).filter(([slot]) => Number(slot) <= draft.level));
      return preserve(target, '[data-field="level"]');
    }
    if (target.matches('select[data-field]')) draft[target.dataset.field] = target.value;
    if (target.dataset.score) {
      const key = target.dataset.score;
      const value = Number(target.value);
      const former = abilityKeys.find((name) => draft.base[name] === value);
      [draft.base[former], draft.base[key]] = [draft.base[key], value];
      return preserve(target, `[data-score="${key}"]`);
    }
    if (target.dataset.increase) {
      draft.increases[target.dataset.increase] = target.value;
      return preserve(target, `[data-increase="${target.dataset.increase}"]`);
    }
    if (target.matches('[data-skill]')) {
      const spec = classes[draft.classId];
      if (target.checked) {
        const move = spec.growth.find((entry) => entry.id === target.value);
        draft.growth = chooseGrowth(draft.growth, draft.level, spec, move) ?? draft.growth;
      } else {
        const remaining = Object.fromEntries(Object.entries(draft.growth).filter(([, id]) => id !== target.value));
        draft.growth = validGrowth(remaining, draft.level, spec);
        if (Object.keys(remaining).length !== Object.keys(draft.growth).length) status = '선행 조건이 사라진 액션도 선택 해제했습니다.';
      }
      return preserve(target, '[data-skill]');
    }
    if (target.dataset.borrowed) {
      draft.borrowed ??= {};
      const existing = Object.values(draft.borrowed);
      const selection = target.value ? JSON.parse(target.value) : null;
      if (!selection) delete draft.borrowed[target.dataset.borrowed];
      else if (!existing.some((move) => move.token === selection.token && move.grant !== selection.grant)) {
        draft.borrowed[target.dataset.borrowed] = selection;
      } else status = '같은 다중직업 액션은 한 번만 고를 수 있습니다.';
      return preserve(target, '[data-borrowed]');
    }
    if (target.dataset.spell) {
      const key = target.dataset.spell === 'learn' ? 'spellbook' : 'prepared';
      const spells = spellsFor(draft, classes[draft.classId], chapters);
      const selected = (key === 'spellbook' ? spells.known : spells.prepared).map((spell) => spell.name);
      draft[key] = target.checked ? [...selected, target.value] : selected.filter((name) => name !== target.value);
      if (key === 'spellbook' && !target.checked) draft.prepared = (draft.prepared ?? []).filter((name) => name !== target.value);
      return preserve(target, `[data-spell="${target.dataset.spell}"]`);
    }
    if (target.dataset.choice) {
      const name = target.dataset.choice;
      const current = name === 'relation' ? draft.relation : draft.gear[name] || [];
      const next = !target.checked ? current.filter((value) => value !== target.value) :
        Number(target.dataset.limit) === 1 ? [target.value] : [...current, target.value].slice(0, Number(target.dataset.limit));
      if (name === 'relation') draft.relation = next;
      else draft.gear[name] = next;
      return preserve(target, '[data-choice]');
    }
    if (target.matches('select[data-field]')) preserve(target, `[data-field="${target.dataset.field}"]`);
  };
  root.onclick = (event) => {
    if (event.target.closest('[data-jump-spellbook]')) {
      const book = root.querySelector('#wizard-spellbook');
      book.scrollIntoView({ block: 'start' });
      book.focus({ preventScroll: true });
    }
    if (event.target.closest('[data-new]')) {
      draft = newSheet(classes.fighter);
      status = '새 시트를 열었습니다.';
      render();
    }
    if (event.target.closest('[data-remove-avatar]')) {
      draft.avatar = '';
      render();
    }
    if (event.target.closest('[data-save]')) {
      try {
        if (draft.classId === 'wizard' || draft.classId === 'cleric') {
          const spells = spellsFor(draft, classes[draft.classId], chapters);
          if (draft.classId === 'wizard') draft.spellbook = spells.known.map((spell) => spell.name);
          draft.prepared = spells.prepared.map((spell) => spell.name);
        }
        const next = [structuredClone(draft), ...savedCharacters().filter((item) => item.id !== draft.id)];
        localStorage.setItem(storageKey, JSON.stringify(next));
        saved = next.filter((item) => classes[item.classId]);
        status = '이 브라우저에 시트를 저장했습니다.';
      } catch {
        status = '시트를 저장할 수 없습니다. 브라우저의 저장 공간을 확인하세요.';
      }
      const picker = root.querySelector('[data-sheet]');
      picker.innerHTML = option('', '새 캐릭터', draft.id) + saved.map((item) =>
        option(item.id, `${item.name || '이름 없는 캐릭터'} · ${classes[item.classId].name} ${item.level}레벨`, draft.id)).join('');
      root.querySelector('#sheet-status').textContent = status;
    }
  };
  render();
  return () => { root.onclick = root.oninput = root.onchange = null; };
}
