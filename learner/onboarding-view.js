/* Goal-based onboarding. Pure rendering; selection logic lives in Roadmap.onboarding.
 *
 * The flow is: choose a goal -> answer 1-3 short questions -> we set the
 * pathway and focus competencies (valid evidence-free state changes) -> the
 * engine's own recommendation engine drives everything after that.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OnboardingView = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function goalCard(g, selected) {
    return '<button class="goaltile' + (selected === g.id ? ' goaltile--on' : '') + '" data-goal="' + esc(g.id) + '" aria-pressed="' + (selected === g.id ? 'true' : 'false') + '">' +
      '<span class="goaltile__title">' + esc(g.title) + '</span>' +
      '<span class="goaltile__promise">' + esc(g.promise) + '</span>' +
      '</button>';
  }

  function goalList(goals, selected) {
    return '<div class="goaltiles" role="group" aria-label="Choose what you are working towards">' +
      goals.map(g => goalCard(g, selected)).join('') + '</div>';
  }

  function situation(goal) {
    return '<div class="card situation"><p class="quote">' + esc(goal.situation) + '</p>' +
      '<p>' + esc(goal.why_useful) + '</p></div>';
  }

  function question(q, chosen) {
    // Give every control an id so the label is programmatically associated and
    // each option is individually reachable by assistive tech and testing.
    return '<fieldset class="q"><legend>' + esc(q.prompt) + '</legend>' +
      q.options.map((o, i) => {
        const id = esc(q.id) + '-' + esc(o.value);
        return '<label class="qopt" for="' + id + '"><input type="radio" id="' + id + '" name="' + esc(q.id) + '" value="' + esc(o.value) + '"' + (chosen === o.value ? ' checked' : '') + '> ' + esc(o.label) + '</label>';
      }).join('') +
      '</fieldset>';
  }

  function questions(goal, answers) {
    if (!goal.questions || !goal.questions.length) return '';
    return '<form id="onboard-form">' + goal.questions.map(q => question(q, answers ? answers[q.id] : null)).join('') +
      '<div class="actions"><button type="submit">Build my roadmap</button></div></form>';
  }

  function sequence(plan) {
    if (!plan || !plan.sequence || !plan.sequence.length) return '';
    return '<ol class="sequence">' + plan.sequence.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>';
  }

  // Bevel's onboarding rule (Henry, 29 Dec): ask what is holding the learner
  // back before asking anything else, and make every answer pay off by
  // pointing at the part of the product it maps to.
  const BLOCKERS = [
    { id: 'where', label: 'I do not know where to start', payoff: 'Today picks one task from your evidence. No browsing needed.', route: 'today' },
    { id: 'forget', label: 'I forget what I learn', payoff: 'Progress shows your active days and when each skill is due for a fresh check.', route: 'progress' },
    { id: 'hard', label: 'I avoid the hard bits', payoff: 'Practice puts the skill areas that still need work first.', route: 'practice' },
    { id: 'time', label: 'I cannot find the time', payoff: 'Every task shows its minutes, and Tools plans a whole month in one screen.', route: 'tools' }
  ];

  function blockers() {
    return '<div class="blockers" role="group" aria-label="What is holding you back">' +
      BLOCKERS.map(b => '<button type="button" class="blocker" data-blocker="' + esc(b.id) + '">' + esc(b.label) + '</button>').join('') +
      '</div>';
  }

  function blockerPayoff(id) {
    const b = BLOCKERS.find(x => x.id === id);
    if (!b) return '';
    return '<p class="blocker__payoff"><strong>' + esc(b.payoff) + '</strong> <a href="#' + esc(b.route) + '">Show me</a></p>';
  }

  return { goalList, situation, questions, sequence, goalCard, blockers, blockerPayoff, BLOCKERS, esc };
});