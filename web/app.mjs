import { classRules, classSpecs } from './rules.mjs';
import { renderGuide } from './guide.mjs';
import { renderCharacter } from './character.mjs';
import { renderParty } from './party.mjs';
import { bindDetailButtons } from './details.mjs';

const root = document.querySelector('#app');
const main = document.querySelector('main');
bindDetailButtons(root);

async function readJson(file) {
  const result = await fetch(new URL(file, import.meta.url));
  if (!result.ok) throw new Error(file);
  return result.json();
}

let cleanup;
let revision = 0;
try {
  const [chapters, config] = await Promise.all([readJson('rules.json'), readJson('config.json').catch(() => ({}))]);
  const classes = Object.fromEntries(classSpecs.map((spec) => [spec.id, classRules(chapters, spec)]));

  async function route({ navigate = false } = {}) {
    const current = ++revision;
    cleanup?.();
    cleanup = null;
    const [segment, detail] = location.hash.slice(1).split('/');
    const tab = ['guide', 'character', 'party'].includes(segment) ? segment : 'guide';
    for (const link of document.querySelectorAll('[data-tab]')) {
      if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (tab === 'guide') renderGuide(root, chapters, detail);
    if (tab === 'character') cleanup = renderCharacter(root, chapters, classes, detail);
    if (tab === 'party') cleanup = renderParty(root, { config, classes, chapters, detail });
    if (navigate && current === revision) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
  }

  window.addEventListener('hashchange', () => route({ navigate: true }));
  document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    main.focus();
  });
  await route();
} catch (error) {
  console.error(error);
  root.innerHTML = '<p role="alert">룰북을 불러오지 못했습니다. 사이트를 다시 열거나 배포 상태를 확인해 주세요.</p>';
}
