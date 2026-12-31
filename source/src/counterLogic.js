// Pure logic for the React Counter + Stopwatch project.
// Kept separate from the UI so every rule can be unit-tested in Node
// (see test_counter.mjs) without a browser.

export const MIN_VALUE = -999999
export const MAX_VALUE = 999999
export const STEP_PRESETS = [1, 2, 5, 10, 25, 50, 100]
export const MIN_STEP = 1
export const MAX_STEP = 1000
export const DEFAULT_STEP = 1
export const DEFAULT_GOAL = 100
export const MIN_GOAL = 1
export const MAX_GOAL = 999999
export const HISTORY_LIMIT = 50
export const LAP_LIMIT = 100

// ---------------------------------------------------------------- counter --

export function clampValue(value) {
  if (!Number.isFinite(value)) return 0
  return Math.min(MAX_VALUE, Math.max(MIN_VALUE, Math.round(value)))
}

/** Apply +step / -step. Returns { value, changed } — changed is false when
 *  the counter is already pinned at the limit, so no history entry is made. */
export function applyStep(value, step, direction) {
  const next = clampValue(value + direction * step)
  return { value: next, changed: next !== value }
}

export function isValidStep(step) {
  return Number.isInteger(step) && step >= MIN_STEP && step <= MAX_STEP
}

export function isValidGoal(goal) {
  return Number.isInteger(goal) && goal >= MIN_GOAL && goal <= MAX_GOAL
}

/** Progress toward the goal as a whole percentage, clamped to 0–100.
 *  A negative count shows 0%; reaching or passing the goal shows 100%. */
export function goalPercent(value, goal) {
  if (!isValidGoal(goal)) return 0
  if (value <= 0) return 0
  return Math.min(100, Math.floor((value / goal) * 100))
}

export function goalReached(value, goal) {
  return isValidGoal(goal) && value >= goal
}

/** One history entry. `action` is '+5', '-1', 'Reset' or 'Undo'. */
export function makeHistoryEntry(id, action, from, to, at) {
  return { id, action, from, to, at }
}

/** Newest first, capped at HISTORY_LIMIT entries. */
export function pushHistory(history, entry) {
  return [entry, ...history].slice(0, HISTORY_LIMIT)
}

/** Undo the newest entry: value goes back to its `from`, entry is removed.
 *  Returns null when there is nothing to undo. */
export function undoHistory(history) {
  if (!history.length) return null
  const [latest, ...rest] = history
  return { value: latest.from, history: rest, undone: latest }
}

export function counterStats(history) {
  let increments = 0
  let decrements = 0
  let resets = 0
  for (const entry of history) {
    if (entry.action === 'Reset') resets += 1
    else if (entry.to > entry.from) increments += 1
    else if (entry.to < entry.from) decrements += 1
  }
  return { actions: history.length, increments, decrements, resets }
}

// -------------------------------------------------------------- stopwatch --

/** MM:SS.cc, growing to H:MM:SS.cc once an hour is reached. */
export function formatStopwatch(ms) {
  const total = Math.max(0, Math.floor(ms))
  const centiseconds = Math.floor((total % 1000) / 10)
  const seconds = Math.floor(total / 1000) % 60
  const minutes = Math.floor(total / 60000) % 60
  const hours = Math.floor(total / 3600000)
  const cc = String(centiseconds).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${ss}.${cc}`
  return `${String(minutes).padStart(2, '0')}:${ss}.${cc}`
}

/** Laps are stored oldest-first as { total } (elapsed ms at the lap).
 *  Returns display rows newest-first with each lap's own split time and
 *  fastest/slowest flags (only tagged when there are 2+ laps and the
 *  fastest and slowest splits actually differ). */
export function lapRows(laps) {
  const splits = laps.map((lap, i) => lap.total - (i === 0 ? 0 : laps[i - 1].total))
  const fastest = splits.length ? Math.min(...splits) : null
  const slowest = splits.length ? Math.max(...splits) : null
  const taggable = laps.length >= 2 && fastest !== slowest
  return laps
    .map((lap, i) => ({
      number: i + 1,
      split: splits[i],
      total: lap.total,
      isFastest: taggable && splits[i] === fastest,
      isSlowest: taggable && splits[i] === slowest,
    }))
    .reverse()
}

export function lapSummary(laps) {
  if (laps.length < 2) return null
  const splits = laps.map((lap, i) => lap.total - (i === 0 ? 0 : laps[i - 1].total))
  return {
    count: laps.length,
    fastest: Math.min(...splits),
    slowest: Math.max(...splits),
    average: Math.round(splits.reduce((sum, s) => sum + s, 0) / splits.length),
  }
}

// ------------------------------------------------------------- persistence --

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Validate whatever came out of localStorage (it may be hand-edited or
 *  corrupt) and always return a safe state. A stopwatch that was running
 *  keeps running across a refresh: `startedAt` is the wall-clock time the
 *  current run segment began, so elapsed = banked + (now - startedAt). */
export function sanitiseState(raw) {
  const fallback = {
    value: 0,
    step: DEFAULT_STEP,
    goal: DEFAULT_GOAL,
    history: [],
    nextId: 1,
    stopwatch: { banked: 0, startedAt: null, laps: [] },
  }
  if (!isPlainObject(raw)) return fallback

  const value = clampValue(raw.value)
  const step = isValidStep(raw.step) ? raw.step : DEFAULT_STEP
  const goal = isValidGoal(raw.goal) ? raw.goal : DEFAULT_GOAL

  const seenIds = new Set()
  const history = []
  for (const e of Array.isArray(raw.history) ? raw.history : []) {
    if (history.length >= HISTORY_LIMIT) break
    if (
      isPlainObject(e) &&
      Number.isInteger(e.id) &&
      e.id > 0 &&
      !seenIds.has(e.id) &&
      typeof e.action === 'string' &&
      e.action.length > 0 &&
      e.action.length <= 12 &&
      Number.isFinite(e.from) &&
      Number.isFinite(e.to) &&
      Number.isFinite(e.at)
    ) {
      seenIds.add(e.id)
      history.push(makeHistoryEntry(e.id, e.action, clampValue(e.from), clampValue(e.to), e.at))
    }
  }

  const maxId = history.reduce((max, e) => Math.max(max, e.id), 0)
  const nextId =
    Number.isInteger(raw.nextId) && raw.nextId > maxId ? raw.nextId : maxId + 1

  const sw = isPlainObject(raw.stopwatch) ? raw.stopwatch : {}
  const banked =
    Number.isFinite(sw.banked) && sw.banked >= 0 ? Math.floor(sw.banked) : 0
  const startedAt =
    Number.isFinite(sw.startedAt) && sw.startedAt > 0 ? sw.startedAt : null
  let lastTotal = 0
  const laps = []
  for (const lap of Array.isArray(sw.laps) ? sw.laps : []) {
    if (laps.length >= LAP_LIMIT) break
    if (isPlainObject(lap) && Number.isFinite(lap.total) && lap.total > lastTotal) {
      lastTotal = Math.floor(lap.total)
      laps.push({ total: lastTotal })
    }
  }

  return { value, step, goal, history, nextId, stopwatch: { banked, startedAt, laps } }
}

/** Current stopwatch elapsed time for a (sanitised) stopwatch state. */
export function elapsedAt(stopwatch, now) {
  if (stopwatch.startedAt === null) return stopwatch.banked
  return stopwatch.banked + Math.max(0, now - stopwatch.startedAt)
}
