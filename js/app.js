// App shell: study session, vocabulary browser, statistics and storage.
import {
  countCards,
  deriveCards,
  loadVocab,
  notePos,
  noteUnit,
} from './vocab.js';
import {
  createMemoryBackend,
  createLocalBackend,
  createStore,
  DEFAULT_SETTINGS,
  KEYS,
  makeExport,
  mergeStates,
  parseExport,
} from './storage.js';
import { buildQueue, remainingNew } from './queue.js';
import { newCardState, previewInterval, schedule } from './fsrs.js';
import { hintFor, judge } from './grading.js';

const app = {
  vocab: null,
  cards: [],
  glossIndex: {},
  store: null,
  states: {},
  settings: { ...DEFAULT_SETTINGS },
  daily: {},
  session: null,
  ui: {
    view: 'study',
    phase: 'front',
    judged: null,
    hintLevel: 0,
    hintText: '',
    lastSummary: null,
    importPayload: null,
    browse: { unit: '', mark: '', q: '', limit: 100 },
  },
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.hidden = true;
  }, 2400);
}

function showStorageBanner() {
  $('#storage-banner').hidden = false;
}

function speak(text) {
  if (!app.settings.tts || !('speechSynthesis' in window)) return;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  } catch {
    /* speech is optional */
  }
}

function canSpeak() {
  return app.settings.tts && 'speechSynthesis' in window;
}

function todayDaily() {
  const key = dateKey();
  if (!app.daily[key]) {
    app.daily[key] = { new: 0, review: 0, correct: 0, again: 0, hints: 0 };
  }
  return app.daily[key];
}

function persistStates() {
  app.store.set(KEYS.states, app.states);
}

function persistDaily() {
  app.store.set(KEYS.daily, app.daily);
}

function persistSettings() {
  app.store.set(KEYS.settings, app.settings);
}

function dueCount() {
  const now = Date.now();
  return app.cards.filter((card) => {
    const state = app.states[card.id];
    return state && !state.leech && state.state !== 'new' && state.due <= now;
  }).length;
}

function uniqueNoteCards(predicate) {
  const byNote = new Map();
  for (const card of app.cards) {
    if (!predicate(card)) continue;
    const current = byNote.get(card.noteId);
    const lapses = app.states[card.id]?.lapses || 0;
    const currentLapses = current ? app.states[current.id]?.lapses || 0 : -1;
    if (!current || lapses > currentLapses) byNote.set(card.noteId, card);
  }
  return [...byNote.values()];
}

function mistakeCards() {
  return uniqueNoteCards((card) => {
    const state = app.states[card.id];
    return Boolean(state && state.lapses > 0 && !state.leech);
  });
}

function leechCards() {
  return uniqueNoteCards((card) => Boolean(app.states[card.id]?.leech));
}

function streakDays() {
  const cursor = new Date();
  const has = (date) => {
    const day = app.daily[dateKey(date)];
    return Boolean(day && (day.new || day.review));
  };
  if (!has(cursor)) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (has(cursor) && count < 3650) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

async function init() {
  bindGlobalEvents();
  try {
    app.vocab = await loadVocab();
  } catch (error) {
    $('#view-study').innerHTML = `<div class="empty">词库加载失败：${esc(error.message)}<br>请确认 data/vocab.json 存在。</div>`;
    return;
  }

  app.cards = deriveCards(app.vocab);
  app.glossIndex = app.vocab.glossIndex || {};
  app.wordIndex = Object.fromEntries(app.vocab.notes.map((note) => [note.headword.toLowerCase(), note]));

  let backend = null;
  try {
    backend = createLocalBackend(window.localStorage);
  } catch {
    backend = null;
  }
  app.store = createStore({ backend: backend || createMemoryBackend(), onError: showStorageBanner });
  if (!backend) showStorageBanner();

  app.states = app.store.get(KEYS.states, {}) || {};
  app.settings = { ...DEFAULT_SETTINGS, ...(app.store.get(KEYS.settings, {}) || {}) };
  app.daily = app.store.get(KEYS.daily, {}) || {};

  const counts = countCards(app.cards);
  const report = app.vocab.stats || {};
  console.info('[word-cards]', {
    notes: app.vocab.notes.length,
    e2c: counts.e2c,
    c2e: counts.c2e,
    expected: { e2c: report.e2cCards, c2e: report.c2eCards },
  });

  if (!location.hash) history.replaceState(null, '', '#study');
  route();
  registerServiceWorker();
}

function bindGlobalEvents() {
  window.addEventListener('hashchange', route);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) app.store?.flush();
  });
  window.addEventListener('pagehide', () => app.store?.flush());

  $('#banner-export').addEventListener('click', exportData);
  $('#import-merge').addEventListener('click', () => importData('merge'));
  $('#import-overwrite').addEventListener('click', () => importData('overwrite'));
  $('#import-cancel').addEventListener('click', () => $('#import-dialog').close());
  setupInstallPrompt();
}

function route() {
  const view = ['study', 'browse', 'stats'].includes(location.hash.replace('#', ''))
    ? location.hash.replace('#', '')
    : 'study';
  app.ui.view = view;
  $$('.view').forEach((section) => {
    section.hidden = section.id !== `view-${view}`;
  });
  $$('.tabs a').forEach((link) => {
    link.classList.toggle('active', link.dataset.view === view);
  });
  if (view === 'browse') renderBrowse();
  else if (view === 'stats') renderStats();
  else renderStudy();
}

function onClick(event) {
  const gradeButton = event.target.closest('[data-rating]');
  if (gradeButton) {
    grade(Number(gradeButton.dataset.rating));
    return;
  }
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const action = actionButton.dataset.action;
  if (action === 'start') startSession();
  else if (action === 'start-mistakes') startSession({ mistakesOnly: true });
  else if (action === 'reveal') {
    app.ui.phase = 'answer';
    renderStudy();
  } else if (action === 'check') checkAnswer();
  else if (action === 'hint') showHint();
  else if (action === 'end') endSession();
  else if (action === 'again-session') startSession();
  else if (action === 'clear-summary') {
    app.ui.lastSummary = null;
    renderStudy();
  } else if (action === 'export') exportData();
  else if (action === 'import') $('#import-file')?.click();
  else if (action === 'speak') speak(actionButton.dataset.word || '');
  else if (action === 'load-more') {
    app.ui.browse.limit += 100;
    renderBrowseList();
  } else if (action === 'browse-unit') {
    app.ui.browse.unit = actionButton.dataset.unit || '';
    renderBrowse();
  }
}

function onKeyDown(event) {
  if (app.ui.view !== 'study' || !app.session) return;
  const inInput = ['INPUT', 'TEXTAREA'].includes(event.target.tagName);
  if (inInput) {
    if (event.key === 'Enter' && app.ui.phase === 'front') {
      event.preventDefault();
      checkAnswer();
    }
    return;
  }
  if (app.ui.phase === 'front') {
    if ((event.code === 'Space' || event.key === 'Enter') && app.session.queue[app.session.index]?.dir === 'e2c') {
      event.preventDefault();
      app.ui.phase = 'answer';
      renderStudy();
    }
    return;
  }
  if (['1', '2', '3', '4'].includes(event.key)) {
    event.preventDefault();
    grade(Number(event.key));
  }
}

function renderStudy() {
  const root = $('#view-study');
  if (app.session) renderSession(root);
  else if (app.ui.lastSummary) renderSummary(root);
  else renderStart(root);
}

function renderStart(root) {
  const day = todayDaily();
  const due = dueCount();
  const remain = remainingNew(app.settings, day);
  const mistakes = mistakeCards().length;
  const done = day.new + day.review;
  root.innerHTML = `
    <h2>今天</h2>
    <div class="stat-grid">
      <div class="stat"><b>${due}</b><span>到期复习</span></div>
      <div class="stat"><b>${remain}</b><span>剩余新词</span></div>
      <div class="stat"><b>${done}</b><span>今日已完成</span></div>
    </div>
    <div class="card">
      <p class="muted small">每次约 ${app.settings.sessionMinutes} 分钟 · 每天 ${app.settings.newPerDay} 个新词</p>
      <div class="actions">
        <button class="primary" data-action="start" ${due + remain === 0 ? 'disabled' : ''}>开始学习</button>
        ${mistakes ? `<button data-action="start-mistakes">只练错词（${mistakes}）</button>` : ''}
      </div>
      ${due + remain === 0 ? '<p class="muted small">今天的卡片已清空，明天再来。</p>' : ''}
    </div>
  `;
}

function renderSummary(root) {
  const summary = app.ui.lastSummary;
  const total = summary.new + summary.review;
  const accuracy = total ? Math.round((summary.correct / total) * 100) : 0;
  root.innerHTML = `
    <h2>本次完成</h2>
    <div class="stat-grid">
      <div class="stat"><b>${summary.new}</b><span>新学</span></div>
      <div class="stat"><b>${summary.review}</b><span>复习</span></div>
      <div class="stat"><b>${accuracy}%</b><span>正确率</span></div>
      <div class="stat"><b>${summary.again}</b><span>重来</span></div>
    </div>
    <div class="actions">
      <button class="primary" data-action="again-session">再来一组</button>
      <button class="ghost" data-action="clear-summary">返回</button>
    </div>
  `;
}

function renderSession(root) {
  const session = app.session;
  const card = session.queue[session.index];
  if (!card) {
    endSession();
    return;
  }
  const remaining = session.queue.length - session.index;
  const percent = session.done + remaining ? Math.round((session.done / (session.done + remaining)) * 100) : 100;
  root.innerHTML = `
    <div class="session-head">
      <div class="progress"><i style="width:${percent}%"></i></div>
      <span>${session.done} / ${session.done + remaining}</span>
    </div>
    <div class="card">${cardHtml(card)}</div>
    <div class="actions">
      <button class="ghost small" data-action="end">结束本次</button>
    </div>
  `;
  const input = $('#answer');
  if (input && window.matchMedia('(pointer: fine)').matches) input.focus();
}

function speakButton(word) {
  if (!canSpeak()) return '';
  return `<button class="speak" data-action="speak" data-word="${esc(word)}" type="button">发音</button>`;
}

function markBadge(mark) {
  if (mark === '△') return '<span class="badge delta">新增</span>';
  if (mark === '*') return '<span class="badge star">理解</span>';
  return '';
}

function cardHtml(card) {
  const note = card.note;
  const unit = noteUnit(note);
  const pos = notePos(note);
  const state = app.states[card.id] || newCardState();
  const ipa = note.ipa ? `<span>/${esc(note.ipa)}/</span>` : '';

  if (card.dir === 'e2c') {
    const head = `
      <div class="card-top"><span class="badge">英 → 中</span>${markBadge(note.mark)}<span class="unit">${esc(unit)}</span></div>
      <div class="word">${esc(note.headword)}</div>
      <div class="ipa">${ipa}${speakButton(note.headword)}</div>
    `;
    if (app.ui.phase === 'front') {
      return `${head}
        <p class="muted small">先在心里说出中文意思，再翻开。</p>
        <div class="actions"><button class="primary" data-action="reveal">显示答案</button></div>`;
    }
    const senses = note.senses.map((sense) => `
      <li><span class="p">${esc(sense.pos)}</span><span>${esc(sense.zh)}</span></li>`).join('');
    return `${head}
      <ul class="senses">${senses}</ul>
      <div class="meta">${esc(unit)} · p.${note.senses[0]?.page ?? '—'}</div>
      ${gradeButtons(state, 0)}`;
  }

  const prompt = note.senses.map((sense) => sense.zh).join('；');
  const head = `
    <div class="card-top"><span class="badge">中 → 英</span>${markBadge(note.mark)}<span class="unit">${esc(unit)}</span></div>
    <div class="prompt">${esc(prompt)}</div>
    <div class="pos">${esc(pos)}</div>
  `;
  if (app.ui.phase === 'front') {
    return `${head}
      <div class="answer-row">
        <input id="answer" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文">
        <button class="primary" data-action="check">检查</button>
      </div>
      <div class="actions">
        <button class="ghost small" data-action="hint" id="hint-label">提示 ${app.ui.hintLevel}/3</button>
      </div>
      <div class="hintbox" id="hintbox">${esc(app.ui.hintText)}</div>`;
  }

  const judged = app.ui.judged || { status: 'wrong', expected: note.headword };
  let feedback = '';
  if (judged.status === 'correct') {
    feedback = `<div class="feedback correct">正确${judged.matched && judged.matched.toLowerCase() !== note.headword.toLowerCase() ? `（同义答案：${esc(judged.matched)}）` : ''}</div>`;
  } else if (judged.status === 'near') {
    feedback = `<div class="feedback near">只差一点：你写的是 ${esc(judged.diff.input)}，目标是 ${esc(judged.diff.expected)}
      <div class="diff">${esc(judged.diff.input.slice(0, judged.diff.prefix))}<span class="bad">${esc(judged.diff.input.slice(judged.diff.prefix, judged.diff.input.length - judged.diff.suffix) || '·')}</span>${esc(judged.diff.input.slice(judged.diff.input.length - judged.diff.suffix))} → ${esc(judged.diff.expected)}</div>
    </div>`;
  } else if (judged.status === 'empty') {
    feedback = '<div class="feedback wrong">还没有输入答案。</div>';
  } else {
    feedback = '<div class="feedback wrong">不对，正确答案在下面。</div>';
  }

  const answerLine = `
    <div class="word small">${esc(note.headword)}</div>
    <div class="ipa">${ipa}${speakButton(note.headword)}</div>
    <div class="meta">${esc(unit)} · ${esc(pos)}</div>
  `;

  if (judged.status === 'near') {
    return `${head}${feedback}${answerLine}
      <div class="actions">
        <button class="primary" data-rating="3">算对</button>
        <button data-rating="1">算错</button>
      </div>`;
  }
  return `${head}${feedback}${answerLine}${gradeButtons(state, judged.status === 'correct' ? 3 : 1)}`;
}

function gradeButtons(state, suggest) {
  const labels = [[1, '重来'], [2, '困难'], [3, '良好'], [4, '简单']];
  return `<div class="grade-grid">${labels.map(([rating, label]) => `
    <button class="grade ${suggest === rating ? 'suggest' : ''}" data-rating="${rating}" type="button">
      <span>${label}</span><small>${previewInterval(state, rating, Date.now())}</small>
    </button>`).join('')}</div>`;
}

function startSession({ mistakesOnly = false } = {}) {
  const now = Date.now();
  let queue = [];
  if (mistakesOnly) {
    queue = mistakeCards().slice(0, 50);
  } else {
    queue = buildQueue({
      cards: app.cards,
      states: app.states,
      now,
      newLimit: remainingNew(app.settings, todayDaily()),
      units: app.vocab.units,
      unitFilter: app.settings.units || [],
      excludeStar: Boolean(app.settings.excludeStar),
    }).queue;
  }
  if (!queue.length) {
    toast(mistakesOnly ? '错词本是空的' : '今天没有要复习或新学的卡片');
    return;
  }
  app.ui.lastSummary = null;
  app.session = {
    queue,
    index: 0,
    done: 0,
    startedAt: now,
    deadline: now + app.settings.sessionMinutes * 60000,
    stats: { new: 0, review: 0, correct: 0, again: 0, hints: 0 },
  };
  app.ui.phase = 'front';
  app.ui.judged = null;
  app.ui.hintLevel = 0;
  app.ui.hintText = '';
  if (location.hash !== '#study') {
    location.hash = '#study';
  } else {
    renderStudy();
  }
}

function checkAnswer() {
  const session = app.session;
  if (!session) return;
  const card = session.queue[session.index];
  if (!card || card.dir !== 'c2e') return;
  const input = $('#answer');
  const value = input ? input.value : '';
  app.ui.judged = judge(value, card.note, app.glossIndex, app.wordIndex);
  app.ui.phase = 'answer';
  renderStudy();
}

function showHint() {
  const session = app.session;
  if (!session) return;
  const card = session.queue[session.index];
  if (!card) return;
  app.ui.hintLevel = Math.min(3, app.ui.hintLevel + 1);
  app.ui.hintText = hintFor(card.note, app.ui.hintLevel, noteUnit(card.note));
  const hintbox = $('#hintbox');
  if (hintbox) hintbox.textContent = app.ui.hintText;
  const label = $('#hint-label');
  if (label) label.textContent = `提示 ${app.ui.hintLevel}/3`;
}

function grade(rating) {
  const session = app.session;
  if (!session) return;
  const card = session.queue[session.index];
  if (!card) return;
  if (![1, 2, 3, 4].includes(rating)) return;

  const now = Date.now();
  const previous = app.states[card.id];
  const wasNew = !previous;
  const next = schedule(previous || newCardState(), rating, now);
  next.hints = (next.hints || 0) + app.ui.hintLevel;
  app.states[card.id] = next;
  persistStates();

  const day = todayDaily();
  if (wasNew) day.new += 1;
  else day.review += 1;
  if (rating >= 3) day.correct += 1;
  if (rating === 1) day.again += 1;
  day.hints = (day.hints || 0) + app.ui.hintLevel;
  persistDaily();

  session.done += 1;
  if (wasNew) session.stats.new += 1;
  else session.stats.review += 1;
  if (rating >= 3) session.stats.correct += 1;
  if (rating === 1) session.stats.again += 1;
  session.stats.hints += app.ui.hintLevel;

  if (rating === 1) session.queue.push(card);
  session.index += 1;

  app.ui.phase = 'front';
  app.ui.judged = null;
  app.ui.hintLevel = 0;
  app.ui.hintText = '';

  if (now >= session.deadline || session.index >= session.queue.length) endSession();
  else renderStudy();
}

function endSession() {
  const session = app.session;
  if (!session) return;
  app.ui.lastSummary = { ...session.stats };
  app.session = null;
  app.store.flush();
  renderStudy();
}

function unitProgress() {
  return app.vocab.units.map((unit) => {
    const notes = app.vocab.notes.filter((note) => noteUnit(note) === unit);
    let studied = 0;
    let mastered = 0;
    for (const note of notes) {
      const state = app.states[`${note.id}:e2c`];
      if (state) studied += 1;
      if (state && state.goodStreak >= 2) mastered += 1;
    }
    return { unit, total: notes.length, studied, mastered };
  });
}

function renderBrowse() {
  const root = $('#view-browse');
  const browse = app.ui.browse;
  const unitOptions = app.vocab.units.map((unit) => `<option value="${unit}" ${browse.unit === unit ? 'selected' : ''}>${unit}</option>`).join('');
  const marks = [
    ['', '全部'],
    ['plain', '普通'],
    ['delta', '△ 新增'],
    ['star', '* 理解'],
  ];
  root.innerHTML = `
    <div class="filters">
      <select id="browse-unit" aria-label="按单元筛选">
        <option value="">全部单元</option>
        ${unitOptions}
      </select>
      ${marks.map(([value, label]) => `<button class="chip ${browse.mark === value ? 'active' : ''}" data-bmark="${value}">${label}</button>`).join('')}
    </div>
    <input type="search" id="browse-q" placeholder="搜索英文或中文" value="${esc(browse.q)}">
    <p class="muted small" id="browse-count"></p>
    <div class="rowlist" id="browse-list"></div>
    <div class="actions" id="browse-more"></div>
  `;
  $('#browse-unit').addEventListener('change', (event) => {
    app.ui.browse.unit = event.target.value;
    app.ui.browse.limit = 100;
    renderBrowseList();
  });
  $$('[data-bmark]').forEach((chip) => {
    chip.addEventListener('click', () => {
      app.ui.browse.mark = chip.dataset.bmark;
      app.ui.browse.limit = 100;
      $$('[data-bmark]').forEach((item) => item.classList.toggle('active', item === chip));
      renderBrowseList();
    });
  });
  let searchTimer = null;
  $('#browse-q').addEventListener('input', (event) => {
    const value = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      app.ui.browse.q = value.trim();
      app.ui.browse.limit = 100;
      renderBrowseList();
    }, 150);
  });
  renderBrowseList();
}

function filteredNotes() {
  const browse = app.ui.browse;
  return app.vocab.notes.filter((note) => {
    if (browse.unit && noteUnit(note) !== browse.unit) return false;
    if (browse.mark === 'plain' && note.mark) return false;
    if (browse.mark === 'delta' && note.mark !== '△') return false;
    if (browse.mark === 'star' && note.mark !== '*') return false;
    if (browse.q) {
      const query = browse.q.toLowerCase();
      const inWord = note.headword.toLowerCase().includes(query);
      const inGloss = note.senses.some((sense) => sense.zh.includes(browse.q));
      if (!inWord && !inGloss) return false;
    }
    return true;
  });
}

function renderBrowseList() {
  const notes = filteredNotes();
  const browse = app.ui.browse;
  const shown = notes.slice(0, browse.limit);
  $('#browse-count').textContent = `共 ${notes.length} 个词条`;
  $('#browse-list').innerHTML = shown.map((note) => `
    <div class="rowitem">
      <div>
        <b>${esc(note.headword)}</b>
        <span class="muted small">${note.ipa ? `/${esc(note.ipa)}/` : ''}</span>
        <div class="zh">${esc(note.senses[0]?.pos || '')} ${esc(note.senses.map((sense) => sense.zh).join('；'))}</div>
      </div>
      <div class="unit">${esc(noteUnit(note))}${note.mark === '△' ? ' · △' : note.mark === '*' ? ' · *' : ''}</div>
    </div>`).join('');
  $('#browse-more').innerHTML = notes.length > shown.length
    ? `<button data-action="load-more">加载更多（${notes.length - shown.length}）</button>`
    : '';
}

function renderStats() {
  const root = $('#view-stats');
  const day = todayDaily();
  const total = day.new + day.review;
  const accuracy = total ? Math.round((day.correct / total) * 100) : 0;
  const streak = streakDays();
  const mistakes = mistakeCards();
  const leeches = leechCards();
  const progress = unitProgress();
  const week = lastSevenDays();

  root.innerHTML = `
    <div class="stat-grid">
      <div class="stat"><b>${day.new}</b><span>今日新学</span></div>
      <div class="stat"><b>${day.review}</b><span>今日复习</span></div>
      <div class="stat"><b>${accuracy}%</b><span>今日正确率</span></div>
      <div class="stat"><b>${streak}</b><span>连续天数</span></div>
    </div>

    <h3>最近 7 天</h3>
    <div class="week">
      ${week.map((item) => `
        <div class="bar" title="${item.key}: ${item.total} 张">
          <i style="height:${item.height}%"></i>
          <span>${item.label}</span>
        </div>`).join('')}
    </div>

    <h3>单元进度</h3>
    <div>
      ${progress.map((item) => `
        <div class="unit-row">
          <span>${item.unit}</span>
          <span class="bar"><i style="width:${item.total ? Math.round((item.studied / item.total) * 100) : 0}%"></i></span>
          <span class="muted">${item.studied}/${item.total}</span>
        </div>`).join('')}
    </div>

    <h3>错词本（${mistakes.length}）</h3>
    ${mistakes.length
      ? `<div class="rowlist">${mistakes.slice(0, 20).map((card) => `
          <div class="rowitem"><div><b>${esc(card.note.headword)}</b><div class="zh">${esc(card.note.senses.map((sense) => sense.zh).join('；'))}</div></div><span class="unit">${esc(noteUnit(card.note))}</span></div>`).join('')}</div>
        <div class="actions"><button data-action="start-mistakes">只练错词</button></div>`
      : '<p class="muted small">还没有错词，保持住。</p>'}

    ${leeches.length ? `<h3>顽固词（${leeches.length}）</h3>
      <div class="rowlist">${leeches.map((card) => `
        <div class="rowitem"><div><b>${esc(card.note.headword)}</b><div class="zh">${esc(card.note.senses.map((sense) => sense.zh).join('；'))}</div></div><span class="unit">${esc(noteUnit(card.note))}</span></div>`).join('')}</div>` : ''}

    <h3>设置</h3>
    <div class="settings">
      <label>每日新词 <input type="number" id="set-new" min="0" max="100" value="${app.settings.newPerDay}"></label>
      <label>单次时长（分钟） <input type="number" id="set-min" min="5" max="60" value="${app.settings.sessionMinutes}"></label>
      <label>排除 * 理解词 <input type="checkbox" id="set-star" ${app.settings.excludeStar ? 'checked' : ''}></label>
      <label>发音 <input type="checkbox" id="set-tts" ${app.settings.tts ? 'checked' : ''}></label>
    </div>

    <h3>数据</h3>
    <div class="row">
      <button data-action="export">导出备份</button>
      <button data-action="import">导入备份</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div>
    <p class="muted small">数据只保存在本浏览器。换手机或清理缓存前，请先导出。</p>
  `;

  $('#set-new').addEventListener('change', (event) => {
    app.settings.newPerDay = clampInt(event.target.value, 0, 100, app.settings.newPerDay);
    persistSettings();
    toast('已保存');
  });
  $('#set-min').addEventListener('change', (event) => {
    app.settings.sessionMinutes = clampInt(event.target.value, 5, 60, app.settings.sessionMinutes);
    persistSettings();
    toast('已保存');
  });
  $('#set-star').addEventListener('change', (event) => {
    app.settings.excludeStar = event.target.checked;
    persistSettings();
  });
  $('#set-tts').addEventListener('change', (event) => {
    app.settings.tts = event.target.checked;
    persistSettings();
  });
  $('#import-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const payload = parseExport(await file.text());
      app.ui.importPayload = payload;
      $('#import-summary').textContent = `包含 ${Object.keys(payload.states).length} 张卡片状态，导出于 ${payload.exportedAt || '未知'}。`;
      $('#import-dialog').showModal();
    } catch (error) {
      toast(error.message);
    }
  });
}

function lastSevenDays() {
  const items = [];
  const cursor = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const date = new Date(cursor);
    date.setDate(cursor.getDate() - i);
    const key = dateKey(date);
    const day = app.daily[key] || { new: 0, review: 0 };
    items.push({
      key,
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      total: (day.new || 0) + (day.review || 0),
    });
  }
  const max = Math.max(1, ...items.map((item) => item.total));
  for (const item of items) item.height = Math.round((item.total / max) * 100);
  return items;
}

function mergeDaily(current, incoming) {
  const merged = { ...current };
  for (const [key, day] of Object.entries(incoming)) {
    const local = merged[key] || {};
    merged[key] = {
      new: Math.max(local.new || 0, day.new || 0),
      review: Math.max(local.review || 0, day.review || 0),
      correct: Math.max(local.correct || 0, day.correct || 0),
      again: Math.max(local.again || 0, day.again || 0),
      hints: Math.max(local.hints || 0, day.hints || 0),
    };
  }
  return merged;
}

function importData(mode) {
  const payload = app.ui.importPayload;
  if (!payload) return;
  app.session = null;
  app.ui.lastSummary = null;
  if (mode === 'overwrite') {
    app.states = payload.states || {};
    app.settings = { ...DEFAULT_SETTINGS, ...payload.settings };
    app.daily = payload.daily || {};
  } else {
    app.states = mergeStates(app.states, payload.states || {});
    app.settings = { ...DEFAULT_SETTINGS, ...payload.settings, ...app.settings };
    app.daily = mergeDaily(app.daily, payload.daily || {});
  }
  persistStates();
  persistDaily();
  persistSettings();
  app.store.flush();
  $('#import-dialog').close();
  app.ui.importPayload = null;
  toast(mode === 'overwrite' ? '已覆盖导入' : '已合并导入');
  route();
}

function exportData() {
  const payload = makeExport({ states: app.states, settings: app.settings, daily: app.daily });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `word-cards-${dateKey()}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setupInstallPrompt() {
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    const button = $('#install-btn');
    button.hidden = false;
    button.onclick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      button.hidden = true;
    };
  });
  window.addEventListener('appinstalled', () => {
    $('#install-btn').hidden = true;
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js');
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            toast('已更新到新版本，下次打开生效');
          }
        });
      });
    } catch {
      /* offline support is optional */
    }
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

init();
