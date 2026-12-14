export const sourceSpecs = [
  ['core', '기본 규칙', '01-core'],
  ['growth', '캐릭터 생성과 성장', '02-character-growth'],
  ['bonds', '인연·공명·환생', '03-bonds'],
  ['downtime', '정비·상점·구인·명성', '04-downtime'],
  ['spells', '사제·마법사 주문', '10-spells'],
  ['gm', 'GM 운영과 캠페인', '05-gm-campaign'],
  ['items', '상점 아이템', '06-items'],
  ['hirelings', '고용인', '07-hirelings'],
  ['monsters', '몬스터 도감', '08-monsters'],
  ['events', '무작위 사건', '09-events'],
  ['sheets', '기록지와 장비 참조', '11-sheets'],
  ['credits', '출처와 라이선스', '12-credits'],
];

export const abilities = { STR: '근력', DEX: '민첩', CON: '건강', INT: '지능', WIS: '지혜', CHA: '매력' };
export const abilityKeys = Object.keys(abilities);
export const array = [16, 15, 13, 12, 9, 8];

const classRows = [
  ['fighter', '전사', 'Fighter', ['STR','CON','DEX','WIS','CHA','INT'], '무기술과 전면 전투'],
  ['paladin', '성기사', 'Paladin', ['CHA','STR','CON','WIS','DEX','INT'], '신성한 사명과 보호'],
  ['thief', '도적', 'Thief', ['DEX','INT','CON','CHA','WIS','STR'], '잠입과 함정, 기습'],
  ['ranger', '레인저', 'Ranger', ['DEX','WIS','CON','STR','INT','CHA'], '추적과 동물 동료'],
  ['bard', '음유시인', 'Bard', ['CHA','DEX','CON','WIS','INT','STR'], '공연과 동료 지원'],
  ['cleric', '사제', 'Cleric', ['WIS','CON','STR','CHA','INT','DEX'], '신앙과 회복 주문'],
  ['wizard', '마법사', 'Wizard', ['INT','DEX','CON','WIS','CHA','STR'], '주문과 마법 의식'],
  ['druid', '드루이드', 'Druid', ['WIS','CON','DEX','INT','CHA','STR'], '변신과 자연 정령'],
  ['barbarian', '야만전사', 'Barbarian', ['STR','CON','DEX','WIS','CHA','INT'], '욕망과 강력한 행동'],
];

export const classSpecs = classRows.map(([id, name, english, order, role], i) => ({
  id, name, english, order, role, file: `class-${String(i + 1).padStart(2, '0')}-${id}`,
}));

export const commonNames = ['근접전', '사격', '위험 돌파', '방어', '지식 떠올리기', '상황 파악', '협상', '협력·방해'];
const raceNames = ['인간', '엘프', '드워프', '하플링'];

export function parseAction(line) {
  const match = line.match(/^- (?:\[([^\]]+)\] )?\*\*(.*?)\*\* — (.*)$/);
  if (!match) return null;
  const [, track, label, description] = match;
  const name = label.split(/ \(| \[| · /)[0];
  const [ , condition, prerequisite] = label.match(/\[(필요|대체): (.*?)\]/) ?? [];
  const english = label.match(/\(([^()]*)\)/)?.[1];
  return { name, label, description, track, condition, prerequisite, english, extra: [] };
}

export function commonActions(chapters) {
  const lines = chapters.core.content.split('\n');
  return commonNames.map((name) => {
    const index = lines.findIndex((line) => parseAction(line)?.name === name);
    if (index < 0) throw new Error(`공통 액션을 찾을 수 없습니다. ${name}`);
    const action = parseAction(lines[index]);
    if (name === '상황 파악') action.extra.push(lines[index + 1].slice(2));
    return action;
  });
}

export function spellList(chapters, id) {
  if (id !== 'wizard' && id !== 'cleric') return [];
  let belongs = false;
  let level = 0;
  const result = [];
  for (const line of chapters.spells.content.split('\n')) {
    if (line.startsWith('## ')) belongs = line.includes(id === 'wizard' ? '마법사 주문' : '사제 주문');
    if (!belongs) continue;
    if (line.startsWith('### ')) level = Number(line.match(/(\d+)레벨/)?.[1] ?? 0);
    const spell = parseAction(line);
    if (spell) result.push({ ...spell, level });
  }
  return result;
}

export function classRules(chapters, spec) {
  const lines = chapters[spec.id].content.split('\n');
  const data = { ...spec, moves: [], races: [], growth: [], heroes: [], gear: [] };
  const stats = lines.find((line) => line.startsWith('> HP'))?.match(/HP (?:기본 )?(\d+)\+CON.*?피해 (d\d+) \/ 적재 (\d+)/);
  if (!stats) throw new Error(`직업 수치를 찾을 수 없습니다. ${spec.name}`);
  [, data.hp, data.damage, data.load] = stats;
  data.hp = Number(data.hp);
  data.load = Number(data.load);
  let group = 'base';
  let last;
  for (const line of lines) {
    if (line.startsWith('### 성향')) group = 'gear';
    if (line.startsWith('### 특별 선택')) group = 'special';
    if (line.startsWith('### 레벨 2')) group = 'early';
    if (line.startsWith('### 레벨 6')) group = 'advanced';
    if (line.startsWith('## 영웅 특성')) group = 'hero';
    if (group === 'hero') {
      const hero = line.match(/^\|\s*(\d+)\s*\|\s*(.*?)\s*\|/);
      if (hero) data.heroes.push({ level: Number(hero[1]), text: hero[2] });
      continue;
    }
    const action = parseAction(line);
    if (!action) {
      if (group === 'base' && last && line.startsWith('- ')) last.extra.push(line.slice(2));
      continue;
    }
    if (group === 'gear') data.gear.push(action);
    if (group === 'base') {
      (raceNames.includes(action.name) ? data.races : data.moves).push(action);
      last = action;
    }
    if (['early', 'advanced', 'special'].includes(group)) {
      data.growth.push({ ...action, id: action.name, min: group === 'advanced' ? 6 : 2, only: group === 'special' ? 2 : null });
    }
  }
  if (spec.id === 'barbarian') data.races = raceNames.map((name) => ({ name }));
  return data;
}

export function modifier(value) {
  if (value < 4) return -3;
  if (value < 6) return -2;
  if (value < 9) return -1;
  if (value < 13) return 0;
  if (value < 16) return 1;
  return value < 18 ? 2 : 3;
}

export function startingScores(spec) {
  return Object.fromEntries(spec.order.map((ability, i) => [ability, array[i]]));
}

export function activeGrowth(picks, rules) {
  const active = new Map();
  for (const [, id] of ordered(picks)) {
    const move = rules.growth.find((entry) => entry.id === id);
    if (!move) continue;
    if (move.condition === '대체') {
      const prior = findPrerequisite(active, move.prerequisite);
      if (prior) active.delete(prior.id);
    }
    active.set(id, move);
  }
  return active;
}

const ordered = (picks) => Object.entries(picks).sort(([a], [b]) => Number(a) - Number(b));
const findPrerequisite = (active, name) => [...active.values()].find((move) => move.name === name || move.english === name);

export function validGrowth(picks, level, rules) {
  const accepted = {};
  for (const [slot, id] of ordered(picks)) {
    const move = rules.growth.find((entry) => entry.id === id);
    if (!move || Number(slot) > level || Number(slot) < move.min || (move.only && Number(slot) !== move.only)) continue;
    if (Object.values(accepted).includes(id)) continue;
    const active = activeGrowth(accepted, rules);
    if (move.prerequisite && !findPrerequisite(active, move.prerequisite)) continue;
    accepted[slot] = id;
  }
  return accepted;
}

export function chooseGrowth(picks, level, rules, move) {
  for (let slot = move.min; slot <= level; slot += 1) {
    if (picks[slot] || (move.only && slot !== move.only)) continue;
    const choice = { ...picks, [slot]: move.id };
    const valid = validGrowth(choice, level, rules);
    if (Object.keys(valid).length === Object.keys(choice).length) return valid;
  }
  return null;
}

export function scoreTotals(base, increases, level) {
  const scores = { ...base };
  for (const [slot, name] of ordered(increases)) {
    if (Number(slot) >= 2 && Number(slot) <= level && Object.hasOwn(abilities, name)) {
      scores[name] = Math.min(18, scores[name] + 1);
    }
  }
  return scores;
}

export function characterStats(draft, spec) {
  const scores = scoreTotals(draft.base, draft.increases, draft.level);
  return {
    scores,
    hp: spec.hp + scores.CON + 2 * (draft.level - 1),
    growthDamage: 2 * Math.floor((draft.level - 1) / 2),
    load: spec.load + modifier(scores.STR),
  };
}
