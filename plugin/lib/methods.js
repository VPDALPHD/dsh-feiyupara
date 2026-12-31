// Inputs are scores of available actions under each observable criterion.
// The executor never sees a target, example, source id or user-supplied code.
export function execute(rule, rows, valid, evidence) {
  const steps = Array.isArray(rule) ? rule : rule?.steps
  if (!rows.length || !Array.isArray(steps) || !steps.length || steps.length > 2) return -1
  if (rule.single && valid?.filter(Boolean).length !== 1) return -1
  let strength
  let remaining = rows.map((_, i) => i)
  for (const step of steps) {
    if (!Number.isInteger(step) || step < 0) return -1
    let best = -Infinity,
      ties = []
    for (const i of remaining) {
      const value = rows[i][step]
      const score = typeof value === 'function' ? value() : value
      if (!Number.isFinite(score)) return -1
      if (score > best) {
        best = score
        ties = [i]
      } else if (score === best) ties.push(i)
    }
    strength ??= best
    remaining = ties
    if (remaining.length === 1) break
  }
  // Evidence can veto a finalist, never promote a lower ranked alternative.
  if (valid) remaining = remaining.filter((i) => valid[i])
  if (remaining.length !== 1) return -1
  const i = remaining[0]
  // A useful ranking signal need not be sufficient evidence for acceptance.
  const support = evidence?.[i]?.[steps[0]] ?? strength
  return rule.above !== undefined && !(support > rule.above) ? -1 : i
}

export function decide(programs, rows, valid, evidence) {
  if (!Array.isArray(programs) || !programs.length) return -1
  const first = execute(programs[0], rows, valid, evidence)
  if (first < 0) return -1
  for (let i = 1; i < programs.length; i++) if (execute(programs[i], rows, valid, evidence) !== first) return -1
  return first
}

// Only trusted, resettable offline environments supply open(). Engines and
// tools on the real account never get replayed. No function is deserialized.
export function scorePrograms(programs, tasks) {
  let hits = 0,
    errors = 0,
    absent = 0,
    falseOffers = 0,
    cost = 0
  for (const task of tasks) {
    if (task.open) {
      const run = task.open()
      const answer = decide(programs, run.rows, run.valid)
      const outcome = run.finish(answer)
      cost += outcome.cost || 0
      if (answer >= 0 && outcome.ok === true) hits++
      else if (answer >= 0 && outcome.ok === false) errors++
      continue
    }
    const { rows, valid, evidence, goal, without } = task
    if (!Number.isInteger(goal) || goal < -1 || goal >= rows.length) continue
    if (without) {
      absent++
      if (decide(programs, without.rows, without.valid, without.evidence) >= 0) falseOffers++
    }
    const answer = decide(programs, rows, valid, evidence)
    if (answer < 0) continue
    if (answer === goal) hits++
    else errors++
  }
  return { count: tasks.length, hits, errors, absent, falseOffers, cost }
}

// A task adapter may also physically remove the item being looked for.
// Learn a lower bound from the strongest false offer seen in those trials.
// It is a gate on this program's first criterion, not a probability.
function calibrate(steps, teaching) {
  let above = -Infinity
  for (const { without, goal } of teaching) {
    if (!without || !Number.isInteger(goal)) continue
    const i = execute(steps, without.rows, without.valid)
    if (i >= 0) above = Math.max(above, without.evidence?.[i]?.[steps[0]] ?? without.rows[i][steps[0]])
  }
  return Number.isFinite(above) ? { steps, above } : steps
}

// Both sets must contain independently grounded outcomes. Once selected,
// the complete set of tied hypotheses gets ONE check, no runner-up search.
export function induce(teaching) {
  let programs = [],
    best = 0,
    size = Infinity,
    cheapest = Infinity
  const width = teaching[0]?.width ?? teaching.find((x) => x.rows?.length)?.rows[0].length ?? 0
  const consider = (steps) => {
    const program = calibrate(steps, teaching)
    const { hits, errors, falseOffers, cost } = scorePrograms([program], teaching)
    const length = steps.length + Number(program.above !== undefined)
    if (errors || falseOffers || hits < 3 || hits < best) return
    if (hits === best && (cost > cheapest || (cost === cheapest && length > size))) return
    if (hits > best || cost < cheapest || length < size) programs = []
    cheapest = cost
    best = hits
    size = length
    programs.push(program)
  }
  for (let i = 0; i < width; i++) {
    consider([i])
    for (let j = 0; j < width; j++) if (i !== j) consider([i, j])
  }
  return { programs, train: scorePrograms(programs, teaching) }
}

export function verify({ programs, train }, check) {
  const validation = scorePrograms(programs, check)
  if (train.hits < 3 || validation.hits < 2 || validation.errors || validation.falseOffers) programs = []
  return { programs, train, validation }
}

export function fitPrograms(teaching, check) {
  return verify(induce(teaching), check)
}
