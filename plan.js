/* CramKit study plan — exam-date countdown + day-by-day schedule.
 * Pure functions, no network, no dependencies. Works in the browser
 * and in Node (UMD export) so the same code can be unit-tested.
 *
 * All date math is done on UTC calendar days so the countdown is the
 * same regardless of the viewer's timezone or the time of day.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CramKitPlan = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parseDate(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return null;
    var d = new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  function dayStart(date) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }

  function toISO(date) {
    return date.toISOString().slice(0, 10);
  }

  function formatDay(date) {
    return WEEKDAYS[date.getUTCDay()] + ' ' + MONTHS[date.getUTCMonth()] + ' ' + date.getUTCDate();
  }

  /* Whole calendar days from today until the exam date.
   * 0 = today, 1 = tomorrow, negative = already past. */
  function daysUntil(examISO, today) {
    var exam = parseDate(examISO);
    if (!exam) return null;
    var t = dayStart(today || new Date());
    return Math.round((exam.getTime() - t.getTime()) / DAY);
  }

  function countdownLabel(days) {
    if (days === null || days === undefined) return '';
    if (days < 0) return 'Exam was ' + (-days) + (days === -1 ? ' day' : ' days') + ' ago';
    if (days === 0) return 'Exam today';
    if (days === 1) return 'Exam tomorrow';
    return days + ' days to go';
  }

  /* Spread the due reviews across the days left, front-loading the
   * remainder so the earliest days carry one extra card. The exam day
   * itself is a light-review row, not a work day. Each work day also
   * gets one quiz. Returns null when there is no usable exam date.
   *
   * opts: { due, daysLeft, today }
   * rows: [{ dateISO, label, cards, quiz, examDay, note }] */
  function buildPlan(opts) {
    var daysLeft = opts.daysLeft;
    if (daysLeft === null || daysLeft === undefined || daysLeft < 0) return null;
    var today = dayStart(opts.today || new Date());
    var due = Math.max(0, opts.due || 0);
    var rows = [];
    var workDays = daysLeft; // today .. day before the exam
    var base = workDays > 0 ? Math.floor(due / workDays) : 0;
    var extra = workDays > 0 ? due % workDays : 0;
    for (var i = 0; i < workDays; i++) {
      var d = new Date(today.getTime() + i * DAY);
      var cards = base + (i < extra ? 1 : 0);
      rows.push({
        dateISO: toISO(d),
        label: formatDay(d) + (i === 0 ? ' (today)' : ''),
        cards: cards,
        quiz: true,
        examDay: false,
        note: cards === 0 ? 'No cards due — quiz only' : ''
      });
    }
    var examDate = new Date(today.getTime() + daysLeft * DAY);
    rows.push({
      dateISO: toISO(examDate),
      label: formatDay(examDate) + ' (exam day)',
      cards: 0,
      quiz: false,
      examDay: true,
      note: 'Light review only — flip your weakest cards'
    });
    return { daysLeft: daysLeft, totalDue: due, rows: rows };
  }

  /* What the student should do today, from the plan. */
  function todayTarget(plan) {
    if (!plan || !plan.rows.length) return null;
    var first = plan.rows[0];
    if (first.examDay) return { cards: 0, quiz: false, examDay: true };
    return { cards: first.cards, quiz: first.quiz, examDay: false };
  }

  function targetLabel(target) {
    if (!target) return '';
    if (target.examDay) return 'Exam today — light review only';
    var parts = [];
    parts.push(target.cards === 1 ? '1 due card' : target.cards + ' due cards');
    if (target.quiz) parts.push('1 quiz');
    return 'Today: ' + parts.join(' + ');
  }

  return {
    DAY: DAY,
    parseDate: parseDate,
    dayStart: dayStart,
    toISO: toISO,
    formatDay: formatDay,
    daysUntil: daysUntil,
    countdownLabel: countdownLabel,
    buildPlan: buildPlan,
    todayTarget: todayTarget,
    targetLabel: targetLabel
  };
});
