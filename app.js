/* CramKit app: UI wiring, AI enhance, quiz interaction, export.
 * All study analysis runs locally in the browser via engine.js.
 * AI enhance is optional: free Pollinations text API (no key) by default,
 * or bring-your-own-key against any OpenAI-compatible endpoint.
 * The key, when given, is stored only in this browser's localStorage
 * and is sent only to the endpoint the user configures.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    analysis: null,          // offline engine result
    aiAnalysis: null,        // AI-enhanced result (same shape, subset)
    aiMode: 'offline',       // 'offline' | 'ai'
    aiProvider: 'pollinations',
    quizAnswers: {},         // question index -> chosen option
    cardIndex: 0,
    cardFlipped: false,
    sampleId: null,          // 'calculus' | 'biology' when a sample was loaded
    deckId: null,            // SRS deck id for the current notes
    srsStore: null,          // CramKitSRS store (localStorage-backed)
    review: null,            // current review session { queue, idx, graded, again }
    retryMode: false,        // quiz is showing the weak-items retry set
    retryTerms: []           // terms the retry quiz covers
  };

  /* --- SM-2 review / exports / retry / exam plan (GenHacks build) --- */
  function srs() {
    if (!state.srsStore) state.srsStore = CramKitSRS.loadStore(window.localStorage);
    return state.srsStore;
  }
  function saveSrs() { CramKitSRS.saveStore(window.localStorage, srs()); }
  function deckCards() {
    /* [{ term, state }] for the current deck's definitions. */
    var a = currentAnalysis();
    if (!a || !state.deckId) return [];
    var deck = CramKitSRS.getDeck(srs(), state.deckId);
    return a.definitions.map(function (d) {
      return { term: d.term, def: d.definition, state: CramKitSRS.cardState(deck, d.term) };
    });
  }
  function dueCount() { return CramKitSRS.countDue(deckCards(), Date.now()); }
  function getExamDate() {
    try { return localStorage.getItem('cramkit-exam-date') || ''; } catch (e) { return ''; }
  }
  function setExamDate(iso) {
    try {
      if (iso) localStorage.setItem('cramkit-exam-date', iso);
      else localStorage.removeItem('cramkit-exam-date');
    } catch (e) { /* private mode */ }
  }

  /* ---------- helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  /* Math in text: typeset $...$ / $$...$$ spans (CramKitMath, math.js),
     falling back to plain escaped text when the module is missing or
     the LaTeX is invalid — never blank, never a crash. */
  function mathHtml(text) {
    if (typeof CramKitMath !== 'undefined' && CramKitMath.renderMathInText) {
      try { return CramKitMath.renderMathInText(text); } catch (e) { /* fall through */ }
    }
    return esc(text);
  }
  function mathEl(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    n.innerHTML = mathHtml(text);
    return n;
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { t.classList.remove('show'); }, 5000);
  }

  function reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* The dealt moment (line-carries-colour) collects its blocks once at mount,
     so re-mount it whenever the sheet's DOM changes or a tab switches. */
  function remountMoment() {
    if (typeof window.__cramkitRemountMoment === 'function') {
      try { window.__cramkitRemountMoment(); } catch (e) { /* decorative only */ }
    }
  }

  /* A chapter heading with its mono numeral: the sheet reads in order, 01–05. */
  function chH3(num, text) {
    var h = document.createElement('h3');
    var n = document.createElement('span');
    n.className = 'ch-num';
    n.textContent = num;
    h.appendChild(n);
    h.appendChild(document.createTextNode(text));
    return h;
  }
  function wordStats(text) {
    var words = (text.match(/\S+/g) || []).length;
    $('wordCount').textContent = words.toLocaleString() + ' words, ~' +
      Math.max(1, Math.round(words / 200)) + ' min read';
  }

  /* ---------- analysis ---------- */
  function currentAnalysis() {
    return state.aiMode === 'ai' && state.aiAnalysis ? state.aiAnalysis : state.analysis;
  }

  function generate() {
    var text = $('notesInput').value.trim();
    if (text.length < 80) {
      toast('Paste a bit more material first, at least a paragraph or two.');
      return;
    }
    /* A sample deck only counts as a sample while the text still is the
       sample — edited notes are a fresh deck with no seeded history. */
    var sample = state.sampleId && CramKitSamples.find(function (x) { return x.id === state.sampleId; });
    if (!sample || sample.text !== text) state.sampleId = null;
    state.analysis = CramKitEngine.analyze(text);
    state.aiAnalysis = null;
    state.aiMode = 'offline';
    state.quizAnswers = {};
    state.cardIndex = 0;
    state.retryMode = false;
    state.retryTerms = [];
    state.review = null;
    /* --- SM-2: identify the deck and seed its review history once. --- */
    state.deckId = CramKitSRS.deckId(state.sampleId, text);
    CramKitSRS.ensureSeeded(srs(), state.deckId,
      state.analysis.definitions.map(function (d) { return d.term; }),
      !!state.sampleId, Date.now());
    saveSrs();
    $('aiBadge').textContent = 'Offline engine';
    $('aiBadge').className = 'badge offline';
    try { localStorage.setItem('cramkit-notes', text); } catch (e) { /* private mode */ }
    renderAll();
    toast('Cram sheet + quiz ready: ' + state.analysis.definitions.length +
      ' definitions, ' + state.analysis.formulas.length + ' formulas found.');
    switchTab('sheet');
    remountMoment();
    $('results').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  /* ---------- rendering ---------- */
  function renderAll() {
    var a = currentAnalysis();
    if (!a) return;
    renderSheet(a);
    renderQuiz(a);
    renderCards(a);
    $('exportBar').style.display = 'flex';
    $('emptyState').style.display = 'none';
    $('resultsBody').style.display = 'block';
    syncVersionButtons();
    remountMoment();
  }

  /* Only the version switch that makes sense right now is shown:
     "Back to offline version" only in AI mode, "Show AI version" only
     when an AI version already exists. The main "AI enhance" button
     is what creates the AI version the first time. */
  function syncVersionButtons() {
    var hasAi = !!state.aiAnalysis;
    $('offlineBtn').style.display = state.aiMode === 'ai' ? '' : 'none';
    $('aiToggle').style.display = (state.aiMode === 'offline' && hasAi) ? '' : 'none';
    if (state.aiMode === 'offline' && hasAi) $('aiToggle').textContent = 'Show AI version';
  }

  function renderSheet(a) {
    var box = $('sheetView');
    box.innerHTML = '';

    var h = el('h2', null, 'Cram Sheet');
    box.appendChild(h);
    var meta = el('p', 'meta', a.wordCount.toLocaleString() + ' words analysed, ' +
      a.definitions.length + ' definitions, ' + a.formulas.length + ' formulas, ' +
      (state.aiMode === 'ai' ? 'AI-enhanced' : 'offline engine'));
    box.appendChild(meta);

    /* --- Exam plan: countdown + daily target in the sheet header. --- */
    var examISO = getExamDate();
    if (examISO) {
      var days = CramKitPlan.daysUntil(examISO, new Date());
      var plan = CramKitPlan.buildPlan({ due: dueCount(), daysLeft: days, today: new Date() });
      var target = plan ? CramKitPlan.todayTarget(plan) : null;
      var cd = el('p', 'countdown', CramKitPlan.countdownLabel(days) +
        (target ? ' · ' + CramKitPlan.targetLabel(target) : ''));
      box.appendChild(cd);
    }

    // Key concepts
    var sec = el('section');
    sec.appendChild(chH3('01', 'Key concepts'));
    var chips = el('div', 'chips');
    a.concepts.forEach(function (c) {
      var chip = mathEl('span', 'chip', c.term);
      chip.title = c.example || '';
      chips.appendChild(chip);
    });
    sec.appendChild(chips);
    box.appendChild(sec);

    // Definitions
    if (a.definitions.length) {
      sec = el('section');
      sec.appendChild(chH3('02', 'Definitions'));
      var dl = el('dl', 'defs');
      a.definitions.forEach(function (d) {
        dl.appendChild(mathEl('dt', null, d.term));
        dl.appendChild(mathEl('dd', null, d.definition));
      });
      sec.appendChild(dl);
      box.appendChild(sec);
    }

    // Formulas — plain formulas stay in <pre>; a formula with $...$
    // becomes a typeset block (same paper surface, normal wrapping).
    if (a.formulas.length) {
      sec = el('section');
      sec.appendChild(chH3('03', 'Formulas'));
      a.formulas.forEach(function (f) {
        if (typeof CramKitMath !== 'undefined' && CramKitMath.containsMath &&
            CramKitMath.containsMath(f.formula)) {
          var fdiv = mathEl('div', 'formula formula--math', f.formula);
          sec.appendChild(fdiv);
        } else {
          sec.appendChild(el('pre', 'formula', f.formula));
        }
      });
      box.appendChild(sec);
    }

    // Summary
    if (a.summary.length) {
      sec = el('section');
      sec.appendChild(chH3('04', 'Summary: the 5 sentences that matter most'));
      var ol = el('ol', 'summary');
      a.summary.forEach(function (s) { ol.appendChild(mathEl('li', null, s)); });
      sec.appendChild(ol);
      box.appendChild(sec);
    }

    // Checklist
    sec = el('section');
    sec.appendChild(chH3('05', 'Before the exam, check you can…'));
    var ul = el('ul', 'checklist');
    a.definitions.slice(0, 6).forEach(function (d) {
      var li = el('li');
      var label = document.createElement('label');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      label.appendChild(cb);
      var txt = mathEl('span', null, ' Define \u201c' + d.term + '\u201d without looking');
      label.appendChild(txt);
      li.appendChild(label);
      ul.appendChild(li);
    });
    if (!a.definitions.length) ul.appendChild(el('li', null, 'Explain the main idea of these notes in 3 sentences.'));
    sec.appendChild(ul);
    box.appendChild(sec);

    /* --- Exam plan: day-by-day checklist spreading due reviews. --- */
    if (examISO) {
      var plan2 = CramKitPlan.buildPlan({ due: dueCount(), daysLeft: CramKitPlan.daysUntil(examISO, new Date()), today: new Date() });
      if (plan2) {
        sec = el('section');
        sec.appendChild(chH3('06', 'Your study plan'));
        var planList = el('ul', 'plan-list');
        var doneKey = 'cramkit-plan-done';
        var done = {};
        try { done = JSON.parse(localStorage.getItem(doneKey) || '{}')[examISO] || {}; } catch (e) { done = {}; }
        plan2.rows.forEach(function (row, idx) {
          var li = el('li', 'plan-row' + (row.examDay ? ' plan-row--exam' : ''));
          var label = document.createElement('label');
          var cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = !!done[idx];
          cb.addEventListener('change', function () {
            var all = {};
            try { all = JSON.parse(localStorage.getItem(doneKey) || '{}'); } catch (e) { all = {}; }
            all[examISO] = all[examISO] || {};
            all[examISO][idx] = cb.checked;
            try { localStorage.setItem(doneKey, JSON.stringify(all)); } catch (e) { /* private mode */ }
          });
          label.appendChild(cb);
          var txt = document.createElement('span');
          txt.innerHTML = '<span class="plan-date">' + esc(row.label) + '</span> — ' +
            (row.examDay ? esc(row.note) :
              (row.cards === 1 ? '1 due card' : row.cards + ' due cards') +
              (row.quiz ? ' + 1 quiz' : '') +
              (row.note ? ' · ' + esc(row.note) : ''));
          label.appendChild(txt);
          li.appendChild(label);
          planList.appendChild(li);
        });
        sec.appendChild(planList);
        box.appendChild(sec);
      }
    }
  }

  function renderQuiz(a) {
    var box = $('quizView');
    box.innerHTML = '';
    box.appendChild(el('h2', null, state.retryMode ? 'Retry: your mistakes' : 'Practice Quiz'));
    var score = el('p', 'meta', 'Answer all ' + a.quiz.length + ' questions. Click an option to check it instantly.');
    score.id = 'quizScore';
    score.setAttribute('aria-live', 'polite');
    box.appendChild(score);
    if (!a.quiz.length) {
      box.appendChild(el('p', 'meta', 'Not enough definitions in these notes to build a quiz yet. Try the AI enhance, or paste more material with clear definitions.'));
      return;
    }
    a.quiz.forEach(function (q, i) {
      var card = el('div', 'qcard');
      card.appendChild(mathEl('p', 'qtext', (i + 1) + '. ' + q.question));
      var opts = el('div', 'opts');
      q.options.forEach(function (opt) {
        var b = mathEl('button', 'opt', opt);
        /* The answer is matched on the raw option text, not on the
           rendered text: typeset math has no $...$ in textContent. */
        b.setAttribute('data-value', opt);
        b.addEventListener('click', function () { answerQuestion(i, opt, b, card, q); });
        opts.appendChild(b);
      });
      card.appendChild(opts);
      var fb = el('p', 'feedback');
      fb.id = 'fb-' + i;
      card.appendChild(fb);
      box.appendChild(card);
    });
    /* --- Retry my mistakes: adaptive quiz from weak terms only. --- */
    var retryBox = el('div', 'retry-box');
    retryBox.id = 'retryBox';
    box.appendChild(retryBox);
    renderRetryButton();
    var retry = el('button', 'btn btn--secondary', 'Shuffle & retry');
    retry.addEventListener('click', function () {
      state.retryMode = false;
      state.retryTerms = [];
      state.analysis.quiz = CramKitEngine.buildQuiz(
        state.analysis.definitions, state.analysis.keywords,
        CramKitEngine.splitSentences($('notesInput').value), 8);
      state.quizAnswers = {};
      renderQuiz(state.analysis);
    });
    box.appendChild(retry);
    if (state.retryMode) {
      var back = el('button', 'btn btn--ghost', 'Back to the full quiz');
      back.addEventListener('click', function () {
        state.retryMode = false;
        state.retryTerms = [];
        state.analysis.quiz = CramKitEngine.buildQuiz(
          state.analysis.definitions, state.analysis.keywords,
          CramKitEngine.splitSentences($('notesInput').value), 8);
        state.quizAnswers = {};
        renderQuiz(state.analysis);
      });
      box.appendChild(back);
    }
  }

  /* Shows "Retry my mistakes (N)" once any term is weak. N shrinks as
     the student improves, because weakTerms only keeps terms still
     answered wrong at least as often as right. */
  function renderRetryButton() {
    var box = $('retryBox');
    if (!box) return;
    box.innerHTML = '';
    var a = currentAnalysis();
    if (!a) return;
    var weak = CramKitSRS.weakTerms(srs(),
      a.definitions.map(function (d) { return d.term; }));
    if (!weak.length) return;
    var btn = el('button', 'btn btn--primary', 'Retry my mistakes (' + weak.length + ')');
    btn.addEventListener('click', function () {
      var weakDefs = state.analysis.definitions.filter(function (d) {
        return weak.indexOf(d.term) !== -1;
      });
      state.retryMode = true;
      state.retryTerms = weak;
      /* Fresh quiz from only the weak items: new question types and
         reshuffled distractors, via the existing generator. */
      state.analysis.quiz = CramKitEngine.buildQuiz(
        weakDefs, state.analysis.keywords,
        CramKitEngine.splitSentences($('notesInput').value),
        Math.min(8, weakDefs.length));
      state.quizAnswers = {};
      renderQuiz(state.analysis);
      toast('Retrying ' + weakDefs.length + ' weak term' + (weakDefs.length === 1 ? '' : 's') + '.');
    });
    box.appendChild(btn);
    box.appendChild(el('p', 'meta', 'Built from the terms you missed — it shrinks as you improve.'));
  }

  function answerQuestion(i, opt, btn, card, q) {
    if (state.quizAnswers[i] !== undefined) return;
    state.quizAnswers[i] = opt;
    var correct = opt === q.answer;
    /* --- Record per-term accuracy for the adaptive retry quiz. --- */
    if (q.term) {
      CramKitSRS.recordAccuracy(srs(), q.term, correct);
      saveSrs();
    }
    btn.classList.add(correct ? 'correct' : 'wrong');
    var btns = card.querySelectorAll('.opt');
    btns.forEach(function (b) {
      b.disabled = true;
      if (b.getAttribute('data-value') === q.answer) b.classList.add('correct');
    });
    var fb = $('fb-' + i);
    var expl = (q.explanation || '').replace(/^Correct\s*[—–-]\s*/i, '');
    fb.innerHTML = mathHtml(((correct ? 'Correct. ' : 'Not quite. ') + expl).replace(/\s+$/, ''));
    fb.className = 'feedback ' + (correct ? 'good' : 'bad');
    updateScore();
  }

  function updateScore() {
    var a = currentAnalysis();
    var answered = Object.keys(state.quizAnswers).length;
    var right = 0;
    Object.keys(state.quizAnswers).forEach(function (i) {
      if (state.quizAnswers[i] === a.quiz[i].answer) right++;
    });
    var s = $('quizScore');
    if (s) s.textContent = 'Score: ' + right + ' / ' + answered + ' answered (' + a.quiz.length + ' questions)';
    if (answered === a.quiz.length) renderRetryButton();
  }

  /* --- SM-2 review session: recall, flip, grade Again/Hard/Good/Easy. --- */
  function startReviewSession(all) {
    var cards = deckCards();
    var queue = all ? cards : CramKitSRS.dueQueue(cards, Date.now());
    state.review = {
      deckId: state.deckId,
      queue: queue.map(function (c) { return c.term; }),
      idx: 0,
      graded: 0,
      again: 0,
      flipped: false,
      done: false,
      lastNext: ''
    };
  }

  function renderCards(a) {
    var box = $('cardsView');
    box.innerHTML = '';
    box.appendChild(el('h2', null, 'Review'));
    if (!a.definitions.length) {
      box.appendChild(el('p', 'meta', 'No definitions found to turn into flashcards yet.'));
      return;
    }
    var cards = deckCards();
    var now = Date.now();
    var due = CramKitSRS.dueQueue(cards, now);
    var leeches = cards.filter(function (c) { return CramKitSRS.isLeech(c.state); }).length;
    var news = cards.filter(function (c) { return CramKitSRS.isNew(c.state); }).length;

    var banner = el('p', 'due-banner',
      'Due today: ' + due.length + ' card' + (due.length === 1 ? '' : 's') +
      ' · ' + news + ' new' + (leeches ? ' · ' + leeches + ' leech' + (leeches === 1 ? '' : 'es') : ''));
    box.appendChild(banner);

    if (!state.review || state.review.deckId !== state.deckId) startReviewSession(false);
    var session = state.review;

    if (!due.length && !session.queue.length) {
      box.appendChild(el('p', 'meta', 'All caught up. Nothing is due — come back tomorrow, or review the whole deck now.'));
      var againBtn = el('button', 'btn btn--secondary', 'Review all ' + cards.length + ' cards');
      againBtn.addEventListener('click', function () {
        startReviewSession(true);
        renderCards(currentAnalysis());
      });
      box.appendChild(againBtn);
      updateReviewBadge();
      return;
    }
    if (session.done) {
      var done = el('p', 'meta', 'Session complete — ' + session.graded + ' reviewed' +
        (session.again ? ', ' + session.again + ' marked Again' : '') + '.');
      box.appendChild(done);
      var more = el('button', 'btn btn--primary', 'Back to the cram sheet');
      more.addEventListener('click', function () { switchTab('sheet'); });
      box.appendChild(more);
      updateReviewBadge();
      return;
    }

    var term = session.queue[session.idx];
    var def = a.definitions.filter(function (d) { return d.term === term; })[0];
    if (!def) { /* card left the deck (AI switch): skip it */
      session.idx++;
      if (session.idx >= session.queue.length) session.done = true;
      renderCards(a);
      return;
    }
    var cardState = CramKitSRS.cardState(CramKitSRS.getDeck(srs(), state.deckId), term);

    var wrap = el('div', 'cardwrap');
    var card = el('div', 'flashcard');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    var front = el('div', 'face front');
    var back = el('div', 'face back');
    /* One wrapper span per face: .face is a flex container, and flex
       drops the whitespace between a text run and a math span, so
       "form $ax^2$" would read as "formax²". A single child keeps the
       text and the math in one inline formatting context. */
    front.innerHTML = '<span class="face-text">' + mathHtml(def.term) + '</span>';
    back.innerHTML = '<span class="face-text">' + mathHtml(def.definition) + '</span>';
    card.appendChild(front);
    card.appendChild(back);
    function flip() {
      session.flipped = !session.flipped;
      card.classList.toggle('flipped', session.flipped);
      gradeRow.style.display = session.flipped ? 'flex' : 'none';
      hint.textContent = session.flipped
        ? 'How well did you remember it? Press 1–4 to grade.'
        : 'Click the card to flip it, then grade yourself.';
    }
    card.addEventListener('click', flip);
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    });
    wrap.appendChild(card);
    box.appendChild(wrap);

    /* Badges: New / Leech / due status, plus the card's current interval. */
    var badges = el('p', 'card-badges');
    if (CramKitSRS.isNew(cardState)) badges.appendChild(el('span', 'badge-new', 'New'));
    if (CramKitSRS.isLeech(cardState)) badges.appendChild(el('span', 'badge-leech', 'Leech — failed 3+ times'));
    badges.appendChild(el('span', 'badge-due', CramKitSRS.dueLabel(cardState, now)));
    if (!CramKitSRS.isNew(cardState)) {
      badges.appendChild(el('span', 'badge-due', 'Interval ' + CramKitSRS.intervalLabel(cardState.interval) + ' · ease ' + cardState.ef.toFixed(2)));
    }
    box.appendChild(badges);

    var gradeRow = el('div', 'grade-row');
    gradeRow.style.display = 'none';
    ['again', 'hard', 'good', 'easy'].forEach(function (g) {
      var preview = CramKitSRS.grade(cardState, g, now);
      var b = el('button', 'btn btn--sm grade-btn grade-' + g,
        g.charAt(0).toUpperCase() + g.slice(1) + ' · ' + CramKitSRS.intervalLabel(preview.interval));
      b.addEventListener('click', function () { gradeCurrentCard(g); });
      gradeRow.appendChild(b);
    });
    box.appendChild(gradeRow);

    var hint = el('p', 'meta', 'Click the card to flip it, then grade yourself.');
    box.appendChild(hint);
    var prog = el('p', 'meta', 'Reviewed ' + session.graded + ' of ' + session.queue.length +
      (session.again ? ' · ' + session.again + ' Again' : '') +
      (session.lastNext ? ' · ' + session.lastNext : ''));
    prog.id = 'reviewProgress';
    box.appendChild(prog);
    updateReviewBadge();
  }

  function gradeCurrentCard(g) {
    var session = state.review;
    if (!session || session.done) return;
    var term = session.queue[session.idx];
    var deck = CramKitSRS.getDeck(srs(), state.deckId);
    var before = CramKitSRS.cardState(deck, term);
    var after = CramKitSRS.grade(before, g, Date.now());
    deck.cards[term] = after;
    saveSrs();
    session.graded++;
    if (g === 'again') session.again++;
    session.lastNext = '"' + term + '" next review: ' + CramKitSRS.intervalLabel(after.interval);
    session.idx++;
    session.flipped = false;
    if (session.idx >= session.queue.length) session.done = true;
    renderCards(currentAnalysis());
    remountMoment();
  }

  /* Due-count badge on the Review tab, so the queue is visible at a glance. */
  function updateReviewBadge() {
    var tab = $('tab-cards');
    if (!tab) return;
    var n = state.analysis ? dueCount() : 0;
    tab.textContent = n > 0 ? 'Review · ' + n + ' due' : 'Review';
  }

  /* ---------- tabs ---------- */
  function switchTab(name) {
    ['sheet', 'quiz', 'cards'].forEach(function (t) {
      var tab = $('tab-' + t);
      tab.classList.toggle('active', t === name);
      tab.setAttribute('aria-selected', t === name ? 'true' : 'false');
      tab.tabIndex = t === name ? 0 : -1;
    });
    // view ids are sheetView/quizView/cardsView
    $('sheetView').style.display = name === 'sheet' ? 'block' : 'none';
    $('quizView').style.display = name === 'quiz' ? 'block' : 'none';
    $('cardsView').style.display = name === 'cards' ? 'block' : 'none';
    // The moment re-collects blocks for the newly visible panel.
    remountMoment();
  }

  /* ---------- AI enhance ---------- */
  function aiPrompt(text) {
    return 'You are a study assistant. Read the course notes below and return ONLY a JSON object, no other text, with these keys:\n' +
      '{"concepts":[{"term":"...","example":"one sentence from the notes using the term"}], ' +
      '"definitions":[{"term":"...","definition":"..."}], ' +
      '"formulas":["..."], ' +
      '"summary":["sentence 1","sentence 2","sentence 3","sentence 4","sentence 5"], ' +
      '"quiz":[{"type":"mcq","question":"...","options":["...","...","...","..."],"answer":"...","explanation":"..."}]}\n' +
      'Rules: 8 quiz questions, each with exactly 4 options and one correct answer; definitions must come from the notes, not invented; formulas exactly as written in the notes; summary sentences copied from the notes.\n\nNOTES:\n' + text.slice(0, 12000);
  }

  function normaliseAiResult(json, fallback) {
    var out = {
      wordCount: fallback.wordCount,
      sentenceCount: fallback.sentenceCount,
      keywords: fallback.keywords,
      concepts: (json.concepts || []).slice(0, 10).map(function (c) {
        return { term: c.term, count: 0, example: c.example || '' };
      }),
      definitions: (json.definitions || []).slice(0, 14),
      formulas: (json.formulas || []).slice(0, 12).map(function (f) { return { formula: String(f), context: '' }; }),
      summary: (json.summary || []).slice(0, 5),
      quiz: (json.quiz || []).slice(0, 8).map(function (q) {
        return { type: q.type || 'mcq', question: q.question, options: q.options, answer: q.answer, explanation: q.explanation || '' };
      }).filter(function (q) { return q.question && q.options && q.options.length >= 2 && q.answer; })
    };
    if (!out.definitions.length) out.definitions = fallback.definitions;
    if (!out.summary.length) out.summary = fallback.summary;
    if (!out.concepts.length) out.concepts = fallback.concepts;
    if (!out.quiz.length) out.quiz = fallback.quiz;
    return out;
  }

  function parseAiJson(raw) {
    var m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('No JSON in AI response');
    return JSON.parse(m[0]);
  }

  async function enhanceWithPollinations(text) {
    var url = 'https://text.pollinations.ai/' + encodeURIComponent(aiPrompt(text)) + '?model=openai';
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    try {
      var res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('Pollinations returned HTTP ' + res.status);
      var raw = await res.text();
      return parseAiJson(raw);
    } finally {
      clearTimeout(timer);
    }
  }

  async function enhanceWithByok(text) {
    var base = ($('byokBase').value.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
    var key = $('byokKey').value.trim();
    var model = $('byokModel').value.trim() || 'gpt-4o-mini';
    if (!key) throw new Error('Paste your API key first (stored only in this browser).');
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    try {
      var res = await fetch(base + '/chat/completions', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({
          model: model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: 'You are a study assistant. Reply with JSON only.' },
            { role: 'user', content: aiPrompt(text) }
          ]
        })
      });
      if (!res.ok) throw new Error('API returned HTTP ' + res.status);
      var data = await res.json();
      var content = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : '';
      return parseAiJson(content);
    } finally {
      clearTimeout(timer);
    }
  }

  async function enhance() {
    if (!state.analysis) { toast('Generate the cram sheet first.'); return; }
    var btn = $('enhanceBtn');
    btn.disabled = true;
    btn.textContent = 'Enhancing… (up to 90s)';
    try {
      var json;
      if (state.aiProvider === 'pollinations') {
        json = await enhanceWithPollinations($('notesInput').value);
        $('aiBadge').textContent = 'AI-enhanced, Pollinations (free, no key)';
      } else {
        json = await enhanceWithByok($('notesInput').value);
        $('aiBadge').textContent = 'AI-enhanced, your key';
      }
      state.aiAnalysis = normaliseAiResult(json, state.analysis);
      state.aiMode = 'ai';
      state.quizAnswers = {};
      $('aiBadge').className = 'badge ai';
      renderAll();
      toast('AI enhance done. Showing the AI version. Switch back to offline anytime.');
    } catch (err) {
      var hint = /402/.test(err.message)
        ? ' Free tier limit reached (100/day per IP). Try again later or add your own key below.'
        : '';
      toast('AI enhance failed (' + err.message + ').' + hint + ' Still showing the offline version.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enhance with AI';
    }
  }

  /* ---------- export ---------- */
  function toMarkdown(a) {
    var md = '# Cram Sheet\n\n';
    md += '## Key concepts\n\n' + a.concepts.map(function (c) { return '- ' + c.term; }).join('\n') + '\n\n';
    if (a.definitions.length) {
      md += '## Definitions\n\n' + a.definitions.map(function (d) { return '**' + d.term + '**: ' + d.definition; }).join('\n\n') + '\n\n';
    }
    if (a.formulas.length) {
      md += '## Formulas\n\n' + a.formulas.map(function (f) { return '`' + f.formula + '`'; }).join('\n\n') + '\n\n';
    }
    if (a.summary.length) {
      md += '## Summary\n\n' + a.summary.map(function (s, i) { return (i + 1) + '. ' + s; }).join('\n') + '\n\n';
    }
    if (a.quiz.length) {
      md += '## Practice quiz\n\n' + a.quiz.map(function (q, i) {
        return (i + 1) + '. ' + q.question + '\n' + q.options.map(function (o) { return '   - ' + (o === q.answer ? '**' + o + '**' : o); }).join('\n');
      }).join('\n\n') + '\n';
    }
    return md;
  }

  function downloadMd() {
    var a = currentAnalysis();
    if (!a) return;
    var blob = new Blob([toMarkdown(a)], { type: 'text/markdown' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'cram-sheet.md';
    link.click();
    URL.revokeObjectURL(url);
  }

  /* --- One-click Anki / Quizlet / JSON export (GenHacks build). --- */
  function downloadFile(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }
  function deckExportCards() {
    /* [{ front, back, srs }] for the current deck, in sheet order. */
    var a = currentAnalysis();
    if (!a) return null;
    var deck = state.deckId ? CramKitSRS.getDeck(srs(), state.deckId) : null;
    return a.definitions.map(function (d) {
      return {
        front: d.term,
        back: d.definition,
        srs: deck ? CramKitSRS.cardState(deck, d.term) : CramKitSRS.blankCard()
      };
    });
  }
  function exportAnki() {
    var cards = deckExportCards();
    if (!cards || !cards.length) { toast('Nothing to export yet — generate a cram sheet first.'); return; }
    downloadFile('cramkit-anki.txt', CramKitSRS.toAnkiTsv(cards), 'text/plain');
    toast('Anki file downloaded. In Anki: File → Import, pick the .txt file.');
  }
  function exportQuizlet() {
    var cards = deckExportCards();
    if (!cards || !cards.length) { toast('Nothing to export yet — generate a cram sheet first.'); return; }
    downloadFile('cramkit-quizlet.csv', CramKitSRS.toQuizletCsv(cards), 'text/csv');
    toast('Quizlet file downloaded. In Quizlet: Create set → Import, paste the .csv.');
  }
  function exportJson() {
    var cards = deckExportCards();
    if (!cards || !cards.length) { toast('Nothing to export yet — generate a cram sheet first.'); return; }
    downloadFile('cramkit-deck.json', CramKitSRS.toJson({
      id: state.deckId || 'deck',
      title: state.sampleId ? 'CramKit deck — ' + state.sampleId : 'CramKit deck',
      cards: cards
    }), 'application/json');
    toast('Deck JSON downloaded, with review history included.');
  }
  function importJsonFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var imported;
      try {
        imported = CramKitSRS.parseJsonImport(String(reader.result || ''));
      } catch (err) {
        toast('Could not import that file: ' + err.message);
        return;
      }
      /* Restore the deck as a fresh analysis so sheet, quiz and review
         all work from it; its SM-2 history comes along. */
      var defs = imported.cards.map(function (c) { return { term: c.front, definition: c.back }; });
      state.analysis = {
        wordCount: 0,
        sentenceCount: 0,
        keywords: defs.map(function (d) { return { term: d.term, count: 0 }; }),
        concepts: defs.map(function (d) { return { term: d.term, count: 0, example: '' }; }),
        definitions: defs,
        formulas: [],
        summary: [],
        quiz: CramKitEngine.buildQuiz(defs, defs.map(function (d) { return { term: d.term, count: 0 }; }), [], 8)
      };
      state.aiAnalysis = null;
      state.aiMode = 'offline';
      state.quizAnswers = {};
      state.sampleId = null;
      state.deckId = 'imported:' + imported.id;
      state.review = null;
      state.retryMode = false;
      var deck = CramKitSRS.getDeck(srs(), state.deckId);
      imported.cards.forEach(function (c) { deck.cards[c.front] = c.srs; });
      deck.seeded = true;
      saveSrs();
      $('notesInput').value = defs.map(function (d) { return d.term + ' is ' + d.definition; }).join('\n');
      renderAll();
      switchTab('cards');
      toast('Imported ' + defs.length + ' cards with their review history.');
    };
    reader.readAsText(file);
  }

  /* ---------- wire up ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    $('generateBtn').addEventListener('click', generate);
    function focusInput() {
      $('input').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      $('notesInput').focus({ preventScroll: true });
    }
    ['navGenerateBtn', 'closeGenerateBtn', 'barGenerateBtn'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', focusInput);
    });
    // Nav marks the section in view (aria-current on the matching link).
    var navLinks = {};
    document.querySelectorAll('.nav__words a[href^="#"]').forEach(function (a) {
      navLinks[a.getAttribute('href').slice(1)] = a;
    });
    if ('IntersectionObserver' in window) {
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          Object.keys(navLinks).forEach(function (k) { navLinks[k].removeAttribute('aria-current'); });
          var link = navLinks[entry.target.id];
          if (link) link.setAttribute('aria-current', 'true');
        });
      }, { rootMargin: '-30% 0px -60% 0px' });
      ['input', 'results', 'shortcuts'].forEach(function (id) {
        var sec = $(id);
        if (sec) spy.observe(sec);
      });
    }
    // Phone bar: up once the hero's button has scrolled away, down while the
    // close section's button is on screen.
    var bar = $('actionBar');
    function syncBar() {
      if (!bar) return;
      var heroOff = $('generateBtn').getBoundingClientRect().bottom < 0;
      var closeBtn = $('closeGenerateBtn').getBoundingClientRect();
      var closeOnScreen = closeBtn.top < window.innerHeight && closeBtn.bottom > 0;
      bar.classList.toggle('show', heroOff && !closeOnScreen);
    }
    window.addEventListener('scroll', syncBar, { passive: true });
    window.addEventListener('resize', syncBar);
    // 1/2/3 switch tabs (never while typing in a field).
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!state.analysis) return;
      /* --- In a flipped review card, 1–4 grade Again/Hard/Good/Easy. --- */
      if (state.review && state.review.flipped && !state.review.done &&
          $('cardsView').style.display !== 'none' &&
          ['1', '2', '3', '4'].indexOf(e.key) !== -1) {
        e.preventDefault();
        gradeCurrentCard(CramKitSRS.GRADE_ORDER[+e.key - 1]);
        return;
      }
      if (e.key === '1') switchTab('sheet');
      else if (e.key === '2') switchTab('quiz');
      else if (e.key === '3') switchTab('cards');
    });
    $('enhanceBtn').addEventListener('click', enhance);
    $('notesInput').addEventListener('input', function () { wordStats(this.value); });
    $('sampleCalc').addEventListener('click', function () { loadSample('calculus'); });
    $('sampleBio').addEventListener('click', function () { loadSample('biology'); });
    $('clearBtn').addEventListener('click', function () {
      $('notesInput').value = '';
      wordStats('');
      $('resultsBody').style.display = 'none';
      $('emptyState').style.display = 'block';
      state.analysis = null;
      state.sampleId = null;
      state.deckId = null;
      state.review = null;
      updateReviewBadge();
    });
    $('fileInput').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var name = (f.name || '').toLowerCase();
      /* .docx: extract the text in the browser, then land it in the
         notes box exactly like a .txt upload does. */
      if (name.endsWith('.docx') ||
          f.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        var input = e.target;
        f.arrayBuffer().then(function (buf) {
          return CramKitDocx.extractText(buf);
        }).then(function (text) {
          $('notesInput').value = text.slice(0, 60000);
          wordStats($('notesInput').value);
          toast('Loaded ' + f.name);
        }).catch(function (err) {
          try { console.error('CramKit .docx read failed:', err); } catch (e2) { /* ignore */ }
          toast('Could not read that .docx file. Try a .txt or .md file instead.');
        }).finally(function () { input.value = ''; });
        return;
      }
      if (name.endsWith('.doc')) {
        toast('That .doc file is the old Word format — please save it as .docx and try again.');
        e.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        $('notesInput').value = String(reader.result || '').slice(0, 60000);
        wordStats($('notesInput').value);
        toast('Loaded ' + f.name);
      };
      reader.readAsText(f);
    });
    $('downloadBtn').addEventListener('click', downloadMd);
    /* --- Export to Anki / Quizlet / JSON, and JSON re-import. --- */
    $('ankiBtn').addEventListener('click', exportAnki);
    $('quizletBtn').addEventListener('click', exportQuizlet);
    $('jsonBtn').addEventListener('click', exportJson);
    $('importInput').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (f) importJsonFile(f);
      e.target.value = '';
    });
    /* --- Exam date: one input, persisted; re-renders the plan. --- */
    var examInput = $('examDate');
    examInput.value = getExamDate();
    examInput.addEventListener('change', function () {
      setExamDate(examInput.value);
      if (state.analysis) renderAll();
      toast(examInput.value
        ? 'Exam set for ' + examInput.value + '. Your plan is on the cram sheet.'
        : 'Exam date cleared.');
    });
    $('copyBtn').addEventListener('click', function () {
      var a = currentAnalysis();
      if (!a) return;
      navigator.clipboard.writeText(toMarkdown(a)).then(function () { toast('Cram sheet copied.'); });
    });
    $('printBtn').addEventListener('click', function () { window.print(); });
    $('offlineBtn').addEventListener('click', function () {
      if (!state.analysis) return;
      state.aiMode = 'offline';
      state.quizAnswers = {};
      $('aiBadge').textContent = 'Offline engine';
      $('aiBadge').className = 'badge offline';
      renderAll();
    });
    $('aiToggle').addEventListener('click', function () {
      if (state.aiMode === 'ai') {
        $('offlineBtn').click();
      } else if (state.aiAnalysis) {
        // An AI version already exists: switch to it without re-fetching.
        state.aiMode = 'ai';
        state.quizAnswers = {};
        $('aiBadge').textContent = state.aiProvider === 'byok'
          ? 'AI-enhanced, your key' : 'AI-enhanced, Pollinations (free, no key)';
        $('aiBadge').className = 'badge ai';
        renderAll();
      } else {
        enhance();
      }
    });
    ['tab-sheet', 'tab-quiz', 'tab-cards'].forEach(function (id) {
      $(id).addEventListener('click', function () { switchTab(id.replace('tab-', '')); });
      $(id).addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        var order = ['sheet', 'quiz', 'cards'];
        var i = order.indexOf(id.replace('tab-', ''));
        var next = order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
        $('tab-' + next).focus();
        switchTab(next);
      });
    });
    $('providerSelect').addEventListener('change', function () {
      state.aiProvider = this.value;
      $('byokFields').style.display = this.value === 'byok' ? 'block' : 'none';
      try {
        $('byokKey').value = localStorage.getItem('cramkit-byok-key') || '';
        $('byokBase').value = localStorage.getItem('cramkit-byok-base') || 'https://api.openai.com/v1';
        $('byokModel').value = localStorage.getItem('cramkit-byok-model') || 'gpt-4o-mini';
      } catch (e) { /* private mode */ }
    });
    ['byokKey', 'byokBase', 'byokModel'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        try {
          localStorage.setItem('cramkit-byok-key', $('byokKey').value);
          localStorage.setItem('cramkit-byok-base', $('byokBase').value);
          localStorage.setItem('cramkit-byok-model', $('byokModel').value);
        } catch (e) { /* private mode */ }
      });
    });
    // restore previous notes
    try {
      var saved = localStorage.getItem('cramkit-notes');
      if (saved) { $('notesInput').value = saved; wordStats(saved); }
    } catch (e) { /* private mode */ }
  });

  function loadSample(id) {
    var s = CramKitSamples.find(function (x) { return x.id === id; });
    if (!s) return;
    state.sampleId = id;
    $('notesInput').value = s.text;
    wordStats(s.text);
    generate();
  }
})();
