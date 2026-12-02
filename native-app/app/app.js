(() => {
  'use strict';
  const SUPABASE_URL = 'https://jqlyaemgsmpypzyanitz.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Le0g-IVbrcFOKTsdSRljzA_9fKwqWcz';
  const $ = (selector, root = document) => root.querySelector(selector);
  const root = $('#view');
  const state = {
    client: null, user: null, username: localStorage.getItem('rmb.username') || '',
    room: null, card: [], marks: [12], rooms: [], leaderboard: null, leaderboardScope: 'wins',
    messages: [], chatOpen: false, chatTimer: 0, roomTimer: 0, channel: null,
    callout: null, toastTimer: 0, page: 'home', notifications: true, roundId: null, roundEnded: false, blocked: new Set(JSON.parse(localStorage.getItem('rmb.blocked') || '[]')),
    modalReturn: 'home'
  };
  const escapes = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
  const initials = (name) => (String(name || 'RM').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase() || 'RM');
  const toast = (text) => { const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('show'), 2600); };
  const errorText = (error) => error?.message || 'Something went wrong. Try again.';
  function showError(text) {
    $('#splash').classList.add('hidden'); $('#app').classList.remove('hidden');
    root.innerHTML = `<section class="hero"><div class="hero-content"><div class="eyebrow">Connection needed</div><h1>COULDN’T START<br>THE GAME</h1><p>${escapes(text)}</p><button class="btn btn-primary" data-action="retry">TRY AGAIN</button></div><img class="hero-mascot" src="mascot.svg" alt=""></section>`;
  }
  async function ensureSession() {
    const { data: { session } } = await state.client.auth.getSession();
    if (session) { state.user = session.user; return; }
    const { data, error } = await state.client.auth.signInAnonymously();
    if (error) throw error;
    state.user = data.user;
  }
  const MOBILE_ACTIONS = new Set(['rooms_list','player_stats','profile_update','avatar_update','report_player','block_player','block_list','unblock_player','submit_appeal','list_appeals','leaderboard_stats','participation_join','participation_mark','round_status','complete_game']);
  async function api(action, extra = {}) {
    const endpoint = MOBILE_ACTIONS.has(action) ? 'bingo-mobile' : 'bingo-game';
    const { data, error } = await state.client.functions.invoke(endpoint, { body: { action, username: state.username, ...extra } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data || {};
  }
  function askUsername() {
    return new Promise(resolve => {
      const current = escapes(state.username);
      modal(`<div class="modal-head"><h2>WHAT SHOULD WE CALL YOU?</h2></div><p class="lede">Pick a name for the room. You can update it in your profile.</p><div class="field"><label for="username-input">PLAYER NAME</label><input id="username-input" class="input" maxlength="24" placeholder="Your name" value="${current}"></div><button class="btn btn-primary btn-block" data-action="save-name">LET’S PLAY</button>`);
      const finish = () => { const name = ($('#username-input')?.value || '').trim().replace(/\s+/g, ' '); if (!name || name.length > 24) { toast('Use a name between 1 and 24 characters.'); return; } state.username = name; localStorage.setItem('rmb.username', name); closeModal(); resolve(name); };
      $('#dialog-root').addEventListener('click', function handler(event) { if (event.target.closest('[data-action="save-name"]')) { this.removeEventListener('click', handler); finish(); } }, { once: false });
      $('#username-input')?.focus();
    });
  }
  function modal(content, onClose = () => {}) {
    const host = $('#dialog-root'); host.innerHTML = `<div class="modal-backdrop" data-action="backdrop"><section class="modal" role="dialog" aria-modal="true">${content}<button class="close" data-action="close-modal" aria-label="Close">×</button></section></div>`;
    host._onClose = onClose;
  }
  function closeModal() { const host = $('#dialog-root'); const done = host._onClose; host.innerHTML = ''; host._onClose = null; if (done) done(); }
  function setPage(page) { state.page = page; state.chatOpen = false; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function renderHome() {
    const rooms = state.rooms.length ? state.rooms.map((room, index) => `<button class="room-card" data-action="join-room" data-code="${escapes(room.room_code)}"><span class="room-avatar">${index < 3 ? '★' : escapes(room.room_code[0])}</span><span class="room-meta"><strong>Room ${escapes(room.room_code)}</strong><small>${Number(room.player_count || 0)} playing · Daily round</small></span><span class="room-state"><i class="green-dot"></i> OPEN</span></button>`).join('') : `<div class="empty">No popular rooms yet. Create one and invite friends with its room code.</div>`;
    root.innerHTML = `<section class="hero"><div class="hero-content"><div class="eyebrow">${state.username ? `WELCOME BACK, ${escapes(state.username)}` : 'YOUR DAILY GAME STARTS HERE'}</div><h1>READY TO<br>MAKE A SCENE?</h1><p>Mark the moments. Call your shot. Get Bingo with your crew.</p><button class="btn btn-primary" data-action="open-join">JOIN A ROOM <span>→</span></button></div><img class="hero-mascot" src="resources/app-icon.png" alt="RED MENACE BINGO mascot app icon"></section>
      <div class="action-row"><button class="action-card" data-action="open-join"><span class="action-icon">↗</span><strong>Join a Room</strong><small>Enter a room code</small></button><button class="action-card" data-action="create-room"><span class="action-icon">＋</span><strong>Create a Room</strong><small>Start one with friends</small></button></div>
      <div class="section-head"><h2>POPULAR ROOMS</h2><button data-action="refresh-rooms">REFRESH ↻</button></div><div class="room-list">${rooms}</div>
      <div class="section-head"><h2>YOUR DAILY CARD</h2><button data-tab="leaderboard">SCORING →</button></div><p class="lede">Your card and marks stay saved until 6:00 PM Eastern. Verified win: 100 points. Complete a game without winning: 10 points. First verified win of the day: +25 bonus.</p>`;
  }
  function renderJoin() { modal(`<div class="modal-head"><h2>JOIN A ROOM</h2></div><p class="lede">Enter the 5–8 character code from your host.</p><div class="field"><label for="room-code">ROOM CODE</label><input id="room-code" class="input code-input" maxlength="8" placeholder="ABC123"></div><button class="btn btn-primary btn-block" data-action="join-submit">JOIN ROOM</button>`); $('#room-code')?.focus(); }
  function renderGame() {
    const card = state.card.length === 25 ? state.card : Array(25).fill('Loading…');
    const marks = new Set(state.marks); marks.add(12);
    const tiles = card.map((text, i) => `<button class="tile ${i === 12 ? 'free' : ''} ${marks.has(i) ? 'marked' : ''}" data-action="mark" data-index="${i}" ${i === 12 ? 'disabled' : ''} aria-pressed="${marks.has(i)}">${escapes(i === 12 ? 'FREE' : text)}</button>`).join('');
    const chatPreview = state.messages.length ? `${escapes(state.messages.at(-1).username)}: ${escapes(state.messages.at(-1).message)}` : 'Say hello to everyone in the room';
    root.innerHTML = `<div class="game-head"><button class="room-pill" data-action="copy-code">ROOM ${escapes(state.room.room_code)} ⧉</button><span class="player-count">${Number(state.room.player_count || 1)} PLAYING</span></div>
      ${state.callout ? `<div class="notice"><b>ROOM CALLOUT</b> · ${escapes(state.callout.text)} <small>— ${escapes(state.callout.username)}</small></div>` : ''}
      <div class="game-tools"><button class="tool-chip" data-action="callout">📣 CALL IT OUT</button><button class="tool-chip" data-action="show-leaderboard">♛ LEADERBOARD</button></div>
      <div class="bingo-head"><span>B</span><span>I</span><span>N</span><span>G</span><span>O</span></div><div class="board ${state.roundEnded?'round-ended':''}">${tiles}</div><div id="game-status" class="game-status" aria-live="polite">${state.roundEnded?'THIS ROUND IS COMPLETE. Your saved card and marks remain for today.':''}</div>
      <div class="chat-dock"><button class="chat-toggle" data-action="chat-toggle"><span class="chat-bubble">▤</span><b>ROOM CHAT</b><small>${chatPreview}</small><span>${state.chatOpen ? '⌄' : '⌃'}</span></button>
      ${state.chatOpen ? `<section class="chat-overlay" aria-label="Room chat"><div class="chat-overlay-head"><strong>ROOM CHAT</strong><button class="close" data-action="chat-toggle">×</button></div><div class="chat-messages">${renderMessages()}</div><form class="chat-compose" id="chat-form"><input name="message" maxlength="240" placeholder="Message or @mention…" autocomplete="off"><button class="btn btn-primary" type="submit">SEND</button></form></section>` : ''}</div>`;
    if (state.chatOpen) { const feed = $('.chat-messages'); if (feed) feed.scrollTop = feed.scrollHeight; }
  }
  function renderMessages() {
    if (!state.messages.length) return `<div class="empty">No messages yet. Start the conversation.</div>`;
    return state.messages.filter(m => !state.blocked.has(m.user_id)).map(m => `<article class="message ${m.user_id === state.user?.id ? 'mine' : ''}"><div class="message-head"><span>${escapes(m.username)}</span><time>${new Date(m.created_at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</time></div><p>${escapes(m.message).replace(/(@[\w .-]{1,24})/g,'<b style="color:#ff9aa4">$1</b>')}</p>${m.user_id !== state.user?.id ? `<button class="message-block" data-action="block-player" data-user-id="${escapes(m.user_id)}" data-name="${escapes(m.username)}">Block player</button>`:''}</article>`).join('');
  }
  function renderLeaderboard() {
    const rows = state.leaderboard?.rows || [];
    const entries = rows.length ? rows.map((row, i) => `<div class="rank-row"><span class="rank ${i === 0 ? 'gold' : ''}">${String(i + 1).padStart(2,'0')}</span><span class="avatar">${escapes(initials(row.username))}</span><span><strong>${escapes(row.username)}</strong><small>${Number(row.wins || 0)} verified wins · ${Number(row.completed_games || 0)} completed games</small></span><b class="points">${Number(row.points || 0)} PTS</b></div>`).join('') : `<div class="empty">Scores will appear after completed, server-verified games.</div>`;
    const labels={wins:'WINS',points:'POINTS',monthly:'MONTHLY',all_time:'ALL TIME'};
    root.innerHTML = `<div class="eyebrow">THE SCOREBOARD</div><h1 class="title">LEADERBOARD</h1><p class="lede">100 points for a verified win · 10 for completing a game without winning · +25 for your first verified win of the day. Daily bonus resets at 6:00 PM Eastern.</p><div class="leader-tabs">${Object.entries(labels).map(([key,label])=>`<button class="${state.leaderboardScope===key?'selected':''}" data-action="leader-scope" data-scope="${key}">${label}</button>`).join('')}</div>${state.leaderboard?.period ? `<p class="muted">${escapes(state.leaderboard.period)}</p>`:''}${entries}`;
  }
  function renderChat() {
    root.innerHTML = `<div class="eyebrow">YOUR ROOMS</div><h1 class="title">ROOM CHAT</h1>${state.room ? `<div class="notice">You’re in room <b>${escapes(state.room.room_code)}</b>. Open the game to chat with this room.</div><button class="btn btn-primary btn-block" data-action="back-game">OPEN ROOM CHAT</button>` : `<div class="empty">Join a room to chat and use @mentions with its players.</div><button class="btn btn-primary btn-block" data-action="open-join" style="margin-top:12px">JOIN A ROOM</button>`}`;
  }
  function renderProfile() {
    const achievements = state.playerStats?.achievements || [];
    const special = achievements.some(a=>a.achievement_key==='first_verified_win');
    const active=state.playerStats?.profile?.avatar_id||'mascot-basic';
    const avatars=[['mascot-basic','Classic Menace','avatar-classic',true],['mascot-shadow','Shadow Menace','avatar-shadow',true],['mascot-scarlet','Scarlet Menace','avatar-scarlet',true],['mascot-victory','Victory Fedora','avatar-victory',special]];
    root.innerHTML = `<div class="eyebrow">YOUR PLAYER CARD</div><h1 class="title">PROFILE</h1><div class="profile-card"><span class="avatar profile-avatar"><img src="mascot.svg" alt="Mascot avatar"></span><div><h2>${escapes(state.username || 'New Player')}</h2><p>Anonymous player · ${special ? 'Special mascot avatar unlocked' : 'Basic mascot avatar'}</p></div></div><div class="score-card"><div><b>YOUR POINTS</b><small>${Number(state.playerStats?.wins || 0)} verified wins</small></div><strong>${Number(state.playerStats?.points || 0)}</strong></div><div class="section-head"><h2>CHOOSE YOUR AVATAR</h2></div><div class="avatar-grid">${avatars.map(([id,label,style,unlocked])=>`<button class="avatar-option ${active===id?'selected':''} ${unlocked?'':'locked'}" data-action="avatar-select" data-avatar="${id}" ${unlocked?'':'disabled'}><span class="avatar-art ${style}"><img src="mascot.svg" alt=""></span><b>${label}</b><small>${unlocked?(active===id?'Selected':'Basic mascot'):'Unlock with first verified win'}</small></button>`).join('')}</div><div class="section-head"><h2>ACHIEVEMENTS</h2></div><div class="room-card"><span class="room-avatar">🏅</span><span class="room-meta"><strong>First verified win</strong><small>${special ? 'Unlocked · permanent special avatar earned' : 'Win your first round to unlock a permanent special avatar'}</small></span></div><div class="section-head"><h2>ACCOUNT & SAFETY</h2></div><div class="profile-list"><button data-action="edit-name"><span>✎</span>Change username <span>›</span></button><button data-action="blocked-list"><span>⊘</span>Blocked players <span>${state.blocked.size} ›</span></button><button class="report-link" data-action="report"><span>⚑</span>Report a player <span>›</span></button><button data-action="appeal"><span>↗</span>Appeal a room moderation decision <span>›</span></button><button data-action="notifications"><span>♢</span>Notifications <span>${state.notifications?'On':'Off'} ›</span></button></div>`;
  }
  function renderNotifications() { root.innerHTML = `<div class="eyebrow">STAY IN THE LOOP</div><h1 class="title">NOTIFICATIONS</h1><div class="score-card"><div><b>ROOM ACTIVITY</b><small>Game callouts, replies, and @mentions</small></div><button class="btn ${state.notifications?'btn-primary':'btn-ghost'}" data-action="notifications">${state.notifications?'ON':'OFF'}</button></div><div class="empty">When you’re in a room, direct @mentions and room callouts will appear here.</div>`; }
  function renderSettings() { root.innerHTML = `<div class="eyebrow">MAKE IT YOURS</div><h1 class="title">SETTINGS</h1><div class="profile-list"><button data-action="notifications"><span>♢</span>Room notifications <span>${state.notifications?'On':'Off'} ›</span></button><button data-action="help"><span>ⓘ</span>How to play <span>›</span></button><button data-action="leave-room"><span>↩</span>Leave current room <span>›</span></button></div><p class="lede" style="margin-top:16px">Cards and marks are saved to your player session and reset at 6:00 PM Eastern.</p>`; }
  function render() {
    $('.bottom-nav').classList.toggle('hidden', state.page === 'game');
    $$('.bottom-nav [data-tab]').forEach(el => el.classList.toggle('active', el.dataset.tab === state.page || (state.page === 'notifications' && el.dataset.tab === 'profile')));
    if (state.page === 'game' && state.room) return renderGame();
    if (state.page === 'leaderboard') return renderLeaderboard();
    if (state.page === 'chat') return renderChat();
    if (state.page === 'profile') return renderProfile();
    if (state.page === 'notifications') return renderNotifications();
    if (state.page === 'settings') return renderSettings();
    renderHome();
  }
  function $$(selector, root = document) { return [...root.querySelectorAll(selector)]; }
  async function loadRooms() {
    try { const data = await api('rooms_list'); state.rooms = data.rooms || []; }
    catch (error) { state.rooms = []; if (state.page !== 'home') console.warn('Room list unavailable', error); }
  }
  async function loadMessages() {
    if (!state.room) return;
    try { const data = await api('message_list', { room_id: state.room.id }); state.messages = data.messages || []; if (state.page === 'game' && state.chatOpen) renderGame(); }
    catch (error) { console.warn('Chat refresh failed', error); }
  }
  async function loadLeaderboard(scope = 'wins') {
    state.leaderboardScope = scope;
    try { state.leaderboard = await api('leaderboard_stats', { category: scope }); }
    catch (error) { toast(errorText(error)); }
    render();
  }
  async function enterRoom(action, code = '') {
    if (!state.username && !await askUsername()) return;
    const submit = $('[data-action="join-submit"]'); if (submit) submit.disabled = true;
    try {
      const data = await api(action, { ...(action === 'join' ? { code } : {}) });
      state.room = { ...data.room, player_count: 1 }; state.card = Array.isArray(data.card) ? data.card : []; state.marks = Array.isArray(data.marks) ? data.marks : [12]; state.callout = null; state.roundId=data.room.round_id; state.roundEnded=false;
      await api('participation_join',{room_id:state.room.id});
      localStorage.setItem('rmb.lastRoom', JSON.stringify({ id:state.room.id, room_code:state.room.room_code }));
      closeModal(); joinChannel(); await loadMessages(); setPage('game'); startRoomLoops();
      toast(action === 'create' ? `Room ${state.room.room_code} is ready. Share the code!` : `You’re in room ${state.room.room_code}.`);
    } catch (error) { if (submit) submit.disabled = false; toast(errorText(error)); }
  }
  function joinChannel() {
    if (!state.client || !state.room) return;
    if (state.channel) state.client.removeChannel(state.channel);
    state.channel = state.client.channel(`bingo-room-${state.room.id}`, { config: { broadcast: { self: false } } });
    state.channel.on('broadcast', { event: 'activity' }, ({ payload }) => {
      if (payload?.kind === 'callout') { state.callout = payload; render(); }
      if (payload?.kind === 'mention' && payload.to?.toLowerCase() === state.username.toLowerCase()) toast(`@${payload.from} mentioned you: ${payload.text}`);
    }).subscribe();
  }
  function startRoomLoops() {
    clearInterval(state.chatTimer); clearInterval(state.roomTimer);
    state.chatTimer = setInterval(() => { if (state.room) loadMessages(); }, 5000);
    state.roomTimer = setInterval(() => { if (state.room) { api('heartbeat', { room_id: state.room.id }).catch(()=>{}); checkRound(); } }, 15000);
    api('heartbeat', { room_id: state.room.id }).catch(()=>{});
  }
  function stopRoomLoops() { clearInterval(state.chatTimer); clearInterval(state.roomTimer); state.chatTimer = state.roomTimer = 0; if (state.channel) state.client.removeChannel(state.channel); state.channel = null; }
  async function checkRound() {
    if (!state.room) return;
    try {
      const status=await api('round_status',{room_id:state.room.id});
      if (status.round_id !== state.roundId) {
        const data=await api('join',{code:state.room.room_code});
        state.room={...data.room,player_count:state.room.player_count};state.card=data.card||[];state.marks=data.marks||[12];state.roundId=data.room.round_id;state.roundEnded=false;
        await api('participation_join',{room_id:state.room.id});toast('Your new daily round is ready.');await loadMessages();if(state.page==='game')render();
      } else if (Boolean(status.ended_at) !== state.roundEnded) {
        state.roundEnded=Boolean(status.ended_at);if(state.roundEnded){toast('This round is complete. Your card stays saved until 6 PM Eastern.');await loadPlayerStats();}if(state.page==='game')render();
      }
    } catch(error) { console.warn('Round status unavailable',error); }
  }
  async function toggleMark(index) {
    if (!state.room || state.roundEnded || index === 12 || !state.card.length) return;
    const next = new Set(state.marks); if (next.has(index)) next.delete(index); else next.add(index); next.add(12);
    try {
      const data = await api('mark', { room_id: state.room.id, marks: [...next] }); state.marks = data.marks || [...next];
      try { await api('participation_mark',{room_id:state.room.id}); } catch(error) { console.warn('Participation tracking unavailable',error); }
      if (data.won) {
        const status = $('#game-status'); if (status) status.textContent = 'BINGO! Your win is verified 🎉'; toast('BINGO! Your win is verified.');
        try { const finished=await api('complete_game',{room_id:state.room.id}); if(finished.points_awarded)toast(`Verified win · ${finished.points_awarded} points earned.`); await loadPlayerStats(); } catch(error){console.warn('Score settlement will retry',error);}
      }
      render();
    } catch (error) { toast(errorText(error)); }
  }
  async function sendMessage(text) {
    if (!state.room || !text.trim()) return;
    try {
      const data = await api('message_send', { room_id: state.room.id, message: text.trim() });
      if (data.message) state.messages.push(data.message);
      const mentioned = [...text.matchAll(/@([\w .-]{1,24})/g)].map(m=>m[1].trim()).find(name=>name.toLowerCase()!==state.username.toLowerCase());
      if (mentioned && state.channel) state.channel.send({ type:'broadcast', event:'activity', payload:{kind:'mention',to:mentioned,from:state.username,text:text.trim()} });
      if (state.page === 'game') state.chatOpen = true; render();
    } catch (error) { toast(errorText(error)); }
  }
  async function sendCallout() {
    if (!state.room || !state.channel) return;
    const marked = state.marks.length - 1;
    const text = marked ? `${marked} squares marked — ${state.room.room_code} is heating up!` : `${state.username} is ready to play!`;
    const payload = { kind:'callout', text, username:state.username, created_at:new Date().toISOString() };
    const { error } = await state.channel.send({ type:'broadcast', event:'activity', payload });
    if (error) toast('Couldn’t send the room callout.'); else { state.callout = payload; render(); }
  }
  function profileForm() { modal(`<div class="modal-head"><h2>CHANGE USERNAME</h2></div><p class="lede">Usernames can be changed once every 30 days.</p><div class="field"><label for="new-name">NEW USERNAME</label><input id="new-name" class="input" maxlength="24" value="${escapes(state.username)}"></div><button class="btn btn-primary btn-block" data-action="save-profile">SAVE USERNAME</button>`); }
  function reportForm() { modal(`<div class="modal-head"><h2>REPORT A PLAYER</h2></div><p class="lede">Choose the room where it happened and tell us what needs review.</p><div class="field"><label for="report-target">PLAYER NAME</label><input id="report-target" class="input" placeholder="Player to report"></div><div class="field"><label for="report-room">ROOM CODE</label><input id="report-room" class="input" maxlength="8" value="${escapes(state.room?.room_code || '')}" placeholder="ROOMCODE"></div><div class="report-reasons"><label><input type="radio" name="reason" value="harassment" checked> Harassment or bullying</label><label><input type="radio" name="reason" value="cheating"> Cheating</label><label><input type="radio" name="reason" value="other"> Something else</label></div><textarea id="report-details" class="input" maxlength="400" placeholder="Add details (optional)" style="height:84px;padding:10px;resize:vertical"></textarea><button class="btn btn-primary btn-block" data-action="submit-report" style="margin-top:10px">SEND REPORT</button>`); }
  function showHelp() { modal(`<div class="modal-head"><h2>HOW TO PLAY</h2></div><p class="lede">Join a room and mark a square when a phrase happens. Complete a row, column, or diagonal for a server-verified Bingo.</p><div class="notice">100 points per win · +25 points for your first win of the day · 10 points for completing a game. Your day resets at 6:00 PM Eastern.</div>`); }
  $('#app').addEventListener('click', async (event) => {
    const tab = event.target.closest('[data-tab]'); if (tab) { setPage(tab.dataset.tab); if (tab.dataset.tab === 'leaderboard') loadLeaderboard(); return; }
    const nav = event.target.closest('[data-go]'); if (nav) { setPage(nav.dataset.go); return; }
    const button = event.target.closest('[data-action]'); if (!button) return;
    const action = button.dataset.action;
    if (action === 'close-modal' || action === 'backdrop' && event.target === button) { closeModal(); return; }
    if (action === 'open-join') { renderJoin(); return; }
    if (action === 'join-submit') { await enterRoom('join', ($('#room-code')?.value || '').trim().toUpperCase()); return; }
    if (action === 'create-room') { await enterRoom('create'); return; }
    if (action === 'join-room') { await enterRoom('join', button.dataset.code); return; }
    if (action === 'refresh-rooms') { button.disabled=true; await loadRooms(); render(); toast('Room list refreshed.'); return; }
    if (action === 'retry') { boot(); return; }
    if (action === 'mark') { await toggleMark(Number(button.dataset.index)); return; }
    if (action === 'chat-toggle') { state.chatOpen=!state.chatOpen; await loadMessages(); render(); return; }
    if (action === 'callout') { await sendCallout(); return; }
    if (action === 'show-leaderboard') { state.page='leaderboard'; await loadLeaderboard('wins'); return; }
    if (action === 'copy-code') { try { await navigator.clipboard.writeText(state.room.room_code); toast('Room code copied.'); } catch { toast(`Room code: ${state.room.room_code}`); } return; }
    if (action === 'leader-scope') { await loadLeaderboard(button.dataset.scope); return; }
    if (action === 'back-game') { setPage('game'); state.chatOpen=true; loadMessages(); render(); return; }
    if (action === 'leave-room') { if (!state.room) { toast('You’re not in a room right now.'); return; } try { await api('leave',{room_id:state.room.id}); } catch {} stopRoomLoops(); state.room=null; state.card=[]; state.marks=[12]; setPage('home'); toast('You left the room.'); return; }
    if (action === 'edit-name') { profileForm(); return; }
    if (action === 'avatar-select') { try { const data=await api('avatar_update',{avatar_id:button.dataset.avatar});state.playerStats.profile={...(state.playerStats.profile||{}),avatar_id:data.avatar_id};render();toast('Avatar saved.'); } catch(error) { toast(errorText(error)); } return; }
    if (action === 'save-profile') { const name=($('#new-name')?.value||'').trim().replace(/\s+/g,' '); if(!name){toast('Enter a username first.');return;} try{const data=await api('profile_update',{username:name}); state.username=data.username||name;localStorage.setItem('rmb.username',state.username);closeModal();render();toast('Username saved.');}catch(error){toast(errorText(error));} return; }
    if (action === 'block-player') { const id=button.dataset.userId; if(!id||id===state.user?.id)return; try{await api('block_player',{target_user_id:id});state.blocked.add(id);localStorage.setItem('rmb.blocked',JSON.stringify([...state.blocked]));render();toast(`${button.dataset.name||'Player'} blocked.`);}catch(error){toast(errorText(error));}return; }
    if (action === 'blocked-list') { try{const data=await api('block_list');state.blocked=new Set((data.blocks||[]).map(x=>x.user_id));localStorage.setItem('rmb.blocked',JSON.stringify([...state.blocked]));}catch{} modal(`<div class="modal-head"><h2>BLOCKED PLAYERS</h2></div><p class="lede">Messages from blocked players are hidden from your rooms.</p>${state.blocked.size ? [...state.blocked].map(id=>`<div class="room-card"><span class="room-meta"><strong>${escapes(id)}</strong></span><button class="btn btn-ghost" data-action="unblock" data-id="${escapes(id)}">UNBLOCK</button></div>`).join(''):'<div class="empty">No blocked players.</div>'}`); return; }
    if (action === 'unblock') { try{await api('unblock_player',{target_user_id:button.dataset.id});}catch{}state.blocked.delete(button.dataset.id); localStorage.setItem('rmb.blocked',JSON.stringify([...state.blocked])); closeModal(); render(); return; }
    if (action === 'report') { reportForm(); return; }
    if (action === 'submit-report') { const data={ target:($('#report-target')?.value||'').trim(), room_code:($('#report-room')?.value||'').trim().toUpperCase(), reason:$('input[name="reason"]:checked')?.value||'other', details:($('#report-details')?.value||'').trim() }; try { await api('report_player',data); closeModal(); toast('Report sent to the moderation team.'); } catch(error) { toast(errorText(error)); } return; }
    if (action === 'appeal') { modal(`<div class="modal-head"><h2>APPEAL A ROOM DECISION</h2></div><p class="lede">Send an appeal about a room ban to the moderation team.</p><div class="field"><label for="appeal-room">ROOM CODE</label><input id="appeal-room" class="input" maxlength="8" value="${escapes(state.room?.room_code||'')}" placeholder="ROOMCODE"></div><textarea id="appeal-details" class="input" maxlength="600" placeholder="Explain why you think this decision should be reviewed" style="height:112px;padding:10px;resize:vertical"></textarea><button class="btn btn-primary btn-block" data-action="submit-appeal" style="margin-top:10px">SEND APPEAL</button>`); return; }
    if (action === 'submit-appeal') { const room_code=($('#appeal-room')?.value||'').trim().toUpperCase(), appeal=($('#appeal-details')?.value||'').trim(); try{await api('submit_appeal',{room_code,appeal});closeModal();toast('Appeal sent to the moderation team.');}catch(error){toast(errorText(error));}return; }
    if (action === 'notifications') { state.notifications=!state.notifications; render(); return; }
    if (action === 'settings') { setPage('settings'); return; }
    if (action === 'help') { showHelp(); return; }
  });
  $('#app').addEventListener('submit', async (event) => {
    if (event.target.id !== 'chat-form') return;
    event.preventDefault(); const input = event.target.elements.message; const text=input.value; input.value=''; await sendMessage(text);
  });
  async function boot() {
    $('#splash').classList.remove('hidden'); $('#app').classList.add('hidden');
    try {
      if (!window.supabase?.createClient) throw new Error('The connection library did not load. Try again.');
      state.client = window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
      await ensureSession(); await Promise.all([loadRooms(), loadPlayerStats()]);
      $('#splash').classList.add('hidden'); $('#app').classList.remove('hidden'); render();
      const last = JSON.parse(localStorage.getItem('rmb.lastRoom')||'null');
      if(last?.id && state.username) { try { const data=await api('join',{code:last.room_code}); state.room={...data.room,player_count:1};state.card=data.card||[];state.marks=data.marks||[12];state.roundId=data.room.round_id;await api('participation_join',{room_id:state.room.id});joinChannel();startRoomLoops(); } catch { localStorage.removeItem('rmb.lastRoom'); } }
      if(state.room) setPage('game');
    } catch(error) { showError(errorText(error)); }
  }
  async function loadPlayerStats() { try { state.playerStats=await api('player_stats'); } catch { state.playerStats={wins:0,points:0,achievements:0}; } }
  window.addEventListener('online', () => toast('You’re back online.'));
  window.addEventListener('offline', () => toast('You’re offline. Your game will reconnect when you’re back online.'));
  boot();
})();

