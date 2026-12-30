/**
 * Bounded world history ledger. Each step copies notable sim events into
 * `state.history` as plain rows, oldest first. The cap lives in
 * `data/history.json`. The ledger is data for later systems: reputation,
 * laws, and a history view can read it without replaying events.
 */
import historyTable from '../data/history.json' with { type: 'json' };

/** Raw history table from `data/history.json`. */
export const HISTORY_RULES = historyTable;

/**
 * Turn one sim event into a history row body, or `null` when the event is
 * not a notable act. A `chronicle` event flagged `toast` is a HUD hint, not
 * history, so it is skipped.
 * @param {unknown} ev
 * @returns {{ kind: string, text: string }|null}
 */
export function formatHistoryEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const row = /** @type {Record<string, any>} */ (ev);
  if (row.type === 'chronicle') {
    if (row.toast === true) return null;
    return typeof row.text === 'string' && row.text ? { kind: 'chronicle', text: row.text } : null;
  }
  if (row.type === 'era') {
    return { kind: 'era', text: row.name + ' begins — ' + row.sub };
  }
  if (row.type === 'birth') {
    return { kind: 'birth', text: row.name + ' is born as ' + row.role };
  }
  if (row.type === 'milestone') {
    const pct = row.index === 0 ? 25 : row.index === 1 ? 50 : 75;
    return { kind: 'milestone', text: row.eraName + ' reaches ' + pct + '% toward ' + row.nextEraName };
  }
  return null;
}

/**
 * Append history rows for every recorded event on this step and trim the
 * ledger to the table cap. Mutates `state.history` and returns it.
 * @param {import('./state.js').SimState} state
 * @param {readonly unknown[]} events
 * @returns {object[]}
 */
export function recordHistory(state, events) {
  if (!Array.isArray(state.history)) state.history = [];
  if (!Number.isFinite(state.nextHistorySeq)) state.nextHistorySeq = state.history.length + 1;
  const record = HISTORY_RULES.record;
  for (const ev of events) {
    const type = ev && typeof ev === 'object' ? /** @type {{ type?: unknown }} */ (ev).type : null;
    if (typeof type !== 'string' || !record.includes(type)) continue;
    const row = formatHistoryEvent(ev);
    if (!row) continue;
    state.history.push({
      seq: state.nextHistorySeq++,
      day: state.day,
      elapsed: state.elapsed,
      kind: row.kind,
      text: row.text,
    });
  }
  const cap = HISTORY_RULES.capacity;
  if (state.history.length > cap) state.history.splice(0, state.history.length - cap);
  return state.history;
}
