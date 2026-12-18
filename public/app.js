'use strict';
(() => {
  const $ = id => document.getElementById(id);

  /* ---------- i18n ---------- */
  // Bangla text lives in the HTML; we snapshot it here so it is written only once.
  const BN = {}, BN_PH = {};
  document.querySelectorAll('[data-i18n]').forEach(el => { BN[el.dataset.i18n] = el.textContent; });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { BN_PH[el.dataset.i18nPh] = el.getAttribute('placeholder'); });

  const EN = {
    brand: 'JU Strangers',
    heroTitle: 'Talk to one stranger from JU',
    heroSub: 'Text only. No signup.',
    gateText: 'I am 18 or older and I will follow the', rulesLink: 'rules', gateText2: '',
    start: 'Start chatting',
    fact1: 'No profile or signup',
    fact2: 'Chats are temporary and vanish when you both leave',
    fact3: 'Nothing is kept except reported chats',
    searching: 'Looking for someone…', cancel: 'Cancel',
    next: 'Next', report: 'Report', block: 'Block', leave: 'Leave',
    typing: 'typing…', newChat: 'Find someone new', send: 'Send',
    unofficial: 'This is not an official website of Jahangirnagar University.',
    rulesTitle: 'Rules',
    rule1: 'Be respectful. No abuse, harassment, hateful or sexual messages.',
    rule2: 'No spam, ads, selling or scam links.',
    rule3: 'Do not share personal details like your phone number, address or ID with a stranger.',
    rule4: 'You must be 18 or older to use this site.',
    rule5: 'A person reviews every report. False reports can lead to a warning or a ban.',
    rule6: 'Chats are not stored on the server. Only the last few messages of a reported chat are kept for safety review.',
    ok: 'Got it',
    reportTitle: 'Report',
    reportDesc: 'Pick a reason. The chat ends, the recent messages are sent to us for review, and you get someone new.',
    r_spam: 'Spam, ads or selling', r_spam_d: 'Promoting, scams, links',
    r_bot: 'Bot or AI', r_bot_d: 'Not a real person, answers like an AI app',
    r_abuse: 'Abuse or harassment', r_abuse_d: 'Threats, insults, sexual or hateful messages',
    r_unsafe: 'Underage or unsafe', r_unsafe_d: 'Seems under 18, or someone may be in danger',
    blockTitle: 'Block this stranger?', blockDesc: 'The chat will end and you will not be matched with them again.',
    leaveTitle: 'Leave this chat?', leaveDesc: 'The other person will see that you left. You cannot come back to this chat.',
    stay: 'Stay', leaveBtn: 'Leave chat',
    safeTitle: 'You are not alone',
    safeDesc: 'It sounds like you are going through something really hard. You matter, and help is there right now.',
    safe1a: 'In danger right now?', safe1b: 'Call 999 in Bangladesh.',
    safe2: 'Free, private emotional support:',
    safe3: 'Talk to someone you trust today: a friend, family member or teacher.',
    call999: 'Call 999', callKpr: 'Call Kaan Pete Roi', endChat: 'End chat', imOk: "I'm OK, keep chatting",
    placeholder: 'Type a message…',
    // dynamic
    online: n => `${n} online`,
    statusLive: 'Connected to a stranger', statusEnded: 'Chat ended',
    sysHi: 'You are connected. Say hi! Do not share personal details.',
    sysLeft: 'The stranger left the chat.',
    sysBlocked: 'Blocked. You will not be matched with them again.',
    toastReported: 'Report sent. Thank you.',
    toastReportFail: 'There is no recent chat to report.',
    toastSlow: 'Slow down a little.',
    toastBanned: 'Your access is currently blocked.',
    toastLost: 'Connection lost. Reconnecting…'
  };
  const BN_DYN = {
    online: n => `অনলাইনে ${toBn(n)} জন`,
    statusLive: 'একজন অচেনা মানুষের সাথে যুক্ত', statusEnded: 'চ্যাট শেষ',
    sysHi: 'যুক্ত হয়েছ। হাই বলো! ব্যক্তিগত তথ্য দিও না।',
    sysLeft: 'অপরজন চ্যাট ছেড়ে চলে গেছে।',
    sysBlocked: 'ব্লক করা হয়েছে। আর মিলিয়ে দেওয়া হবে না।',
    toastReported: 'রিপোর্ট পাঠানো হয়েছে। ধন্যবাদ।',
    toastReportFail: 'রিপোর্ট করার মতো সাম্প্রতিক চ্যাট নেই।',
    toastSlow: 'একটু ধীরে পাঠাও।',
    toastBanned: 'তোমার অ্যাক্সেস এখন বন্ধ আছে।',
    toastLost: 'সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করছি…'
  };
  function toBn(n) { return String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]); }

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  };

  let lang = store.get('ju_lang') === 'en' ? 'en' : 'bn';
  const t = k => (lang === 'en' ? EN[k] : (BN_DYN[k] !== undefined ? BN_DYN[k] : BN[k]));

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      const v = lang === 'en' ? EN[k] : BN[k];
      if (v !== undefined) el.textContent = v;
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => {
      el.setAttribute('placeholder', lang === 'en' ? EN[el.dataset.i18nPh] : BN_PH[el.dataset.i18nPh]);
    });
    $('lang').textContent = lang === 'en' ? 'বাংলা' : 'EN';
    document.title = lang === 'en' ? 'JU Strangers: talk to one stranger' : 'জাবি স্ট্রেঞ্জার্স · JU Strangers';
    renderOnline();
    renderStatus();
  }

  /* ---------- identity ---------- */
  function makeToken() {
    const a = new Uint8Array(24);
    crypto.getRandomValues(a);
    return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  let token = store.get('ju_token');
  if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) { token = makeToken(); store.set('ju_token', token); }

  /* ---------- state ---------- */
  let ws = null, ready = false, pendingFind = false, banned = false, retry = 0;
  let screen = 'home', ended = false, onlineCount = null, safetyShown = false;
  let typingOn = false, typingTimer = null, toastTimer = null;

  const SAFETY_RE = /(suicide|kill myself|end my life|want to die|আত্মহত্যা|মরে যেতে চাই|মরে যাব|বাঁচতে চাই না|নিজেকে শেষ)/i;

  function showScreen(name) {
    screen = name;
    ['home', 'search', 'chat'].forEach(s => { $('screen-' + s).hidden = s !== name; });
    $('foot').hidden = name === 'chat';
  }

  function toast(msg, ms = 2800) {
    const el = $('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function renderOnline() {
    const el = $('online');
    if (onlineCount == null) { el.hidden = true; return; }
    el.hidden = false; el.textContent = t('online')(onlineCount);
  }
  function renderStatus() {
    $('chat-status').textContent = ended ? t('statusEnded') : t('statusLive');
  }

  /* ---------- messages ---------- */
  const box = $('messages');
  function scrollDown() { box.scrollTop = box.scrollHeight; }
  function addMsg(text, who) {
    const d = document.createElement('div');
    d.className = 'msg ' + who;
    d.textContent = text;
    box.appendChild(d); scrollDown();
  }
  function addSys(text) {
    const d = document.createElement('div');
    d.className = 'sys'; d.textContent = text;
    box.appendChild(d); scrollDown();
  }

  function setEnded() {
    ended = true;
    $('input').disabled = true; $('send').disabled = true;
    $('ended-bar').hidden = false; $('typing').hidden = true;
    renderStatus();
  }
  function setLive() {
    ended = false;
    $('input').disabled = false; $('send').disabled = false;
    $('ended-bar').hidden = true; $('typing').hidden = true;
    renderStatus();
  }

  /* ---------- websocket ---------- */
  const out = obj => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => { retry = 0; out({ t: 'hello', token }); };
    ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (_) { return; } onServer(m); };
    ws.onclose = () => {
      ready = false; onlineCount = null; renderOnline();
      if (banned) return;
      if (screen === 'chat' && !ended) { addSys(t('toastLost')); setEnded(); }
      else if (screen === 'search') { pendingFind = true; }
      retry = Math.min(retry + 1, 6);
      setTimeout(connect, 600 * retry);
    };
    ws.onerror = () => {};
  }

  function requestFind() {
    showScreen('search');
    if (ready) out({ t: 'find' }); else pendingFind = true;
  }

  function onServer(m) {
    switch (m.t) {
      case 'ready':
        ready = true; onlineCount = m.online; renderOnline();
        if (pendingFind) { pendingFind = false; out({ t: 'find' }); }
        break;
      case 'online': onlineCount = m.n; renderOnline(); break;
      case 'searching': showScreen('search'); break;
      case 'matched':
        box.textContent = '';
        safetyShown = false; setLive();
        showScreen('chat');
        addSys(t('sysHi'));
        $('input').focus();
        break;
      case 'msg': $('typing').hidden = true; addMsg(m.text, 'them'); break;
      case 'typing': $('typing').hidden = !m.on || ended; break;
      case 'ended': addSys(t('sysLeft')); setEnded(); break;
      case 'left': showScreen('home'); break;
      case 'reported': toast(m.ok ? t('toastReported') : t('toastReportFail')); break;
      case 'blocked': addSys(t('sysBlocked')); setEnded(); break;
      case 'slow': toast(t('toastSlow')); break;
      case 'banned':
        banned = true; showScreen('home');
        $('start').disabled = true; toast(t('toastBanned'), 8000);
        break;
    }
  }

  /* ---------- composer ---------- */
  const input = $('input');
  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; }
  function stopTyping() {
    clearTimeout(typingTimer);
    if (typingOn) { typingOn = false; out({ t: 'typing', on: false }); }
  }
  input.addEventListener('input', () => {
    autosize();
    if (!typingOn) { typingOn = true; out({ t: 'typing', on: true }); }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(stopTyping, 2500);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('composer').requestSubmit(); }
  });
  $('composer').addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || ended) return;
    stopTyping();
    out({ t: 'msg', text });
    addMsg(text, 'me');
    input.value = ''; autosize();
    if (!safetyShown && SAFETY_RE.test(text)) { safetyShown = true; $('dlg-safety').showModal(); }
  });

  /* ---------- buttons ---------- */
  const gate = $('gate');
  if (store.get('ju_ok') === '1') gate.checked = true;
  $('start').disabled = !gate.checked;
  gate.addEventListener('change', () => { $('start').disabled = !gate.checked || banned; });
  $('start').addEventListener('click', () => {
    if (!gate.checked || banned) return;
    store.set('ju_ok', '1');
    requestFind();
  });
  $('cancel-search').addEventListener('click', () => { pendingFind = false; out({ t: 'leave' }); showScreen('home'); });

  $('btn-next').addEventListener('click', requestFind);
  $('btn-new').addEventListener('click', requestFind);
  $('btn-leave').addEventListener('click', () => {
    if (ended) { out({ t: 'leave' }); showScreen('home'); } else $('dlg-leave').showModal();
  });
  $('confirm-leave').addEventListener('click', () => { $('dlg-leave').close(); out({ t: 'leave' }); showScreen('home'); });
  $('btn-report').addEventListener('click', () => $('dlg-report').showModal());
  document.querySelectorAll('.reason').forEach(b => b.addEventListener('click', () => {
    $('dlg-report').close();
    out({ t: 'report', reason: b.dataset.reason });
  }));
  $('btn-block').addEventListener('click', () => $('dlg-block').showModal());
  $('confirm-block').addEventListener('click', () => { $('dlg-block').close(); out({ t: 'block' }); });
  $('safe-end').addEventListener('click', () => { $('dlg-safety').close(); out({ t: 'leave' }); showScreen('home'); });
  ['open-rules', 'foot-rules'].forEach(id => $(id).addEventListener('click', () => $('dlg-rules').showModal()));
  $('lang').addEventListener('click', () => { lang = lang === 'en' ? 'bn' : 'en'; store.set('ju_lang', lang); applyLang(); });

  // close a dialog when the backdrop is clicked
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

  /* ---------- go ---------- */
  applyLang();
  showScreen('home');
  connect();
})();
