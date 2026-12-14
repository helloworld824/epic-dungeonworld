import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRules } from '../scripts/build.mjs';
import {
  activeGrowth, characterStats, chooseGrowth, classRules, classSpecs, commonActions, spellList, startingScores, validGrowth,
} from '../web/rules.mjs';
import { sharedCharacter } from '../web/character.mjs';
import { commandSuggestions, readCommand, validCode } from '../web/commands.mjs';
import { inline } from '../web/guide.mjs';

const chapters = await loadRules();
const classes = Object.fromEntries(classSpecs.map((spec) => [spec.id, classRules(chapters, spec)]));

test('build only publishes nine classes, public GM materials, and the full common actions', () => {
  assert.equal(Object.keys(classes).length, 9);
  assert.equal(commonActions(chapters).length, 8);
  assert.match(commonActions(chapters).find((move) => move.name === '상황 파악').extra.join(' '), /누가 통제/);
  for (const chapter of Object.values(chapters)) assert.doesNotMatch(chapter.content, /화염술사|immolator/i);
  assert.doesNotMatch(chapters.gm.content, /잿빛 왕관|대표 GM 액션|악령 해방/);
  for (const spec of Object.values(classes)) {
    assert.equal(spec.heroes.length, 4);
    assert.ok(spec.races.length && spec.moves.length && spec.growth.length);
    for (const move of spec.growth.filter((entry) => entry.prerequisite)) {
      assert.ok(spec.growth.some((entry) => [entry.english, entry.name].includes(move.prerequisite)),
        `${spec.name}: ${move.prerequisite}`);
    }
  }
  assert.match(chapters.items.content, /I250/);
  assert.match(chapters.monsters.content, /M100/);
});

test('growth choices respect level, prerequisite, and replacement', () => {
  const spec = classes.fighter;
  const take = (name) => spec.growth.find((move) => move.name === name);
  assert.equal(chooseGrowth({}, 5, spec, take('피에 굶주림')), null);
  assert.equal(chooseGrowth({}, 6, spec, take('피에 굶주림')), null);
  const early = chooseGrowth({}, 2, spec, take('무자비'));
  assert.deepEqual(early, { 2: '무자비' });
  const advanced = chooseGrowth(early, 6, spec, take('피에 굶주림'));
  assert.deepEqual(advanced, { 2: '무자비', 6: '피에 굶주림' });
  assert.deepEqual([...activeGrowth(advanced, spec).keys()], ['피에 굶주림']);
  assert.deepEqual(validGrowth(advanced, 5, spec), early);
  assert.deepEqual(validGrowth({ 6: '피에 굶주림' }, 10, spec), {});
  const hybrid = classes.ranger.growth.find((move) => move.name === '혼혈');
  assert.equal(chooseGrowth({ 2: '위장' }, 6, classes.ranger, hybrid), null);
});

test('character summary calculates CON, damage and heroes and omits private notes', () => {
  const spec = classes.fighter;
  const draft = {
    name: '별', level: 7, race: '드워프', base: startingScores(spec), increases: { 2: 'CON' },
    growth: { 2: '무자비', 6: '피에 굶주림' }, currentHp: 9, notes: '개인 기록',
  };
  assert.equal(characterStats(draft, spec).hp, 38);
  const sheet = sharedCharacter(draft, spec, chapters);
  assert.equal(sheet.currentHp, 9);
  assert.equal(sheet.growthDamage, 6);
  assert.deepEqual(sheet.heroes.map((hero) => hero.level), [3, 5, 7]);
  assert.equal(sheet.actions.find((action) => action.name === '근접전').ability, 'STR');
  assert.ok(sheet.actions.some((action) => action.name === '피에 굶주림'));
  assert.ok(!sheet.actions.some((action) => action.name === '무자비'));
  assert.doesNotMatch(JSON.stringify(sheet), /개인 기록/);
});

test('room and chat inputs enforce code and dice formats and match available moves', () => {
  assert.ok(validCode(' #abCd '));
  assert.equal(validCode('ABC1'), false);
  assert.equal(validCode('ABCDE'), false);
  assert.deepEqual(readCommand('/roll 2d6 - 2'), { kind: 'roll', text: '', count: 2, faces: 6, bonus: -2 });
  assert.ok(readCommand('/roll 21d6').error);
  assert.ok(readCommand('/roll 1d1').error);
  const moves = [{ name: '근접전' }];
  const gm = [{ name: '전조' }];
  assert.deepEqual(readCommand('/action 근접전', moves, gm), { kind: 'action', text: '근접전' });
  assert.ok(readCommand('/action GM: 전조', moves, []).error);
  assert.equal(commandSuggestions('/action GM:', moves, gm)[0].value, '/action GM: 전조');
  assert.equal(commandSuggestions('/action ', moves, []).length, 1);
});

test('prepared spells appear in the shared action list with the correct ability', () => {
  const wizard = classes.wizard;
  const names = spellList(chapters, wizard.id);
  assert.equal(names.find((item) => item.name === '화염구').level, 3);
  const sheet = sharedCharacter({
    name: '길', race: '엘프', level: 1, base: startingScores(wizard), increases: {}, growth: {},
    spellbook: ['마법 화살', '경보'], prepared: ['마법 화살'], currentHp: '',
  }, wizard, chapters);
  assert.equal(sheet.actions.find((move) => move.name === '마법 화살').ability, 'INT');
  assert.ok(sheet.actions.some((move) => move.name === '마법 감지'));
  assert.ok(!sheet.actions.some((move) => move.name === '경보'));
});

test('wizard book honors acquisition levels and Expanded Spellbook, then enforces preparation budget', () => {
  const wizard = classes.wizard;
  const draft = {
    name: '길', race: '인간', level: 3, base: startingScores(wizard), increases: {}, currentHp: '',
    spellbook: ['마법 화살', '경보', '정령 접촉', '투명화', '시간을 보는 눈', '화염구'],
    prepared: ['화염구', '경보', '마법 화살'],
  };
  const names = (growth) => sharedCharacter({ ...draft, growth }, wizard, chapters).actions.map(({ name }) => name);
  assert.ok(!names({}).includes('화염구'));
  assert.ok(!names({ 2: '확장 주문책' }).includes('화염구'));
  const expanded = names({ 3: '확장 주문책' });
  assert.ok(expanded.includes('화염구'));
  assert.ok(expanded.includes('경보'));
  assert.ok(!expanded.includes('마법 화살'));
});

test('rule rendering escapes arbitrary chat and Markdown text', () => {
  assert.equal(inline('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.doesNotMatch(inline('[이상한 링크](javascript:alert(1))'), /<a/);
});
