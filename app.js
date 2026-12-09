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
    cardFlipped: false
  };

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
    state.analysis = CramKitEngine.analyze(text);
    state.aiAnalysis = null;
    state.aiMode = 'offline';
    state.quizAnswers = {};
    state.cardIndex = 0;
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

    // Key concepts
    var sec = el('section');
    sec.appendChild(chH3('01', 'Key concepts'));
    var chips = el('div', 'chips');
    a.concepts.forEach(function (c) {
      var chip = el('span', 'chip', c.term);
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
        dl.appendChild(el('dt', null, d.term));
        dl.appendChild(el('dd', null, d.definition));
      });
      sec.appendChild(dl);
      box.appendChild(sec);
    }

    // Formulas
    if (a.formulas.length) {
      sec = el('section');
      sec.appendChild(chH3('03', 'Formulas'));
      a.formulas.forEach(function (f) {
        sec.appendChild(el('pre', 'formula', f.formula));
      });
      box.appendChild(sec);
    }

    // Summary
    if (a.summary.length) {
      sec = el('section');
      sec.appendChild(chH3('04', 'Summary: the 5 sentences that matter most'));
      var ol = el('ol', 'summary');
      a.summary.forEach(function (s) { ol.appendChild(el('li', null, s)); });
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
      label.appendChild(document.createTextNode(' Define \u201c' + d.term + '\u201d without looking'));
      li.appendChild(label);
      ul.appendChild(li);
    });
    if (!a.definitions.length) ul.appendChild(el('li', null, 'Explain the main idea of these notes in 3 sentences.'));
    sec.appendChild(ul);
    box.appendChild(sec);
  }

  function renderQuiz(a) {
    var box = $('quizView');
    box.innerHTML = '';
    box.appendChild(el('h2', null, 'Practice Quiz'));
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
      card.appendChild(el('p', 'qtext', (i + 1) + '. ' + q.question));
      var opts = el('div', 'opts');
      q.options.forEach(function (opt) {
        var b = el('button', 'opt', opt);
        b.addEventListener('click', function () { answerQuestion(i, opt, b, card, q); });
        opts.appendChild(b);
      });
      card.appendChild(opts);
      var fb = el('p', 'feedback');
      fb.id = 'fb-' + i;
      card.appendChild(fb);
      box.appendChild(card);
    });
    var retry = el('button', 'btn btn--secondary', 'Shuffle & retry');
    retry.addEventListener('click', function () {
      state.analysis.quiz = CramKitEngine.buildQuiz(
        state.analysis.definitions, state.analysis.keywords,
        CramKitEngine.splitSentences($('notesInput').value), 8);
      state.quizAnswers = {};
      renderQuiz(state.analysis);
    });
    box.appendChild(retry);
  }

  function answerQuestion(i, opt, btn, card, q) {
    if (state.quizAnswers[i] !== undefined) return;
    state.quizAnswers[i] = opt;
    var correct = opt === q.answer;
    btn.classList.add(correct ? 'correct' : 'wrong');
    var btns = card.querySelectorAll('.opt');
    btns.forEach(function (b) {
      b.disabled = true;
      if (b.textContent === q.answer) b.classList.add('correct');
    });
    var fb = $('fb-' + i);
    var expl = (q.explanation || '').replace(/^Correct\s*[—–-]\s*/i, '');
    fb.textContent = ((correct ? 'Correct. ' : 'Not quite. ') + expl).replace(/\s+$/, '');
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
  }

  function renderCards(a) {
    var box = $('cardsView');
    box.innerHTML = '';
    box.appendChild(el('h2', null, 'Flashcards'));
    if (!a.definitions.length) {
      box.appendChild(el('p', 'meta', 'No definitions found to turn into flashcards yet.'));
      return;
    }
    var wrap = el('div', 'cardwrap');
    var card = el('div', 'flashcard');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    var front = el('div', 'face front');
    var back = el('div', 'face back');
    card.appendChild(front);
    card.appendChild(back);
    card.addEventListener('click', function () {
      state.cardFlipped = !state.cardFlipped;
      card.classList.toggle('flipped', state.cardFlipped);
    });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        state.cardFlipped = !state.cardFlipped;
        card.classList.toggle('flipped', state.cardFlipped);
      }
    });
    wrap.appendChild(card);
    var nav = el('div', 'cardnav');
    var prev = el('button', 'btn btn--secondary', 'Previous');
    var count = el('span', 'cardcount');
    var next = el('button', 'btn btn--secondary', 'Next');
    prev.addEventListener('click', function () { stepCard(-1); });
    next.addEventListener('click', function () { stepCard(1); });
    nav.appendChild(prev); nav.appendChild(count); nav.appendChild(next);
    box.appendChild(wrap);
    box.appendChild(nav);
    box.appendChild(el('p', 'meta', 'Click the card to flip it.'));

    function show() {
      var d = a.definitions[state.cardIndex];
      front.textContent = d.term;
      back.textContent = d.definition;
      count.textContent = (state.cardIndex + 1) + ' / ' + a.definitions.length;
      card.setAttribute('aria-label', 'Flashcard ' + (state.cardIndex + 1) + ' of ' +
        a.definitions.length + ': ' + d.term + '. Press Enter or Space to flip.');
      state.cardFlipped = false;
      card.classList.remove('flipped');
    }
    function stepCard(dir) {
      state.cardIndex = (state.cardIndex + dir + a.definitions.length) % a.definitions.length;
      show();
    }
    card.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepCard(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); stepCard(1); }
    });
    window.__cramkitStepCard = stepCard;
    show();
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
    });
    $('fileInput').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        $('notesInput').value = String(reader.result || '').slice(0, 60000);
        wordStats($('notesInput').value);
        toast('Loaded ' + f.name);
      };
      reader.readAsText(f);
    });
    $('downloadBtn').addEventListener('click', downloadMd);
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
    $('notesInput').value = s.text;
    wordStats(s.text);
    generate();
  }
})();
