import { escape, inline } from './guide.mjs';
import { avatarMarkup, savedCharacters, sharedCharacter } from './character.mjs';
import { abilityKeys, modifier } from './rules.mjs';
import { commandSuggestions, normalizeCode, readCommand, validCode } from './commands.mjs';

const messagesFor = {
  auth: '게스트 연결을 다시 시도해 주세요.', input: '입력값을 확인해 주세요.',
  limit: '요청이 많습니다. 잠시 후 다시 시도해 주세요.', room: '해당 코드의 활성 룸을 찾을 수 없습니다.',
  full: '이 파티 룸의 참가 인원이 가득 찼습니다.', forbidden: '이 룸 또는 기능에 접근할 권한이 없습니다.',
  member: '파티원을 다시 선택해 주세요.', action: '공유된 시트나 GM 목록에서 액션을 선택해 주세요.',
  conflict: '다른 참가자가 메모를 먼저 저장했습니다. 최신 메모를 불러온 뒤 다시 저장하세요.',
  busy: '룸 코드를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.', dice: '주사위 범위를 확인해 주세요.',
};
const wait = (promise) => promise.then(({ data, error }) => {
  if (error) throw error;
  if (data?.error) throw new Error(messagesFor[data.error] ?? '요청을 처리할 수 없습니다.');
  return data;
});
const time = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit' });
let sdk;
let connected;
let guestSession;

async function client(config) {
  if (!sdk) {
    sdk = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.100.0/dist/umd/supabase.js';
      script.onload = () => globalThis.supabase?.createClient ? resolve(globalThis.supabase) : reject(new Error('채팅 연결 모듈을 불러오지 못했습니다.'));
      script.onerror = () => reject(new Error('채팅 연결 모듈을 불러오지 못했습니다.'));
      document.head.append(script);
    }).catch((error) => {
      sdk = undefined;
      throw error;
    });
  }
  if (!connected) {
    const { createClient } = await sdk;
    connected ??= createClient(config.url, config.key, {
      auth: { persistSession: true, storageKey: 'dungeon-world.supabase.v1', detectSessionInUrl: false },
    });
  }
  return connected;
}

async function guest(db) {
  if (!guestSession) {
    guestSession = (async () => {
      const { session } = await wait(db.auth.getSession());
      if (session) return session.user;
      const { user } = await wait(db.auth.signInAnonymously());
      if (!user) throw new Error(messagesFor.auth);
      return user;
    })().finally(() => { guestSession = undefined; });
  }
  return guestSession;
}

function textHint(node, value, error = false) {
  node.textContent = value;
  node.classList.toggle('error', error);
}

const messageOrder = (a, b) => Number(a.id) - Number(b.id);
const roleName = (role) => role === 'gm' ? 'GM' : '플레이어';
const roomTitle = (title) => `<div class="room-head"><h1>${escape(title)}</h1></div>`;

function rollMarkup(roll) {
  if (!Array.isArray(roll?.dice)) return '';
  const bonus = Number(roll.bonus) || 0;
  const dice = roll.dice.map(Number).join(', ');
  return `<div class="roll-result"><strong>${escape(roll.sum)}</strong>
    <span>주사위 ${dice}${bonus ? ' · 보정 ' + (bonus > 0 ? '+' : '') + bonus : ''}</span></div>`;
}

function messageMarkup(message, chapters) {
  const at = new Date(message.created_at);
  const privateLabel = message.visibility === 'gm' ? ' <span class="tag">GM 전용</span>' : '';
  const heading = `<strong>${escape(message.nickname)}</strong>${privateLabel}<time datetime="${escape(message.created_at)}">${Number.isNaN(at.getTime()) ? '' : time.format(at)}</time>`;
  const detail = message.detail ?? {};
  let body = `<p>${escape(message.content)}</p>`;
  if (message.kind === 'roll') body = `<p><strong>굴림 ${escape(message.content)}</strong></p>${rollMarkup(detail)}`;
  if (['action', 'gm_action'].includes(message.kind)) {
    body = `<p><strong>${escape(message.content)}</strong>${detail.ability ? ' · ' + escape(detail.ability) : ''}</p>
      ${rollMarkup(detail.roll)}
      ${detail.description ? `<details class="inline-details"><summary>액션 효과</summary><p>${inline(detail.description, chapters)}</p></details>` : ''}`;
  }
  return `<article class="message" data-message="${escape(message.id)}">${heading}${body}</article>`;
}

function partyMember(member, self) {
  const sheet = member.character;
  return `<details class="party-member">
    <summary><span>${escape(member.nickname)}${member.user_id === self ? ' (나)' : ''}</span>
      <span class="tag">${roleName(member.role)}</span></summary>
    ${sheet ? `<div class="profile-line">${avatarMarkup(sheet.avatar, sheet.name)}<div><strong>${escape(sheet.name)}</strong>
      <div class="hint">${escape(sheet.className)} · ${escape(sheet.level)}레벨 · ${escape(sheet.race)}</div></div></div>
      <p class="hint">HP ${escape(sheet.currentHp)} / ${escape(sheet.hp)} · 피해 ${escape(sheet.damage)}${Number(sheet.growthDamage) > 0 ? '+' + escape(sheet.growthDamage) : ''}</p>
      <dl class="party-scores">${abilityKeys.map((key) => `<div><dt>${key}</dt><dd>${escape(sheet.scores?.[key] ?? '–')}${Number.isInteger(sheet.scores?.[key]) ? ' (' + modifier(sheet.scores[key]) + ')' : ''}</dd></div>`).join('')}</dl>
      ${Array.isArray(sheet.actions) ? `<p class="hint">액션 · ${sheet.actions.map((move) => escape(move?.name)).join(', ')}</p>` : ''}
      ${Array.isArray(sheet.heroes) && sheet.heroes.length ? `<p class="hint">영웅 특성 · ${sheet.heroes.map((hero) => escape(hero?.text)).join(' / ')}</p>` : ''}`
      : '<p class="hint">공유된 캐릭터가 없습니다.</p>'}
    </details>`;
}

export function renderParty(root, { config, classes, chapters, detail }) {
  if (!config.url || !config.key) {
    root.innerHTML = `${roomTitle('파티 룸')}<div class="panel room-wait">
      <h2>실시간 연결 설정이 필요합니다</h2>
      <p>사이트의 Supabase 연결을 설정하면 룸을 만들거나 영문 4자리 코드로 참가할 수 있습니다.</p>
      <a class="button secondary" href="#character">캐릭터 시트 열기</a></div>`;
    return () => {};
  }

  let mounted = true;
  let db, room, user, me, role, channel, interval, expiry;
  let lastNote, gmActions = [], noteEdited = false, noteLoading = false;
  let members = [], messages = new Map();
  let suggestionList = [], selectedSuggestion = 0;
  let messageRequest, syncMessages, syncMembers, memberRefreshRequested = false;

  function status(text, error = false) {
    const node = root.querySelector('[data-room-status]');
    if (mounted && node) textHint(node, text, error);
  }

  function showLobby() {
    const prefill = detail && validCode(detail) ? normalizeCode(detail) : '';
    root.innerHTML = `${roomTitle('파티 룸')}
      <p class="lead">새 룸을 만들거나 받은 코드로 파티에 참가하세요. 룸은 생성 후 24시간 동안 열립니다.</p>
      <div class="room-grid">
        <form class="panel" data-lobby>
          <h2>파티에 접속</h2>
          <label class="field">닉네임<input name="nickname" maxlength="30" required autocomplete="nickname"></label>
          <label class="field">초대 코드<input class="code" name="code" placeholder="#ABCD" maxlength="5" value="${prefill ? '#' + escape(prefill) : ''}" autocomplete="off" spellcheck="false"></label>
          <div class="toolbar"><button class="button" type="submit" data-join>코드로 참가</button></div>
          <hr>
          <label class="field">새 룸 이름<input name="roomName" maxlength="60" placeholder="우리 파티"></label>
          <div class="toolbar"><button class="button secondary" type="submit" data-create>룸 만들기</button></div>
          <p class="status" data-room-status role="status"></p>
        </form>
        <section class="panel"><h2>내 룸</h2><p class="hint" data-sessions>이 브라우저에서 참가한 룸을 확인하는 중입니다.</p></section>
      </div>`;
    const form = root.querySelector('[data-lobby]');
    form.onsubmit = async (event) => {
      event.preventDefault();
      const create = event.submitter?.hasAttribute('data-create');
      const values = new FormData(form);
      const code = values.get('code').toString();
      const nickname = values.get('nickname').toString().trim();
      const name = values.get('roomName').toString().trim();
      if (!nickname || (create ? !name : !validCode(code))) {
        status(create ? '닉네임과 룸 이름을 입력하세요.' : '닉네임과 영문 4자리 코드를 확인하세요.', true);
        return;
      }
      form.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      status('룸에 연결하는 중입니다.');
      try {
        db = await client(config);
        user = await guest(db);
        if (!mounted) return;
        const entered = create
          ? await wait(db.rpc('dw_create_room', { p_name: name, p_nickname: nickname }))
          : await wait(db.rpc('dw_join_room', { p_code: normalizeCode(code), p_nickname: nickname }));
        if (mounted) await enterRoom(entered);
      } catch (error) {
        status(error.message || '룸에 연결할 수 없습니다.', true);
      } finally {
        form.querySelectorAll('button').forEach((button) => { button.disabled = false; });
      }
    };
    void listRooms();
  }

  async function listRooms() {
    const list = root.querySelector('[data-sessions]');
    try {
      db = await client(config);
      const auth = await wait(db.auth.getSession());
      user = auth.session?.user;
      if (!mounted || !list?.isConnected) return;
      if (!user) {
        list.textContent = '참가하면 이곳에서 룸을 다시 열 수 있습니다.';
        return;
      }
      const rooms = await wait(db.from('dw_rooms').select('id, code, name, expires_at').order('expires_at', { ascending: false }).limit(16));
      if (!mounted || !list.isConnected) return;
      if (rooms.length === 0) list.textContent = '참가한 활성 룸이 없습니다.';
      else {
        list.className = 'stack';
        list.replaceChildren(...rooms.map((entry) => {
          const button = document.createElement('button');
          button.className = 'button secondary';
          button.textContent = entry.name + ' · #' + entry.code;
          button.onclick = () => enterRoom(entry).catch((error) => status(error.message, true));
          return button;
        }));
        if (detail && validCode(detail)) {
          const current = rooms.find((entry) => entry.code === normalizeCode(detail));
          if (current && !room) await enterRoom(current);
        }
      }
    } catch {
      if (mounted && list?.isConnected) list.textContent = '룸 목록을 불러올 수 없습니다.';
    }
  }

  async function enterRoom(entry) {
    if (!mounted || room) return;
    room = entry;
    // The shareable hash contains only the four-letter invitation code.
    history.replaceState(null, '', '#party/' + entry.code);
    const safeCode = escape(entry.code);
    root.innerHTML = `${roomTitle(entry.name)}
      <p class="hint">룸 코드 <strong class="code">#${safeCode}</strong> · ${escape(new Date(entry.expires_at).toLocaleString('ko-KR'))}까지</p>
      <div class="room-live-grid">
        <div class="stack">
          <section class="panel chat" aria-label="파티 채팅">
            <div class="chat-header"><h2>파티 채팅</h2><span class="hint" data-connection>연결 중</span></div>
            <div class="messages" role="log" aria-label="최근 메시지" tabindex="0"></div>
            <div>
              <div class="command-composer">
                <div data-suggestions class="suggestions" role="listbox" id="command-list" aria-label="명령 제안" hidden></div>
                <form data-composer>
                  <label class="field">메시지<input name="message" maxlength="1600" autocomplete="off" spellcheck="false" role="combobox"
                    aria-autocomplete="list" aria-controls="command-list" aria-expanded="false" placeholder="메시지 또는 /roll 2d6"></label>
                  <button class="button" type="submit">보내기</button>
                </form>
              </div>
              <p class="hint chat-hint"><code>/roll 2d6</code> · <code>/action 근접전</code> · 제안 선택은 클릭 또는 Tab</p>
              <p class="status" data-chat-status role="status"></p>
            </div>
          </section>
          <div data-private></div>
        </div>
        <div class="stack room-info">
          <section class="panel"><h2>룸 관리</h2>
            <div class="toolbar"><button class="button secondary" data-invite>초대 링크 복사</button>
              <button class="button text" data-lobby-return>룸 목록</button></div>
            <form data-share><label class="field">내 캐릭터 공유<select name="sheet">
              <option value="">공유 안 함</option>
              ${savedCharacters().filter((item) => classes[item.classId]).map((item) => `<option value="${escape(item.id)}">${escape(item.name || '이름 없는 캐릭터')} · ${escape(classes[item.classId].name)}</option>`).join('')}
              </select></label><div class="toolbar"><button class="button" type="submit">공유 적용</button></div></form>
            <p class="hint" data-shared-info>저장한 시트의 프로필과 액션이 참가자에게 공개됩니다.</p>
            <p class="status" data-room-status role="status"></p>
          </section>
          <section class="panel"><h2>파티원</h2><div data-members aria-live="polite"><p class="hint">참가자를 불러오는 중입니다.</p></div><div data-roles></div></section>
        </div>
      </div>`;
    bindRoom();
    try {
      await refreshMembers();
      if (mounted && room === entry) await refreshMessages();
    } catch (error) {
      if (mounted && room === entry) status(error.message || '룸을 불러오지 못했습니다.', true);
    }
    if (!mounted || room !== entry) return;
    subscribe(entry);
    expiry = setTimeout(() => {
      if (room === entry) {
        leaveRoom();
        status('이 룸의 이용 시간이 끝났습니다.', true);
      }
    }, Math.max(0, new Date(entry.expires_at) - Date.now()));
  }

  function subscribe(entry) {
    const filter = 'room_id=eq.' + entry.id;
    const connection = root.querySelector('[data-connection]');
    channel = db.channel('dw-room-' + entry.id + '-' + crypto.randomUUID())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dw_messages', filter }, ({ new: message }) => {
        if (mounted && room === entry) addMessage(message);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dw_members', filter }, () => {
        if (mounted && room === entry) void refreshMembers().catch(() => {});
      })
      .subscribe((result) => {
        if (!mounted || room !== entry) return;
        connection.textContent = result === 'SUBSCRIBED' ? '실시간 연결됨' : '연결 확인 중';
        if (result === 'SUBSCRIBED') void refreshMessages().catch(() => {});
      });
    interval = setInterval(() => {
      if (!mounted || room !== entry) return;
      void refreshMembers().then(() => refreshMessages()).catch(() => { connection.textContent = '연결 확인 중'; });
    }, 6000);
  }

  function clearRoom() {
    clearInterval(interval);
    clearTimeout(expiry);
    if (channel) void db.removeChannel(channel);
    channel = interval = expiry = null;
    room = me = role = lastNote = messageRequest = syncMessages = syncMembers = null;
    gmActions = [];
    members = [];
    messages = new Map();
    memberRefreshRequested = noteEdited = noteLoading = false;
  }

  function leaveRoom() {
    clearRoom();
    location.hash = 'party';
  }

  function addMessage(message) {
    if (message.visibility === 'gm' && role !== 'gm') return;
    if (messages.has(message.id)) return;
    messages.set(message.id, message);
    drawMessages();
  }

  function drawMessages() {
    const log = root.querySelector('.messages');
    if (!log) return;
    const current = log.querySelector('[data-message]');
    const pinned = !current || log.scrollHeight - log.scrollTop - log.clientHeight < 50;
    const open = new Set([...log.querySelectorAll('details[open]')].map((node) => node.closest('[data-message]').dataset.message));
    const ordered = [...messages.values()].sort(messageOrder);
    for (const entry of ordered.slice(0, -150)) messages.delete(entry.id);
    log.innerHTML = ordered.length
      ? ordered.slice(-150).map((entry) => messageMarkup(entry, chapters)).join('')
      : '<p class="hint">아직 메시지가 없습니다.</p>';
    for (const node of log.querySelectorAll('[data-message]')) {
      if (open.has(node.dataset.message)) {
        const disclosure = node.querySelector('details');
        if (disclosure) disclosure.open = true;
      }
    }
    if (pinned) log.scrollTop = log.scrollHeight;
  }

  async function refreshMessages() {
    if (syncMessages || !room) return syncMessages;
    const entry = room;
    syncMessages = (async () => {
      const recent = await wait(db.from('dw_messages').select('*').eq('room_id', entry.id).order('id', { ascending: false }).limit(100));
      if (!mounted || room !== entry) return;
      const size = messages.size;
      for (const message of recent) {
        if (message.visibility !== 'gm' || role === 'gm') messages.set(message.id, message);
      }
      if (messages.size !== size || !root.querySelector('.messages').childNodes.length) drawMessages();
    })().finally(() => { if (room === entry) syncMessages = null; });
    return syncMessages;
  }

  async function refreshMembers() {
    if (!room) return;
    if (syncMembers) {
      memberRefreshRequested = true;
      return syncMembers;
    }
    const entry = room;
    syncMembers = (async () => {
      const current = await wait(db.from('dw_members').select('user_id, nickname, role, character').eq('room_id', entry.id).order('nickname'));
      if (!mounted || room !== entry) return;
      const initial = !me;
      me = current.find((member) => member.user_id === user.id);
      if (!me) {
        leaveRoom();
        return;
      }
      const changed = JSON.stringify(current) !== JSON.stringify(members);
      members = current;
      if (initial && me.character?.sheetId) {
        const select = root.querySelector('[data-share] select');
        if ([...select.options].some(({ value }) => value === me.character.sheetId)) select.value = me.character.sheetId;
      }
      root.querySelector('[data-shared-info]').textContent = me.character
        ? `공유 중 · ${me.character.name}. 시트를 수정하면 다시 공유하세요.`
        : '저장한 시트의 프로필과 액션이 참가자에게 공개됩니다.';
      if (changed) {
        const list = root.querySelector('[data-members]');
        const open = [...list.querySelectorAll('details')].map((node) => node.open);
        list.innerHTML = members.map((member) => partyMember(member, user.id)).join('');
        [...list.querySelectorAll('details')].forEach((node, index) => { node.open = open[index] ?? false; });
      }
      if (role !== me.role) {
        role = me.role;
        gmActions = [];
        lastNote = null;
        noteEdited = false;
        for (const [id, message] of messages) if (message.visibility === 'gm' && role !== 'gm') messages.delete(id);
        drawMessages();
        drawPrivate();
        if (role === 'gm') {
          const options = await wait(db.rpc('dw_gm_actions', { p_room: entry.id }));
          if (mounted && room === entry && role === 'gm') {
            gmActions = Array.isArray(options) ? options : [];
            drawGmActions();
          }
        }
        if (mounted && room === entry) await loadNote();
      }
      if (changed && mounted && room === entry) drawRoles();
    })().finally(() => {
      if (room === entry) {
        syncMembers = null;
        if (memberRefreshRequested) {
          memberRefreshRequested = false;
          void refreshMembers().catch(() => {});
        }
      }
    });
    return syncMembers;
  }

  function drawRoles() {
    const roles = root.querySelector('[data-roles]');
    roles.innerHTML = role === 'gm' && members.length > 1 ? `<form data-transfer>
      <label class="field">GM 권한 넘기기<select name="member" required><option value="">플레이어 선택</option>
      ${members.filter((entry) => entry.role === 'player').map((entry) => `<option value="${escape(entry.user_id)}">${escape(entry.nickname)}</option>`).join('')}
      </select></label><div class="toolbar"><button class="button secondary">권한 넘기기</button></div></form>` : '';
    const form = roles.querySelector('form');
    if (!form) return;
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!form.elements.member.value) return;
      const target = members.find((entry) => entry.user_id === form.elements.member.value);
      if (!target || !window.confirm(`${target.nickname} 님에게 GM 권한과 시나리오 열람 권한을 넘길까요?`)) return;
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await wait(db.rpc('dw_assign_gm', { p_room: room.id, p_member: target.user_id }));
        await refreshMembers();
        status('GM 권한을 넘겼습니다.');
      } catch (error) {
        status(error.message, true);
      } finally {
        button.disabled = false;
      }
    };
  }

  function drawPrivate() {
    const container = root.querySelector('[data-private]');
    const title = role === 'gm' ? 'GM 전용 시나리오' : '플레이어 전용 메모';
    container.innerHTML = `<div class="stack">
      <section class="panel"><h2>${title}</h2>
        <p class="hint">${role === 'gm' ? '현재 룸의 GM만 열어보거나 수정할 수 있습니다.' : '이 룸의 플레이어들만 읽고 수정할 수 있습니다.'}</p>
        <form data-note><label class="field">${title}
          <textarea name="body" maxlength="18000" rows="5" disabled></textarea></label>
          <div class="toolbar"><button class="button" disabled>메모 저장</button><button type="button" class="button secondary" data-reload-note>최신 메모 불러오기</button></div>
          <p class="status" data-note-status role="status"></p>
        </form>
      </section>
      ${role === 'gm' ? '<section class="panel" data-gm-actions><h2>GM 전용 액션</h2><p class="hint">액션 목록을 불러오는 중입니다.</p></section>' : ''}
      </div>`;
    const form = container.querySelector('[data-note]');
    form.elements.body.oninput = () => { noteEdited = true; };
    form.querySelector('[data-reload-note]').onclick = () => {
      if (noteEdited && !window.confirm('저장하지 않은 메모를 버리고 최신 메모를 불러올까요?')) return;
      void loadNote();
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"], button:not([type])');
      const sent = form.elements.body.value;
      const noteStatus = form.querySelector('[data-note-status]');
      button.disabled = true;
      try {
        const saved = await wait(db.rpc('dw_save_note', {
          p_room: room.id, p_audience: role, p_body: sent, p_revision: lastNote?.revision ?? 0,
        }));
        if (!mounted || !form.isConnected) return;
        lastNote = saved;
        noteEdited = form.elements.body.value !== sent;
        textHint(noteStatus, '메모를 저장했습니다.');
      } catch (error) {
        if (mounted && form.isConnected) textHint(noteStatus, error.message, true);
      } finally {
        button.disabled = false;
      }
    };
  }

  async function loadNote() {
    if (!role || noteLoading) return;
    const form = root.querySelector('[data-note]');
    if (!form) return;
    const viewer = role;
    noteLoading = true;
    form.elements.body.disabled = true;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const note = await wait(db.from('dw_notes').select('body, revision').eq('room_id', room.id).eq('audience', role).maybeSingle());
      if (!mounted || !form.isConnected || role !== viewer) return;
      lastNote = note;
      form.elements.body.value = note?.body || '';
      noteEdited = false;
      textHint(form.querySelector('[data-note-status]'), '');
      button.disabled = false;
    } catch (error) {
      if (mounted && form.isConnected) textHint(form.querySelector('[data-note-status]'), error.message, true);
    } finally {
      noteLoading = false;
      form.elements.body.disabled = false;
    }
  }

  function drawGmActions() {
    const listing = root.querySelector('[data-gm-actions]');
    if (!listing) return;
    listing.innerHTML = `<h2>GM 전용 액션</h2><p class="hint">GM이 액션을 하면 기록은 GM 전용으로 남습니다.</p>
      <div class="action-grid">${gmActions.map((action) => `<details class="action">
        <summary><span class="action-summary-text">${escape(action.name)}</span></summary>
        <div class="action-body"><p>${escape(action.description)}</p>
        <button class="button secondary" data-gm-move="${escape(action.name)}">채팅에 입력</button></div></details>`).join('')}</div>`;
    listing.onclick = (event) => {
      const button = event.target.closest('[data-gm-move]');
      if (button) fillSuggestion({ value: '/action GM: ' + button.dataset.gmMove });
    };
  }

  function bindRoom() {
    root.querySelector('[data-lobby-return]').onclick = leaveRoom;
    root.querySelector('[data-invite]').onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href.split('#')[0] + '#party/' + room.code);
        status('초대 링크를 복사했습니다.');
      } catch {
        status('주소 표시줄의 링크나 화면의 룸 코드를 공유하세요.');
      }
    };
    const share = root.querySelector('[data-share]');
    share.onsubmit = async (event) => {
      event.preventDefault();
      const button = share.querySelector('button');
      const entry = room;
      const draft = savedCharacters().find((item) => item.id === share.elements.sheet.value);
      button.disabled = true;
      try {
        await wait(db.rpc('dw_share_character', {
          p_room: entry.id, p_sheet: draft ? sharedCharacter(draft, classes[draft.classId], chapters) : null,
        }));
        if (!mounted || room !== entry) return;
        await refreshMembers();
        status(draft ? '이 룸에 캐릭터 시트를 공유했습니다.' : '이 룸에서 캐릭터 공유를 해제했습니다.');
      } catch (error) {
        if (mounted && room === entry) status(error.message, true);
      } finally {
        button.disabled = false;
      }
    };

    const form = root.querySelector('[data-composer]');
    const input = form.elements.message;
    const suggestions = root.querySelector('[data-suggestions]');
    const report = form.closest('.chat').querySelector('[data-chat-status]');
    input.oninput = () => {
      selectedSuggestion = 0;
      textHint(report, '');
      showSuggestions();
    };
    form.onkeydown = (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (!suggestionList.length) return;
      if (event.key === 'Escape') {
        hideSuggestions();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        selectedSuggestion = (selectedSuggestion + (event.key === 'ArrowDown' ? 1 : -1) + suggestionList.length) % suggestionList.length;
        drawSuggestions();
      } else if (event.key === 'Tab' && !event.shiftKey) {
        const choice = suggestionList[selectedSuggestion];
        if (choice && choice.value !== input.value) {
          event.preventDefault();
          fillSuggestion(choice);
        } else hideSuggestions();
      } else if (event.key === 'Enter' && !event.shiftKey) {
        const command = readCommand(input.value, me?.character?.actions ?? [], gmActions);
        if (command.error && suggestionList[selectedSuggestion]) {
          event.preventDefault();
          fillSuggestion(suggestionList[selectedSuggestion]);
        }
      }
    };
    suggestions.onmousedown = (event) => event.preventDefault();
    suggestions.onclick = (event) => {
      const button = event.target.closest('[data-suggestion]');
      if (button) fillSuggestion(suggestionList[Number(button.dataset.suggestion)]);
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      const command = readCommand(input.value, me?.character?.actions ?? [], gmActions);
      if (command.error) {
        textHint(report, command.error, true);
        return;
      }
      const button = form.querySelector('button');
      if (button.disabled || !room) return;
      const content = input.value;
      const entry = room;
      if (messageRequest?.content !== content) messageRequest = { content, nonce: crypto.randomUUID() };
      button.disabled = true;
      try {
        const message = await wait(db.rpc('dw_send', {
          p_room: entry.id, p_nonce: messageRequest.nonce, p_kind: command.kind, p_text: command.text,
          p_count: command.count ?? null, p_faces: command.faces ?? null, p_bonus: command.bonus ?? 0,
        }));
        if (!mounted || room !== entry) return;
        if (input.value === content) input.value = '';
        messageRequest = null;
        addMessage(message);
        hideSuggestions();
        textHint(report, '');
        input.focus();
      } catch (error) {
        if (mounted && form.isConnected) textHint(report, error.message || '메시지를 보내지 못했습니다.', true);
      } finally {
        button.disabled = false;
      }
    };
  }

  function fillSuggestion(choice) {
    if (!choice) return;
    const input = root.querySelector('[data-composer] input');
    input.value = choice.value;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    if (choice.value.endsWith(' ')) showSuggestions();
    else hideSuggestions();
  }

  function hideSuggestions() {
    suggestionList = [];
    drawSuggestions();
  }

  function showSuggestions() {
    const input = root.querySelector('[data-composer] input');
    suggestionList = commandSuggestions(input.value, me?.character?.actions ?? [], gmActions);
    drawSuggestions();
  }

  function drawSuggestions() {
    const panel = root.querySelector('[data-suggestions]');
    const input = root.querySelector('[data-composer] input');
    panel.hidden = !suggestionList.length;
    input.setAttribute('aria-expanded', String(Boolean(suggestionList.length)));
    input.removeAttribute('aria-activedescendant');
    panel.innerHTML = suggestionList.map((item, index) => `<button type="button" tabindex="-1" id="command-${index}" role="option"
      aria-selected="${index === selectedSuggestion}" data-suggestion="${index}"><span>${escape(item.label)}</span>
      <small>${escape(item.note)}</small></button>`).join('');
    if (suggestionList[selectedSuggestion]) input.setAttribute('aria-activedescendant', 'command-' + selectedSuggestion);
  }

  showLobby();
  return () => {
    mounted = false;
    clearRoom();
  };
}
