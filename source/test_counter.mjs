// Logic tests for the React Counter + Stopwatch. Run: node test_counter.mjs
import {
  HISTORY_LIMIT,
  MAX_VALUE,
  MIN_VALUE,
  applyStep,
  clampValue,
  counterStats,
  elapsedAt,
  formatStopwatch,
  goalPercent,
  goalReached,
  isValidGoal,
  isValidStep,
  lapRows,
  lapSummary,
  makeHistoryEntry,
  pushHistory,
  sanitiseState,
  undoHistory,
} from './src/counterLogic.js'

let passed = 0
let failed = 0
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (ok) passed += 1
  else {
    failed += 1
    console.log(`FAIL ${name}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`)
  }
}

// clamp + step
check('clamp normal', clampValue(42), 42)
check('clamp high', clampValue(10_000_000), MAX_VALUE)
check('clamp low', clampValue(-10_000_000), MIN_VALUE)
check('clamp NaN', clampValue(NaN), 0)
check('clamp rounds', clampValue(4.6), 5)
check('step up', applyStep(0, 5, 1), { value: 5, changed: true })
check('step down below zero', applyStep(3, 5, -1), { value: -2, changed: true })
check('step pinned at max', applyStep(MAX_VALUE, 100, 1), { value: MAX_VALUE, changed: false })
check('step pinned at min', applyStep(MIN_VALUE, 100, -1), { value: MIN_VALUE, changed: false })
check('step partial clamp', applyStep(MAX_VALUE - 3, 10, 1), { value: MAX_VALUE, changed: true })

// step / goal validation
check('step 1 ok', isValidStep(1), true)
check('step 1000 ok', isValidStep(1000), true)
check('step 0 bad', isValidStep(0), false)
check('step 1001 bad', isValidStep(1001), false)
check('step 2.5 bad', isValidStep(2.5), false)
check('step text bad', isValidStep('5'), false)
check('goal 100 ok', isValidGoal(100), true)
check('goal 0 bad', isValidGoal(0), false)
check('goal negative bad', isValidGoal(-5), false)

// goal progress
check('percent 0', goalPercent(0, 100), 0)
check('percent negative value', goalPercent(-20, 100), 0)
check('percent half', goalPercent(50, 100), 50)
check('percent floors', goalPercent(1, 3), 33)
check('percent exact', goalPercent(100, 100), 100)
check('percent over clamps', goalPercent(250, 100), 100)
check('percent bad goal', goalPercent(50, 0), 0)
check('reached at goal', goalReached(100, 100), true)
check('reached over goal', goalReached(101, 100), true)
check('not reached', goalReached(99, 100), false)

// history
let history = []
history = pushHistory(history, makeHistoryEntry(1, '+5', 0, 5, 1000))
history = pushHistory(history, makeHistoryEntry(2, '+5', 5, 10, 2000))
history = pushHistory(history, makeHistoryEntry(3, '−1', 10, 9, 3000))
check('history newest first', history.map((e) => e.id), [3, 2, 1])
const undone = undoHistory(history)
check('undo value', undone.value, 10)
check('undo removes entry', undone.history.map((e) => e.id), [2, 1])
check('undo empty', undoHistory([]), null)
let big = []
for (let i = 1; i <= HISTORY_LIMIT + 10; i += 1) {
  big = pushHistory(big, makeHistoryEntry(i, '+1', i - 1, i, i))
}
check('history capped', big.length, HISTORY_LIMIT)
check('history cap keeps newest', big[0].id, HISTORY_LIMIT + 10)
check(
  'stats',
  counterStats([
    makeHistoryEntry(1, '+5', 0, 5, 1),
    makeHistoryEntry(2, '−5', 5, 0, 2),
    makeHistoryEntry(3, 'Reset', 9, 0, 3),
    makeHistoryEntry(4, '+1', 0, 1, 4),
  ]),
  { actions: 4, increments: 2, decrements: 1, resets: 1 },
)
check('stats empty', counterStats([]), { actions: 0, increments: 0, decrements: 0, resets: 0 })

// stopwatch formatting
check('format zero', formatStopwatch(0), '00:00.00')
check('format centiseconds', formatStopwatch(1234), '00:01.23')
check('format truncates not rounds', formatStopwatch(1999), '00:01.99')
check('format minute', formatStopwatch(65250), '01:05.25')
check('format just under hour', formatStopwatch(3599990), '59:59.99')
check('format hour', formatStopwatch(3600000), '1:00:00.00')
check('format hours', formatStopwatch(3723450), '1:02:03.45')
check('format negative', formatStopwatch(-500), '00:00.00')

// laps
check('lap rows empty', lapRows([]), [])
check('single lap untagged', lapRows([{ total: 5000 }]), [
  { number: 1, split: 5000, total: 5000, isFastest: false, isSlowest: false },
])
const rows = lapRows([{ total: 10000 }, { total: 25000 }, { total: 33000 }])
check('lap rows newest first', rows.map((r) => r.number), [3, 2, 1])
check('lap splits', rows.map((r) => r.split), [8000, 15000, 10000])
check('fastest tagged', rows.find((r) => r.isFastest).number, 3)
check('slowest tagged', rows.find((r) => r.isSlowest).number, 2)
const equalRows = lapRows([{ total: 10000 }, { total: 20000 }])
check('equal laps untagged', equalRows.every((r) => !r.isFastest && !r.isSlowest), true)
check('summary needs 2 laps', lapSummary([{ total: 5000 }]), null)
check('summary', lapSummary([{ total: 10000 }, { total: 25000 }, { total: 33000 }]), {
  count: 3,
  fastest: 8000,
  slowest: 15000,
  average: 11000,
})

// elapsed derivation
check('elapsed paused', elapsedAt({ banked: 5000, startedAt: null, laps: [] }, 99999), 5000)
check('elapsed running', elapsedAt({ banked: 5000, startedAt: 10000, laps: [] }, 13500), 8500)
check('elapsed clock skew', elapsedAt({ banked: 5000, startedAt: 10000, laps: [] }, 9000), 5000)

// sanitise
const fresh = sanitiseState(null)
check('sanitise null', fresh, {
  value: 0,
  step: 1,
  goal: 100,
  history: [],
  nextId: 1,
  stopwatch: { banked: 0, startedAt: null, laps: [] },
})
check('sanitise garbage', sanitiseState('hello').value, 0)
const restored = sanitiseState({
  value: 42,
  step: 5,
  goal: 200,
  history: [makeHistoryEntry(7, '+5', 37, 42, 123)],
  nextId: 8,
  stopwatch: { banked: 3000, startedAt: 50000, laps: [{ total: 1000 }, { total: 2500 }] },
})
check('restore value/step/goal', [restored.value, restored.step, restored.goal], [42, 5, 200])
check('restore history', restored.history.length, 1)
check('restore nextId', restored.nextId, 8)
check('restore running stopwatch', restored.stopwatch.startedAt, 50000)
const dirty = sanitiseState({
  value: 'lots',
  step: -3,
  goal: 0,
  history: [
    makeHistoryEntry(2, '+1', 0, 1, 5),
    makeHistoryEntry(2, '+1', 1, 2, 6), // duplicate id
    { id: 'x', action: '+1', from: 0, to: 1, at: 7 },
    null,
    makeHistoryEntry(3, 'x'.repeat(40), 0, 1, 8), // action too long
  ],
  nextId: 1, // too small — must be repaired past max id
  stopwatch: {
    banked: -100,
    startedAt: 'soon',
    laps: [{ total: 5000 }, { total: 4000 }, { total: 9000 }, { total: 'x' }],
  },
})
check('dirty value', dirty.value, 0)
check('dirty step', dirty.step, 1)
check('dirty goal', dirty.goal, 100)
check('dirty history keeps one', dirty.history.map((e) => e.id), [2])
check('dirty nextId repaired', dirty.nextId, 3)
check('dirty banked', dirty.stopwatch.banked, 0)
check('dirty startedAt', dirty.stopwatch.startedAt, null)
check('dirty laps monotonic', dirty.stopwatch.laps, [{ total: 5000 }, { total: 9000 }])

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
