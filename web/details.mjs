const preferences = new Map();
const storagePrefix = 'dungeon-world.details.';

export function detailButtons() {
  return `<div class="detail-controls" role="group" aria-label="상세 보기">
    <button class="button secondary" type="button" data-detail-mode="open">모두 펼치기</button>
    <button class="button secondary" type="button" data-detail-mode="close">모두 접기</button>
  </div>`;
}

function setDetails(content, open) {
  for (const detail of content.querySelectorAll('details')) detail.open = open;
}

export function restoreDetails(scope, content = scope) {
  const name = scope.dataset.detailScope;
  if (!preferences.has(name)) {
    let saved;
    try { saved = localStorage.getItem(storagePrefix + name); } catch {}
    preferences.set(name, saved === 'open' ? true : saved === 'close' ? false : undefined);
  }
  const open = preferences.get(name);
  if (typeof open === 'boolean') setDetails(content, open);
}

export function bindDetailButtons(root) {
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-detail-mode]');
    const scope = button?.closest('[data-detail-scope]');
    if (!scope) return;
    const mode = button.dataset.detailMode;
    const open = mode === 'open';
    const name = scope.dataset.detailScope;
    preferences.set(name, open);
    setDetails(scope, open);
    try { localStorage.setItem(storagePrefix + name, mode); } catch {}
  });
}
