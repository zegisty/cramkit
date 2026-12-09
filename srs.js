/* CramKit SRS — spaced-repetition scheduler (textbook SM-2).
 * Pure functions, no network, no dependencies. Works in the browser
 * and in Node (UMD export) so the same code can be unit-tested.
 *
 * One card state: { ef, interval, reps, lapses, due, lastReview }
 *   ef         ease factor, starts 2.5, floored at 1.3
 *   interval   current interval in days (0 = never reviewed)
 *   reps       consecutive successful reviews
 *   lapses     times graded Again (3+ = leech)
 *   due        epoch ms when the card is next due (0 = new)
 *   lastReview epoch ms of the last review (0 = never)
 *
 * Grades map to SM-2 quality scores: Again 0, Hard 3, Good 4, Easy 5.
 * Again (q < 3) resets reps and interval to 1 day. Good multiplies the
 * interval by the ease factor. Easy stretches it a further 1.3x.
 * All dates are epoch ms; callers pass `now` (default Date.now()) so
 * tests can pin time.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CramKitSRS = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var STORE_KEY = 'cramkit-srs-v1';
  var LEECH_LAPSES = 3;

  var GRADES = { again: 0, hard: 3, good: 4, easy: 5 };
  var GRADE_ORDER = ['again', 'hard', 'good', 'easy'];

  function blankCard() {
    return { ef: 2.5, interval: 0, reps: 0, lapses: 0, due: 0, lastReview: 0 };
  }

  function cloneCard(c) {
    return { ef: c.ef, interval: c.interval, reps: c.reps, lapses: c.lapses, due: c.due, lastReview: c.lastReview };
  }

  /* Textbook SM-2 transition. Pure: returns a new card state. */
  function grade(card, gradeName, now) {
    now = now || Date.now();
    var q = GRADES[gradeName];
    if (q === undefined) throw new Error('CramKitSRS.grade: unknown grade "' + gradeName + '"');
    var c = cloneCard(card);
    c.ef = c.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    if (c.ef < 1.3) c.ef = 1.3;
    if (q < 3) {
      c.reps = 0;
      c.interval = 1;
      c.lapses += 1;
    } else {
      c.reps += 1;
      if (c.reps === 1) c.interval = 1;
      else if (c.reps === 2) c.interval = 6;
      else c.interval = Math.max(1, Math.round(c.interval * c.ef));
      if (gradeName === 'easy') c.interval = Math.max(1, Math.round(c.interval * 1.3));
    }
    c.lastReview = now;
    c.due = now + c.interval * DAY;
    return c;
  }

  function isNew(card) { return !card.lastReview; }
  function isDue(card, now) {
    now = now || Date.now();
    return !card.due || card.due <= now;
  }
  function isLeech(card) { return card.lapses >= LEECH_LAPSES; }

  /* Human label for an interval in days: "tomorrow", "6 days", "3 weeks". */
  function intervalLabel(days) {
    if (days <= 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days < 7) return days + ' days';
    if (days % 7 === 0) {
      var w = days / 7;
      return w === 1 ? '1 week' : w + ' weeks';
    }
    return days + ' days';
  }

  /* Where a card stands right now, for the review UI. */
  function dueLabel(card, now) {
    now = now || Date.now();
    if (isNew(card)) return 'New';
    var diffDays = Math.round((card.due - now) / DAY);
    if (diffDays < 0) return 'Overdue by ' + (-diffDays) + (diffDays === -1 ? ' day' : ' days');
    if (diffDays === 0) return 'Due today';
    return 'Due in ' + diffDays + (diffDays === 1 ? ' day' : ' days');
  }

  /* The due queue: overdue first (oldest first), then due today, then new.
   * `cards` is [{ term, state }]; returns the same items, sorted. */
  function dueQueue(cards, now) {
    now = now || Date.now();
    var due = cards.filter(function (c) { return isDue(c.state, now); });
    due.sort(function (a, b) {
      var aNew = isNew(a.state), bNew = isNew(b.state);
      if (aNew !== bNew) return aNew ? 1 : -1;   // new cards last
      return a.state.due - b.state.due;          // oldest due first
    });
    return due;
  }

  function countDue(cards, now) {
    return dueQueue(cards, now).length;
  }

  /* ---- seeded demo history -------------------------------------------
   * Sample decks get pre-aged review history so the due queue is
   * non-empty on first open (the demo video needs a queue to show).
   * Profiles, relative to `now`:
   *   overdue — reviewed 4 days ago on a 3-day interval, due yesterday
   *   due     — reviewed yesterday on a 1-day interval, due today
   *   young   — reviewed 2 days ago on a 6-day interval, due in 4 days
   *   leech   — failed 3 times, interval 1 day, due yesterday
   *   new     — never reviewed
   * The pattern cycles so a sample deck shows a mix on first open.
   */
  var SEED_PATTERN = ['overdue', 'due', 'leech', 'overdue', 'due', 'new', 'young'];

  function seedCard(profile, now) {
    now = now || Date.now();
    var c = blankCard();
    if (profile === 'overdue') {
      c.ef = 2.5; c.interval = 3; c.reps = 2; c.lapses = 0;
      c.lastReview = now - 4 * DAY; c.due = now - 1 * DAY;
    } else if (profile === 'due') {
      c.ef = 2.5; c.interval = 1; c.reps = 1; c.lapses = 0;
      c.lastReview = now - 1 * DAY; c.due = now;
    } else if (profile === 'young') {
      c.ef = 2.6; c.interval = 6; c.reps = 2; c.lapses = 0;
      c.lastReview = now - 2 * DAY; c.due = now + 4 * DAY;
    } else if (profile === 'leech') {
      c.ef = 1.7; c.interval = 1; c.reps = 0; c.lapses = 3;
      c.lastReview = now - 2 * DAY; c.due = now - 1 * DAY;
    }
    return c;
  }

  /* ---- deck identity + store ----------------------------------------- */
  function hashText(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function deckId(sampleId, notesText) {
    if (sampleId) return 'sample:' + sampleId;
    return 'notes:' + hashText(notesText || '');
  }

  function emptyStore() { return { decks: {}, accuracy: {} }; }

  function loadStore(storage) {
    try {
      var raw = storage.getItem(STORE_KEY);
      if (!raw) return emptyStore();
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return emptyStore();
      parsed.decks = parsed.decks || {};
      parsed.accuracy = parsed.accuracy || {};
      return parsed;
    } catch (e) {
      return emptyStore();
    }
  }

  function saveStore(storage, store) {
    try { storage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* private mode */ }
  }

  function getDeck(store, id) {
    if (!store.decks[id]) store.decks[id] = { cards: {}, seeded: false };
    return store.decks[id];
  }

  /* Seed a deck's cards once. Sample decks get the pre-aged pattern;
   * pasted-notes decks start all-new (new cards are due immediately). */
  function ensureSeeded(store, id, terms, isSample, now) {
    now = now || Date.now();
    var deck = getDeck(store, id);
    if (deck.seeded) return deck;
    terms.forEach(function (term, i) {
      if (!deck.cards[term]) {
        deck.cards[term] = isSample ? seedCard(SEED_PATTERN[i % SEED_PATTERN.length], now) : blankCard();
      }
    });
    deck.seeded = true;
    return deck;
  }

  function cardState(deck, term) {
    return deck.cards[term] || blankCard();
  }

  /* ---- per-term quiz accuracy (drives "Retry my mistakes") ---------- */
  function recordAccuracy(store, term, correct) {
    if (!term) return;
    var rec = store.accuracy[term] || { right: 0, wrong: 0 };
    if (correct) rec.right += 1; else rec.wrong += 1;
    store.accuracy[term] = rec;
  }

  /* Weak = answered wrong at least once and wrong at least as often as right.
   * As the student improves, terms drop out of this set. */
  function weakTerms(store, terms) {
    return terms.filter(function (term) {
      var rec = store.accuracy[term];
      return !!rec && rec.wrong > 0 && rec.wrong >= rec.right;
    });
  }

  /* ---- exports -------------------------------------------------------- */
  function cleanCell(s) {
    return String(s == null ? '' : s).replace(/[\t\r\n]+/g, ' ').trim();
  }

  function csvCell(s) {
    return '"' + cleanCell(s).replace(/"/g, '""') + '"';
  }

  /* Anki's plain-text importer takes one tab-separated front/back line
   * per card, no .apkg needed. */
  function toAnkiTsv(cards) {
    return cards.map(function (c) {
      return cleanCell(c.front) + '\t' + cleanCell(c.back);
    }).join('\n') + '\n';
  }

  function toQuizletCsv(cards) {
    return cards.map(function (c) {
      return csvCell(c.front) + ',' + csvCell(c.back);
    }).join('\n') + '\n';
  }

  /* Full deck + SM-2 state, for re-import into CramKit. */
  function toJson(deck) {
    return JSON.stringify({
      app: 'CramKit',
      version: 1,
      deck: deck.id,
      title: deck.title || '',
      exportedAt: new Date().toISOString(),
      cards: deck.cards.map(function (c) {
        return { front: c.front, back: c.back, srs: c.srs || blankCard() };
      })
    }, null, 2);
  }

  function parseJsonImport(text) {
    var data = JSON.parse(text);
    if (!data || !Array.isArray(data.cards) || !data.cards.length) {
      throw new Error('Not a CramKit deck: no cards found');
    }
    return {
      id: data.deck || 'imported',
      title: data.title || 'Imported deck',
      cards: data.cards.map(function (c) {
        return {
          front: String(c.front || '').trim(),
          back: String(c.back || '').trim(),
          srs: c.srs && typeof c.srs.ef === 'number' ? c.srs : blankCard()
        };
      }).filter(function (c) { return c.front && c.back; })
    };
  }

  return {
    DAY: DAY,
    GRADES: GRADES,
    GRADE_ORDER: GRADE_ORDER,
    LEECH_LAPSES: LEECH_LAPSES,
    blankCard: blankCard,
    grade: grade,
    isNew: isNew,
    isDue: isDue,
    isLeech: isLeech,
    intervalLabel: intervalLabel,
    dueLabel: dueLabel,
    dueQueue: dueQueue,
    countDue: countDue,
    seedCard: seedCard,
    SEED_PATTERN: SEED_PATTERN,
    hashText: hashText,
    deckId: deckId,
    emptyStore: emptyStore,
    loadStore: loadStore,
    saveStore: saveStore,
    getDeck: getDeck,
    ensureSeeded: ensureSeeded,
    cardState: cardState,
    recordAccuracy: recordAccuracy,
    weakTerms: weakTerms,
    toAnkiTsv: toAnkiTsv,
    toQuizletCsv: toQuizletCsv,
    toJson: toJson,
    parseJsonImport: parseJsonImport
  };
});
