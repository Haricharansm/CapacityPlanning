export const stages = ['Film production', 'Printing', 'Converting'] as const
export const scenarios = ['Current plan', 'Prebuild in prior week', 'Add a converting shift'] as const
export const plants = ['Sussex', 'Elkhorn'] as const
export const weeks = ['Prior Week', 'Peak Week', 'Following Week'] as const
export type Plant = typeof plants[number]
export type Stage = typeof stages[number]
export type Scenario = typeof scenarios[number]
export type Week = typeof weeks[number]
type Order = {
  id: string
  sku: string
  name: string
  priority: boolean
  week: number
  due: number
  hours: number
  rate: number
  prebuild?: number
  releaseWeek?: number
  setupHours?: number
  transitHours?: number
}
type Slot = { stage: Stage; line: string; shift: string; start: number; end: number }
export type Run = Slot & { id: string; prebuild: boolean }
const dayHours = 24
const dateOrigin = Date.UTC(2026, 10, 30)
const weekday = (week: number, day: number) => (week * 7 + day) * dayHours
const order = (id: string, sku: string, name: string, hours: number, rate: number, week: number, day: number, priority = false, prebuild = 0): Order =>
  ({ id, sku, name, hours, rate, week, due: weekday(week, day) + 17, priority, prebuild })

const data = {
  Sussex: {
    lines: 5, forecast: [94000, 142000, 48000], extraAvailable: 6,
    orders: [
      order('SO-1028', 'SX-160', 'Clear barrier film', 40, 1000, 0, 2),
      order('SO-1032', 'SX-240', 'Printed retail pouch', 40, 1000, 0, 4),
      order('SO-1042', 'SX-310', 'High-barrier stand-up pouch', 25, 1200, 1, 0, true),
      order('SO-1044', 'SX-225', 'Matte snack pouch', 20, 1000, 1, 2),
      order('SO-1047', 'SX-410', 'Printed refill pouch', 25, 900, 1, 3),
      order('SO-1051', 'SX-180', 'Clear zipper pouch', 25, 1100, 1, 4),
      order('SO-1056', 'SX-270', 'Standard seal pouch', 25, 1000, 1, 4, false, 20),
      order('SO-1061', 'SX-180', 'Clear zipper pouch', 30, 1100, 2, 4),
    ],
  },
  Elkhorn: {
    lines: 3, forecast: [42000, 57000, 34000], extraAvailable: 4,
    orders: [
      order('EL-2011', 'EL-105', 'Clear flat pouch', 30, 1100, 0, 4),
      order('EL-2020', 'EL-121', 'Gloss retail pouch', 12, 1000, 1, 0, true),
      order('EL-2024', 'EL-205', 'Printed liner', 18, 900, 1, 3),
      order('EL-2028', 'EL-330', 'Clear gusset pouch', 18, 1100, 1, 4, false, 12),
      order('EL-2033', 'EL-105', 'Clear flat pouch', 22, 1100, 2, 4),
    ],
  },
}

const staffing = {
  'Film production': { operators: 2, available: 2 },
  Printing: { operators: 2, available: 3 },
  Converting: { operators: 2 },
}

const upstream = (hours: number) => Math.ceil(hours / 12)
const stageHours = (stage: Stage, hours: number) => stage === 'Converting' ? hours : upstream(hours)
const slotWeek = (slot: Slot) => Math.floor(slot.start / 168)
const runSort = (a: Slot, b: Slot) => a.start - b.start || a.line.localeCompare(b.line)
const quantity = (item: Order) => item.hours * item.rate

type CapacityWindow = { line: string; start: number; end: number }
export type PlanInputs = {
  outage?: CapacityWindow
  recovery?: CapacityWindow[]
  printingReady?: { orderId: string; hour: number }
  transfer?: { orderId: string; from: Plant; to: Plant; releaseWeek: number; setupHours: number; transitHours: number }
}

export function plan(plant: Plant, scenario: Scenario, week: number, inputs: PlanInputs = {}) {
  const { lines, forecast, extraAvailable, orders: localOrders } = data[plant]
  const transfer = inputs.transfer
  const orders = transfer?.from === plant ? localOrders.filter(item => item.id !== transfer.orderId) : [...localOrders]
  if (transfer?.to === plant) {
    const item = data[transfer.from].orders.find(order => order.id === transfer.orderId)
    if (!item) throw new Error('Unknown transfer order: ' + transfer.orderId)
    orders.push({ ...item, releaseWeek: transfer.releaseWeek, setupHours: transfer.setupHours, transitHours: transfer.transitHours })
  }
  let slots: Slot[] = []
  for (let w = 0; w <= weeks.length; w++) {
    for (let day = 0; day < 5; day++) {
      const start = weekday(w, day)
      slots.push(
        { stage: stages[0], line: 'F-01', shift: 'Early', start, end: start + 8 },
        { stage: stages[1], line: 'P-01', shift: 'Morning', start: start + 4, end: start + 12 },
      )
      for (let line = 1; line <= lines; line++) {
        const name = 'C-0' + line
        slots.push({ stage: stages[2], line: name, shift: 'Day', start: start + 8, end: start + 12 })
        if (w === 1 && day === 0 && scenario === scenarios[2]) {
          slots.push({ stage: stages[2], line: name, shift: 'Extra', start: start + 12, end: start + 17 })
        }
      }
    }
  }
  if (inputs.outage) {
    const outage = inputs.outage
    slots = slots.flatMap(slot => {
      if (slot.stage !== 'Converting' || slot.line !== outage.line || slot.end <= outage.start || slot.start >= outage.end) return [slot]
      return [
        { ...slot, end: Math.min(slot.end, outage.start) },
        { ...slot, start: Math.max(slot.start, outage.end) },
      ].filter(window => window.end > window.start)
    })
  }
  for (const window of inputs.recovery ?? []) {
    if (slots.some(slot => slot.line === window.line && slot.start < window.end && slot.end > window.start)
      || (inputs.outage?.line === window.line && inputs.outage.start < window.end && inputs.outage.end > window.start)) {
      throw new Error('Recovery interval overlaps an existing shift or outage')
    }
    slots.push({ ...window, stage: 'Converting', shift: 'Recovery' })
  }
  const batches = orders.flatMap(item => {
    const moved = scenario === scenarios[1] ? item.prebuild ?? 0 : 0
    return [
      { item, hours: item.hours - moved, week: item.releaseWeek ?? item.week, prebuild: false },
      ...(moved ? [{ item, hours: moved, week: item.week - 1, prebuild: true }] : []),
    ]
  }).sort((a, b) => a.week - b.week || Number(a.prebuild) - Number(b.prebuild)
    || Number(b.item.priority) - Number(a.item.priority) || (a.item.due - (a.item.transitHours ?? 0)) - (b.item.due - (b.item.transitHours ?? 0)) || a.item.id.localeCompare(b.item.id))

  const runs: Run[] = []
  const booked = new Set<string>()
  const completion = new Map<string, number>()
  for (const batch of batches) {
    let ready = weekday(batch.week, 0)
    for (const stage of stages) {
      const hours = stageHours(stage, batch.hours)
      if (stage === 'Printing' && inputs.printingReady?.orderId === batch.item.id) {
        ready = Math.max(ready, inputs.printingReady.hour)
      }
      let free = slots.filter(slot => slot.stage === stage && slot.end > ready)
        .flatMap(slot => Array.from({ length: slot.end - slot.start }, (_, index) => ({
          ...slot, start: slot.start + index, end: slot.start + index + 1,
        }))).filter(slot => slot.start >= ready && !booked.has(slot.line + '/' + slot.start)).sort(runSort)
      const setup = stage === 'Converting' ? batch.item.setupHours ?? 0 : 0
      if (setup) {
        const setupStart = free.find(slot => free.filter(candidate => candidate.line === slot.line
          && candidate.start >= slot.start && candidate.start < slot.start + setup).length === setup)
        if (!setupStart) throw new Error('No contiguous setup interval for ' + batch.item.id)
        const setupEnd = setupStart.start + setup
        for (let hour = setupStart.start; hour < setupEnd; hour++) booked.add(setupStart.line + '/' + hour)
        free = free.filter(slot => slot.start >= setupEnd)
      }
      if (free.length < hours) throw new Error('Planning horizon exceeded for ' + batch.item.id)
      const selected = free.slice(0, hours)
      for (const slot of selected) {
        booked.add(slot.line + '/' + slot.start)
        const previous = runs.find(run => run.line === slot.line && run.shift === slot.shift
          && run.id === batch.item.id && run.prebuild === batch.prebuild && run.end === slot.start)
        if (previous) previous.end = slot.end
        else runs.push({ ...slot, id: batch.item.id, prebuild: batch.prebuild })
      }
      ready = selected[selected.length - 1].end
    }
    completion.set(batch.item.id, Math.max(ready, completion.get(batch.item.id) ?? 0))
  }

  const ordersWithStatus = orders.map(item => ({
    ...item, quantity: quantity(item), completion: completion.get(item.id)!,
    delivery: completion.get(item.id)! + (item.transitHours ?? 0),
    atRisk: completion.get(item.id)! + (item.transitHours ?? 0) > item.due,
  }))
  const capacity = stages.map(stage => ({
    stage,
    load: batches.filter(batch => batch.week === week).reduce((sum, batch) => sum + stageHours(stage, batch.hours) + (stage === 'Converting' ? batch.item.setupHours ?? 0 : 0), 0),
    available: slots.filter(slot => slot.stage === stage && slotWeek(slot) === week).reduce((sum, slot) => sum + slot.end - slot.start, 0),
  })).map(row => ({ ...row, utilization: Math.round(100 * row.load / row.available) }))
  const due = ordersWithStatus.filter(item => item.week === week)
  const atRisk = due.filter(item => item.atRisk)
  const prebuilt = runs.filter(run => run.prebuild && run.stage === 'Converting' && run.end <= weekday(1, 0))
    .reduce((sum, run) => sum + (run.end - run.start) * orders.find(item => item.id === run.id)!.rate, 0)
  const weekRuns = runs.filter(run => slotWeek(run) === week).sort(runSort)
  const extraSlots = slots.filter(slot => slot.shift === 'Extra' && slotWeek(slot) === week)
  const staffingRows = [
    { stage: stages[0], shift: 'Early', window: 'Mon–Fri · 00:00–08:00', available: staffing[stages[0]].available },
    { stage: stages[1], shift: 'Morning', window: 'Mon–Fri · 04:00–12:00', available: staffing[stages[1]].available },
    { stage: stages[2], shift: 'Day', window: 'Mon–Fri · 08:00–12:00', available: lines * 2 },
    ...(extraSlots.length ? [{ stage: stages[2], shift: 'Extra', window: 'Mon · 12:00–17:00', available: extraAvailable }] : []),
  ].map(row => {
    const pool = weekRuns.filter(run => run.stage === row.stage && run.shift === row.shift)
    const concurrent = Math.max(0, ...pool.map(({ start }) => pool.filter(run => run.start <= start && run.end > start).length))
    const required = (row.shift === 'Extra' ? extraSlots.length : concurrent) * staffing[row.stage].operators
    return { ...row, required, gap: Math.max(0, required - row.available) }
  })
  const monday = weekday(week, 0)
  const mondayConvertingCapacity = slots.filter(slot => slot.stage === 'Converting' && slot.start >= monday && slot.start < monday + dayHours)
    .reduce((sum, slot) => sum + slot.end - slot.start, 0)
  const recoveryLabor = slots.filter(slot => slot.shift === 'Recovery')
    .reduce((sum, slot) => sum + (slot.end - slot.start) * staffing.Converting.operators, 0)
  const extraLineHours = extraSlots.reduce((sum, slot) => sum + slot.end - slot.start, 0)
  const drivers = batches.filter(batch => batch.week === week)
    .map(batch => ({ id: batch.item.id, hours: batch.hours }))
  return {
    capacity, due, atRisk, prebuilt, drivers, weekRuns, allRuns: runs, orders: ordersWithStatus, staffingRows,
    forecast: forecast[week], committed: due.reduce((sum, item) => sum + item.quantity, 0),
    mondayConvertingCapacity, recoveryLabor, extraLineHours, extraLabor: extraLineHours * staffing.Converting.operators, lines,
  }
}

export function dateLabel(hour: number, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(dateOrigin + hour * 3600000))
}
export const dateTime = (hour: number) => dateLabel(hour, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
export const dateShort = (hour: number) => dateLabel(hour, { month: 'short', day: 'numeric' })
export const weekStart = (week: number) => weekday(week, 0)
export const clock = (hour: number) => String(hour % 24).padStart(2, '0') + ':00'
