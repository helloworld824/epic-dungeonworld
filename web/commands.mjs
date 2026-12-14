export const normalizeCode = (input) => input.trim().replace(/^#/, '').toUpperCase();
export const validCode = (input) => /^[A-Z]{4}$/.test(normalizeCode(input));

const rollExamples = ['/roll 2d6', '/roll 1d20', '/roll 1d8'];
const actionPrefix = '/action ';

export function commandSuggestions(input, actions, gmActions) {
  const value = input.trimStart().toLowerCase();
  if (!value.startsWith('/')) return [];
  if (value === '/' || (!value.includes(' ') && '/roll'.startsWith(value) && '/action'.startsWith(value))) {
    return [{ value: '/roll ', label: '/roll', note: '주사위 굴리기' }, { value: actionPrefix, label: '/action', note: '액션 쓰기' }];
  }
  if ('/roll'.startsWith(value) || value.startsWith('/roll ')) {
    const choices = rollExamples.filter((example) => example.startsWith(value));
    return choices.map((example) => ({ value: example, label: example, note: '주사위' }));
  }
  if ('/action'.startsWith(value) && value !== '/action') {
    return [{ value: actionPrefix, label: '/action', note: '액션 쓰기' }];
  }
  if (value === '/action' || value.startsWith(actionPrefix)) {
    const query = value.slice(actionPrefix.length).trim();
    return [
      ...actions.map(({ name }) => ({ name, note: '캐릭터 액션', value: actionPrefix + name })),
      ...gmActions.map(({ name }) => ({ name, note: 'GM 전용', value: actionPrefix + 'GM: ' + name })),
    ].filter((entry) => entry.value.toLowerCase().slice(actionPrefix.length).includes(query))
      .slice(0, 8).map(({ value, name, note }) => ({ value, label: name, note }));
  }
  return [];
}

export function readCommand(input, actions = [], gmActions = []) {
  const text = input.trim();
  if (!text) return { error: '메시지를 입력하세요.' };
  if (!text.startsWith('/')) return { kind: 'text', text };
  if (/^\/roll(?:\s|$)/i.test(text)) {
    const match = text.match(/^\/roll\s+(\d+)d(\d+)\s*([+-]\s*\d+)?$/i);
    if (!match) return { error: '형식은 /roll 2d6 또는 /roll 2d6+1처럼 입력하세요.' };
    const count = Number(match[1]);
    const faces = Number(match[2]);
    const bonus = Number(match[3]?.replace(/\s/g, '') ?? 0);
    if (count < 1 || count > 20 || faces < 2 || faces > 1000 || Math.abs(bonus) > 100) {
      return { error: '주사위는 1~20개, 면은 2~1000, 보정치는 -100~+100까지 가능합니다.' };
    }
    return { kind: 'roll', text: '', count, faces, bonus };
  }
  if (/^\/action(?:\s|$)/i.test(text)) {
    const argument = text.slice('/action'.length).trim();
    const privateName = argument.match(/^gm:\s*(.+)$/i)?.[1];
    const query = (privateName ?? argument).toLowerCase();
    if (!query) return { error: '액션 이름을 입력하거나 목록에서 선택하세요.' };
    const action = (privateName ? gmActions : actions).find((entry) => entry.name.toLowerCase() === query);
    const gmAction = privateName ? action : gmActions.find((entry) => entry.name.toLowerCase() === query);
    if (!privateName && action) return { kind: 'action', text: action.name };
    if (gmAction) return { kind: 'gm_action', text: gmAction.name };
    return { error: '현재 사용할 수 있는 액션 목록에서 이름을 선택하세요.' };
  }
  return { error: '사용 가능한 명령은 /roll과 /action입니다.' };
}
