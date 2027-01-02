/**
 * Bounded world history ledger. Each step copies notable sim events into
 * `state.history` as plain rows, oldest first. The cap lives in
 * `data/history.json`. The ledger is data for later systems: reputation,
 * laws, and a history view can read it without replaying events. Rows for a
 * named citizen carry optional `citizenId` and `civId` tags so a citizen
 * story can be read from the same ledger.
 */
import historyTable from '../data/history.json' with { type: 'json' };

/** Raw history table from `data/history.json`. */
export const HISTORY_RULES = historyTable;

/**
 * @typedef {object} HistoryRow
 * @property {number} seq
 * @property {number} day
 * @property {number} elapsed
 * @property {string} kind
 * @property {string} text
 * @property {number} [citizenId]
 * @property {string} [civId]
 * @property {boolean} [path] True when the row records a turn in a tribe's path (war, peace, or a pact) tied to a deed.
 */

/**
 * Copy optional actor tags from an event into a history row body.
 * @param {Record<string, any>} ev
 * @returns {{ citizenId?: number, civId?: string }}
 */
function actorTags(ev) {
  /** @type {{ citizenId?: number, civId?: string }} */
  const tags = {};
  if (Number.isInteger(ev.citizenId)) tags.citizenId = ev.citizenId;
  if (typeof ev.civId === 'string' && ev.civId) tags.civId = ev.civId;
  return tags;
}

/**
 * Turn one sim event into a history row body, or `null` when the event is
 * not a notable act. A `chronicle` event flagged `toast` is a HUD hint, not
 * history, so it is skipped. Chronicle and birth rows keep the event's
 * optional `citizenId` and `civId` tags when present. A chronicle event
 * flagged `path: true` marks a turn in a tribe's path and keeps that flag.
 * @param {unknown} ev
 * @returns {{ kind: string, text: string, citizenId?: number, civId?: string, path?: boolean }|null}
 */
export function formatHistoryEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const row = /** @type {Record<string, any>} */ (ev);
  if (row.type === 'chronicle') {
    if (row.toast === true) return null;
    if (!(typeof row.text === 'string' && row.text)) return null;
    return { kind: 'chronicle', text: row.text, ...actorTags(row), ...(row.path === true ? { path: true } : {}) };
  }
  if (row.type === 'era') {
    return { kind: 'era', text: row.name + ' begins — ' + row.sub };
  }
  if (row.type === 'birth') {
    return { kind: 'birth', text: row.name + ' is born as ' + row.role, ...actorTags(row) };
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
 * @returns {HistoryRow[]}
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
      ...row,
    });
  }
  const cap = HISTORY_RULES.capacity;
  if (state.history.length > cap) state.history.splice(0, state.history.length - cap);
  return state.history;
}

/**
 * Read a citizen's story from the world history ledger. The story holds
 * their own tagged rows (birth, deeds, fate) from their birth row onward,
 * the `era` and `milestone` rows in their lifetime, and `path` rows that
 * name their tribe as the one whose path turned. Rows are oldest first,
 * trimmed to the newest `limit`. A path row caused by the citizen's own deed
 * is both `personal` and `path`; a path row for another member of the tribe
 * is `path` only.
 * @param {import('./state.js').SimState} state
 * @param {number} citizenId
 * @param {number} [limit]
 * @returns {{ citizenId: number, name: string, role: string, civId: string|null, bornSeq: number|null, rows: Array<{ seq: number, day: number, elapsed: number, kind: string, text: string, personal: boolean, path?: boolean }> }}
 */
export function citizenStory(state, citizenId, limit = 30) {
  const id = Number.isInteger(citizenId) ? citizenId : 0;
  const citizen = id ? (state.citizens || []).find((c) => c.id === id) || null : null;
  const ledger = Array.isArray(state.history) ? state.history : [];
  const born = id ? ledger.find((row) => row.kind === 'birth' && row.citizenId === id) : null;
  const bornSeq = born ? born.seq : 0;
  const rows = [];
  for (const row of ledger) {
    if (row.seq < bornSeq) continue;
    const personal = row.citizenId === id;
    const era = row.kind === 'era' || row.kind === 'milestone';
    const path = row.path === true && !!citizen && !!citizen.civId && row.civId === citizen.civId;
    if (!personal && !era && !path) continue;
    /** @type {{ seq: number, day: number, elapsed: number, kind: string, text: string, personal: boolean, path?: boolean }} */
    const out = {
      seq: row.seq,
      day: row.day,
      elapsed: row.elapsed,
      kind: row.kind,
      text: row.text,
      personal,
    };
    if (row.path === true) out.path = true;
    rows.push(out);
  }
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : rows.length;
  return {
    citizenId: id,
    name: citizen ? citizen.name : '',
    role: citizen ? citizen.role : '',
    civId: citizen && citizen.civId ? citizen.civId : null,
    bornSeq: born ? born.seq : null,
    rows: rows.length > cap ? rows.slice(-cap) : rows,
  };
}
