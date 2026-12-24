// Practical tools: budget maths, timing, validation, markdown, evidence log.
// Uses only Node built-ins; mirrors the edge cases a learner will hit.
'use strict';
const assert = require('assert');
const T = require('../learner/tools.js');

const t = (name, fn) => { try { fn(); console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + '  ' + e.message); process.exitCode = 1; } };

t('parseAmount accepts currency and blanks', () => {
  assert.strictEqual(T.parseAmount('£1,200.50'), 1200.5);
  assert.strictEqual(T.parseAmount(''), 0);
  assert.strictEqual(T.parseAmount(null), 0);
  assert.strictEqual(T.parseAmount('  45 '), 45);
});

t('parseAmount rejects non-numeric text', () => {
  assert.ok(Number.isNaN(T.parseAmount('abc')));
  assert.ok(Number.isNaN(T.parseAmount('12x')));
});

t('budget totals include the irregular allowance once', () => {
  const b = T.emptyBudget();
  b.income[0].amount = '1000';
  b.outgoings[0].amount = '400';
  b.irregularExpected = '120';
  b.irregularMonths = '12';
  const totals = T.budgetTotals(b);
  assert.strictEqual(totals.income, 1000);
  assert.strictEqual(totals.allowance, 10);
  assert.strictEqual(totals.outgoings, 410);
  assert.strictEqual(totals.unallocated, 590);
});

t('irregular allowance needs whole months in range', () => {
  const b = T.emptyBudget();
  b.irregularExpected = '120'; b.irregularMonths = '0';
  assert.strictEqual(T.irregularAllowance(b), 0);
  b.irregularMonths = 'six';
  assert.strictEqual(T.irregularAllowance(b), 0);
});

t('timing check finds a below-zero low point', () => {
  const b = T.emptyBudget();
  b.income[0] = { label: 'Pay', amount: '500', day: '1' };
  b.outgoings[0] = { label: 'Rent', amount: '600', day: '2' };
  const timing = T.timingCheck('0', b.income, b.outgoings);
  assert.strictEqual(timing.belowZero, true);
  assert.strictEqual(timing.lowest, -100);
});

t('timing check counts same-day bills before pay so a shortfall is not hidden', () => {
  const b = T.emptyBudget();
  b.income[0] = { label: 'Pay', amount: '500', day: '1' };
  b.outgoings[0] = { label: 'Rent', amount: '600', day: '1' };
  const timing = T.timingCheck('0', b.income, b.outgoings);
  assert.strictEqual(timing.lowest, -600);
  assert.strictEqual(timing.lowestDay, 1);
  assert.strictEqual(timing.belowZero, true);
  assert.ok(T.validateBudget(b).some(w => /falls below zero/.test(w)));
});

t('timing check returns null with no dated rows', () => {
  const b = T.emptyBudget();
  assert.strictEqual(T.timingCheck('100', b.income, b.outgoings), null);
});

t('negative opening balance warns about the opening, not a null day', () => {
  const b = T.emptyBudget();
  b.opening = '-50';
  b.income[0] = { label: 'Pay', amount: '100', day: '1' };
  const timing = T.timingCheck(b.opening, b.income, b.outgoings);
  assert.strictEqual(timing.lowest, -50);
  assert.strictEqual(timing.lowestDay, null);
  assert.strictEqual(timing.belowZero, true);
  const warnings = T.validateBudget(b);
  assert.ok(warnings.some(w => /opening balance is already below zero/.test(w)));
  assert.ok(!warnings.some(w => /day null/.test(w)));
  const html = T.budgetResult(b);
  assert.ok(html.includes('opening balance is already below zero'));
  assert.ok(!html.includes('day null'));
});

t('negative opening balance still warns with no dated rows', () => {
  const b = T.emptyBudget();
  b.opening = '-25';
  assert.ok(T.validateBudget(b).some(w => /opening balance is already below zero/.test(w)));
});

t('non-numeric opening balance warns instead of silently skipping timing', () => {
  const b = T.emptyBudget();
  b.opening = 'abc';
  assert.ok(T.validateBudget(b).some(w => /opening balance is not a number/.test(w)));
});

t('a low point during the month still warns with its day', () => {
  const b = T.emptyBudget();
  b.opening = '-20';
  b.outgoings[0] = { label: 'Bill', amount: '30', day: '3' };
  b.income[0] = { label: 'Pay', amount: '100', day: '5' };
  const warnings = T.validateBudget(b);
  assert.ok(warnings.some(w => /falls below zero around day 3/.test(w)));
});

t('money formats negatives with the sign before the currency', () => {
  assert.strictEqual(T.money(-50), '-£50.00');
  assert.strictEqual(T.money(1200.5), '£1,200.50');
});

t('overspending warns in plain words', () => {
  const b = T.emptyBudget();
  b.income[0].amount = '500';
  b.outgoings[0].amount = '700';
  assert.ok(T.validateBudget(b).some(w => /exceed income/.test(w)));
});

t('budget markdown never leaks raw input as markup', () => {
  const b = T.emptyBudget();
  b.irregularLabel = '<script>x</script>';
  const md = T.budgetMarkdown(b);
  assert.ok(md.includes('<script>x</script>'), 'markdown is plain text, kept as written');
  const html = T.budgetForm(b);
  assert.ok(!html.includes('<script>x</script>'), 'form HTML must escape');
});

t('review validation asks for one action', () => {
  assert.ok(T.validateReview(T.emptyReview()).some(w => /smallest next action/.test(w)));
  const r = T.emptyReview();
  r.practised = 'budget'; r.priorities[0].action = 'cook once';
  assert.strictEqual(T.validateReview(r).length, 0);
});

t('review validation rejects impossible calendar dates but keeps leap days', () => {
  const r = T.emptyReview();
  r.practised = 'budget'; r.priorities[0].action = 'cook once';
  for (const bad of ['2026-13-45', '2026-02-31', '2026-00-10', '2026-02-29']) {
    r.reviewDate = bad;
    assert.ok(T.validateReview(r).some(w => /real date/.test(w)), bad + ' should be rejected');
  }
  for (const good of ['2024-02-29', '2026-12-01']) {
    r.reviewDate = good;
    assert.ok(!T.validateReview(r).some(w => /real date/.test(w)), good + ' should be accepted');
  }
});

t('storage keys isolate profiles', () => {
  assert.notStrictEqual(T.storageKey('a'), T.storageKey('b'));
  assert.ok(T.storageKey('a').includes('a'));
});

t('evidence log groups capstone bundles into one entry', () => {
  const state = {
    records: [
      { id: 'r1', attempt_id: 'a1', competency_id: 'c.1', item_id: 'I', date: '2026-01-02', outcome: 'demonstrated', evidence_level: 'self-reviewed' },
      { id: 'r2', attempt_id: 'a1', competency_id: 'c.2', item_id: 'I', date: '2026-01-02', outcome: 'assisted', evidence_level: 'self-reviewed' },
      { id: 'r3', attempt_id: 'a2', competency_id: 'c.1', item_id: 'J', date: '2026-01-05', outcome: 'not-yet', evidence_level: 'self-reviewed' }
    ],
    reviews: [{ id: 'v1', record_id: 'r1', date: '2026-01-03', basis: 'original-output' }],
    observations: [{ id: 'o1', kind: 'k', date: '2026-01-04', outcome: 'demonstrated' }],
    exposures: [{ item_id: 'X', attempt_id: 'e1', date: '2026-01-01', assessment_version: 1 }]
  };
  const entries = T.logEntries(state);
  assert.strictEqual(entries.length, 4, '2 attempts + 1 review + 1 observation; exposures excluded');
  assert.ok(entries.every((e, i, a) => i === 0 || a[i - 1].date <= e.date), 'chronological');
  assert.ok(entries[0].summary.includes('c.1') && entries[0].summary.includes('c.2'), 'bundle grouped');
});

t('evidence log is empty for a new learner', () => {
  assert.deepStrictEqual(T.logEntries({ records: [], reviews: [], observations: [], exposures: [] }), []);
});

t('decision totals weight importance by rating', () => {
  const d = T.emptyDecision();
  d.importance = ['3', '1', '', ''];
  d.ratings = [['3', '1', '2'], ['2', '2', '2'], ['', '', ''], ['', '', '']];
  const totals = T.decisionTotals(d);
  assert.deepStrictEqual(totals.scores, [11, 5, 8]);
  assert.strictEqual(totals.rated, 6);
});

t('decision totals ignore unset cells', () => {
  const totals = T.decisionTotals(T.emptyDecision());
  assert.deepStrictEqual(totals.scores, [0, 0, 0]);
  assert.strictEqual(totals.rated, 0);
});

t('decision validation asks for a question and a reason', () => {
  const warnings = T.validateDecision(T.emptyDecision());
  assert.ok(warnings.some(w => /as a question/.test(w)));
  const d = T.emptyDecision();
  d.question = 'Which flat should I take?'; d.choice = 'a';
  assert.ok(T.validateDecision(d).some(w => /without saying why/.test(w)));
  d.reason = 'Closer to work and the exit terms are clear.';
  d.importance = ['2', '', '', '']; d.ratings[0] = ['3', '1', ''];
  assert.ok(!T.validateDecision(d).some(w => /without saying why/.test(w)));
});

t('decision validation rejects impossible dates in date, deadline and review date', () => {
  const d = T.emptyDecision();
  d.question = 'Which flat?'; d.importance = ['2', '', '', '']; d.ratings[0] = ['3', '1', ''];
  d.date = '2026-99-99'; d.deadline = '2026-02-31'; d.reviewDate = '2026-02-30';
  const warnings = T.validateDecision(d);
  assert.ok(warnings.some(w => /^The date should be a real date/.test(w)));
  assert.ok(warnings.some(w => /^The deadline should be a real date/.test(w)));
  assert.ok(warnings.some(w => /^The review date should be a real date/.test(w)));
  d.date = '2026-12-01'; d.deadline = '2027-01-31'; d.reviewDate = '2024-02-29';
  assert.ok(!T.validateDecision(d).some(w => /real date/.test(w)));
});

t('decision result frames totals as support, never a verdict', () => {
  const d = T.emptyDecision();
  d.importance = ['3', '', '', '']; d.ratings[0] = ['3', '1', ''];
  const html = T.decisionResult(d);
  assert.ok(html.includes('not a verdict'));
  assert.ok(!/<script/.test(T.decisionForm(d)));
});

t('decision form escapes hostile option names', () => {
  const d = T.emptyDecision();
  d.options[0].name = '<img src=x onerror=y>';
  const html = T.decisionForm(d);
  assert.ok(!html.includes('<img src=x onerror=y>'));
  assert.ok(T.decisionMarkdown(d).includes('<img src=x onerror=y>'), 'markdown export is plain text, kept as written');
});

t('decision markdown records choice and review for later', () => {
  const d = T.emptyDecision();
  d.question = 'Which flat?'; d.choice = 'wait'; d.reason = 'Need the paperwork first.'; d.reviewDate = '2026-12-01';
  const md = T.decisionMarkdown(d);
  assert.ok(md.includes('Which flat?') && md.includes('wait') && md.includes('2026-12-01'));
  assert.ok(md.includes('not evidence'));
});

t('malformed stored drafts are repaired instead of crashing the tools', () => {
  const d = T.normalizeDraft({
    budget: { income: null, outgoings: [null], opening: '50' },
    review: { priorities: [null], practised: 'walked' },
    decision: { options: [null], importance: null, ratings: [null] },
  });
  assert.strictEqual(d.budget.income.length, T.INCOME_LABELS.length);
  assert.strictEqual(d.budget.outgoings.length, T.OUTGOING_LABELS.length);
  assert.strictEqual(d.budget.opening, '50');
  assert.strictEqual(d.review.practised, 'walked');
  assert.strictEqual(d.review.priorities.length, 3);
  assert.strictEqual(d.decision.options.length, 3);
  assert.strictEqual(d.decision.importance.length, 4);
  assert.strictEqual(d.decision.ratings.length, 4);
  assert.ok(d.decision.ratings.every(row => row.length === 3));
  assert.ok(T.budgetForm(d.budget).includes('Take-home income'));
  assert.ok(T.reviewForm(d.review).includes('Priority 1 action'));
  assert.ok(T.decisionForm(d.decision).includes('Wait or test first'));
  assert.ok(T.budgetResult(d.budget).includes('Income'));
  assert.ok(T.decisionResult(d.decision).includes('comparison appears here'));
  assert.ok(T.budgetMarkdown(d.budget).includes('Monthly budget'));
  assert.ok(T.reviewMarkdown(d.review).includes('Weekly review'));
  assert.ok(T.decisionMarkdown(d.decision).includes('Decision workspace'));
  assert.deepStrictEqual(T.normalizeDraft(null), { budget: T.emptyBudget(), review: T.emptyReview(), decision: T.emptyDecision() });
  const valid = { budget: T.emptyBudget(), review: T.emptyReview(), decision: T.emptyDecision() };
  valid.budget.income[0].amount = '900';
  valid.review.priorities[1].action = 'Walk 10 minutes';
  valid.decision.options[2].name = 'Ask a friend';
  valid.decision.importance[0] = '3';
  valid.decision.ratings[0][1] = '2';
  const kept = T.normalizeDraft(valid);
  assert.strictEqual(kept.budget.income[0].amount, '900');
  assert.strictEqual(kept.review.priorities[1].action, 'Walk 10 minutes');
  assert.strictEqual(kept.decision.options[2].name, 'Ask a friend');
  assert.strictEqual(kept.decision.importance[0], '3');
  assert.strictEqual(kept.decision.ratings[0][1], '2');
});

console.log('done');
