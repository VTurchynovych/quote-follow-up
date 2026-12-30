// Pure decision engine. This same file runs in Node, in the browser and in n8n.
function evaluateQuotes(input) {
  'use strict';
  const instant = (text) => {
    if (typeof text !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(text)) return null;
    const ms = Date.parse(text);
    return Number.isFinite(ms) && new Date(ms).toISOString() === text.replace('Z', '.000Z') ? ms : null;
  };
  if (!input || !Array.isArray(input.quotes) || !Array.isArray(input.events)) {
    throw new TypeError('Expected quotes and events arrays');
  }
  const now = instant(input.asOf);
  if (now === null) throw new RangeError('asOf must be a UTC timestamp');
  const validKey = (s) => typeof s === 'string' && /^[A-Z0-9][A-Z0-9_-]{0,47}$/.test(s);
  const known = new Set(['granted', 'declined', 'replied', 'booked', 'accepted', 'sent', 'uncertain']);
  const rows = new Map();
  for (const q of input.quotes) {
    if (!q || !validKey(q.id) || rows.has(q.id)) throw new Error('Missing or duplicate quote key');
    const due = instant(q.due);
    rows.set(q.id, { due, flags: new Set(), problems: new Set(), repeats: 0 });
  }
  const events = new Map();
  for (const e of input.events) {
    if (!e || !rows.has(e.quote)) throw new Error('Cannot attribute event to a quote');
    const row = rows.get(e.quote);
    const time = instant(e.at);
    if (!validKey(e.source) || !validKey(e.id) || time === null || !known.has(e.kind)) {
      row.problems.add('Invalid event');
      continue;
    }
    const key = e.source + '/' + e.id;
    const payload = JSON.stringify([e.quote, e.kind, e.at]);
    const old = events.get(key);
    if (old) {
      if (old.payload === payload && !old.conflict) {
        row.repeats += 1;
      } else {
        old.conflict = true;
        rows.get(old.quote).problems.add('Conflicting event ID');
        row.problems.add('Conflicting event ID');
      }
    } else {
      events.set(key, { quote: e.quote, kind: e.kind, time, payload, conflict: false });
    }
  }
  for (const e of events.values()) {
    if (e.conflict) continue;
    const row = rows.get(e.quote);
    if (e.time > now) row.problems.add('Future event');
    else row.flags.add(e.kind);
  }
  // Evidence is cumulative for one quote and one reminder. A later grant never
  // overrides an opt-out. Reopening requires a separate business decision.
  const decisions = [];
  for (const [id, row] of rows) {
    const { due, flags, problems } = row;
    const repeats = problems.has('Conflicting event ID') ? null : row.repeats;
    const decide = (status, reason) => decisions.push({
      quote: id, status, reason, repeats,
      draftKey: status === 'DRAFT' ? id + '/follow-up/1' : null,
    });
    if (flags.has('declined')) decide('STOP', 'Opted out');
    else if (flags.has('booked')) decide('STOP', 'Visit booked');
    else if (flags.has('accepted')) decide('STOP', 'Quote accepted');
    else if (flags.has('replied')) decide('STOP', 'Customer replied');
    else if (flags.has('sent')) decide('STOP', 'Already sent');
    else if (flags.has('uncertain')) decide('REVIEW', 'Delivery unknown');
    else if (problems.size) decide('REVIEW', [...problems].sort()[0]);
    else if (due === null) decide('REVIEW', 'Invalid deadline');
    else if (!flags.has('granted')) decide('STOP', 'No permission');
    else if (now < due) decide('WAIT', 'Not due');
    else decide('DRAFT', 'Ready for review');
  }
  return decisions.sort((a, b) => a.quote < b.quote ? -1 : a.quote > b.quote ? 1 : 0);
}

// A second read may remove candidates. A newly eligible quote waits for a new run.
function reviewBatch(batch) {
  if (!batch || !Array.isArray(batch.arrivals)) throw new TypeError('A second snapshot is required');
  const initial = evaluateQuotes(batch);
  const final = evaluateQuotes({ ...batch, events: batch.events.concat(batch.arrivals), asOf: batch.checkAt });
  if (Date.parse(batch.checkAt) < Date.parse(batch.asOf)) throw new RangeError('Check predates the queue');
  return final.map((d, i) => {
    const previous = initial[i].status;
    const paused = previous !== 'DRAFT' && d.status === 'DRAFT';
    const result = paused ? { ...d, status: 'WAIT', reason: 'Next run', draftKey: null } : d;
    return { ...result, previous, removed: previous === 'DRAFT' && result.status !== 'DRAFT' };
  });
}
if (typeof module !== 'undefined') module.exports = { evaluateQuotes, reviewBatch };
