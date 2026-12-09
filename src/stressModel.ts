import { dateShort, dateTime, plan, scenarios, weekStart } from './planner'
import type { PlanInputs } from './planner'

export const stressCases = ['Line downtime', 'Late material receipt', 'Elkhorn transfer'] as const
export type StressCase = typeof stressCases[number]
export type SapChange = { record: string; field: string; before: string; after: string }
type Choice = { label: string; note: string; sx?: PlanInputs; el?: PlanInputs; changes: SapChange[]; operators?: number }
const peak = weekStart(1)
const monday = dateShort(peak)
const wednesday = dateShort(peak + 48)
const thursday = dateShort(peak + 72)
const friday = dateShort(peak + 96)
const outage = { line: 'C-01', start: peak + 8, end: peak + 17 }
const lostCapacity: SapChange = { record: 'Work center SX01-C-01', field: `Maintenance blackout · ${monday}`, before: '08:00–12:00 production', after: '08:00–17:00 unavailable' }
const recovery = (day: number, firstLine: number) => Array.from({ length: 6 - firstLine }, (_, index) => ({
  line: 'C-0' + (firstLine + index), start: peak + day * 24 + 12, end: peak + day * 24 + 17,
}))
const recoveryChanges = (windows: ReturnType<typeof recovery>): SapChange[] => windows.map(window => ({
  record: `Work center SX01-${window.line}`, field: `Recovery interval · ${dateShort(window.start)}`,
  before: 'No afternoon production', after: '12:00–17:00 · +5 line-hours',
}))
const originalReceipt = { orderId: 'SO-1047', hour: peak + 48 + 4 }
const delayedReceipt = { ...originalReceipt, hour: peak + 72 + 12 }
const receiptChange: SapChange = {
  record: 'Purchase order PO-4601047', field: 'Ink receipt / availability',
  before: `${wednesday} 04:00`, after: `${thursday} 12:00`,
}
const priorRecovery = { line: 'C-01', start: weekStart(0) + 4 * 24 + 12, end: weekStart(0) + 4 * 24 + 14 }
const transfer = { orderId: 'SO-1056', from: 'Sussex', to: 'Elkhorn', releaseWeek: 1, setupHours: 2, transitHours: 24 } as const
const transferChanges = (releaseWeek: number): SapChange[] => [
  { record: 'Planned order PL-1056', field: 'Production plant and release week', before: 'SX01 · Peak Week', after: `EL01 · ${releaseWeek === 0 ? 'Prior Week' : 'Peak Week'}` },
  { record: 'Production version EL01-SX270', field: 'Qualified routing', before: 'SX01 standard routing', after: 'EL01 qualified routing · 2 converting setup hours' },
  { record: 'Stock transport proposal STO-1056', field: 'Transfer of 25,000 units', before: 'Local production at Sussex', after: 'EL01 → SX01 · 24 elapsed hours · $650 synthetic freight' },
]
const definitions: Record<StressCase, { description: string; focus: string; choices: Choice[] }> = {
  'Line downtime': {
    description: 'Sussex converting line C-01 is unavailable Monday from 08:00 to 17:00. Compare a Monday recovery shift on four qualified lines with a Friday shift on all five.',
    focus: 'SO-1042',
    choices: [
      { label: 'Run with outage', note: 'Lose four scheduled Monday converting line-hours.', sx: { outage }, changes: [lostCapacity] },
      { label: 'Recover Monday', note: 'Four lines × five hours · 8 operators · 40 labor-hours.', sx: { outage, recovery: recovery(0, 2) }, changes: [lostCapacity, ...recoveryChanges(recovery(0, 2))], operators: 8 },
      { label: 'Recover Friday', note: 'Five lines × five hours · 10 operators · 50 labor-hours.', sx: { outage, recovery: recovery(4, 1) }, changes: [lostCapacity, ...recoveryChanges(recovery(4, 1))], operators: 10 },
    ],
  },
  'Late material receipt': {
    description: 'The ink for SO-1047 arrives after Thursday’s printing shift. The planner can advance other work while the order waits, or release qualified substitute ink.',
    focus: 'SO-1047',
    choices: [
      { label: 'Receipt on time', note: 'Ink becomes available Wednesday at 04:00.', sx: { printingReady: originalReceipt }, changes: [] },
      { label: 'Wait for receipt', note: 'Hold SO-1047 printing until Thursday at 12:00. Advance other eligible work.', sx: { printingReady: delayedReceipt }, changes: [receiptChange] },
      { label: 'Use approved substitute', note: 'Qualified alternate ink is available Wednesday at 04:00.', sx: { printingReady: originalReceipt }, changes: [receiptChange, {
        record: 'Production order component SO-1047/0020', field: 'Ink component and release',
        before: 'INK-047 from delayed receipt', after: `Approved INK-047A · released ${wednesday} 04:00`,
      }] },
    ],
  },
  'Elkhorn transfer': {
    description: 'SO-1056 is qualified at Elkhorn. Compare leaving it at Sussex with making it at Elkhorn in peak week or releasing it a week early.',
    focus: 'SO-1056',
    choices: [
      { label: 'Stay at Sussex', note: 'Keep the 25,000-unit order at its original plant.', changes: [] },
      { label: 'Make at Elkhorn in peak week', note: 'Reserve two converting setup hours and allow 24 elapsed hours for transit.', sx: { transfer }, el: { transfer }, changes: transferChanges(1) },
      { label: 'Prebuild at Elkhorn', note: 'Use prior-week capacity plus two Friday overtime line-hours, then allow 24 elapsed hours for transit.', sx: { transfer: { ...transfer, releaseWeek: 0 } }, el: { transfer: { ...transfer, releaseWeek: 0 }, recovery: [priorRecovery] }, changes: [...transferChanges(0), {
        record: 'Work center EL01-C-01', field: `Prior-week capacity · ${dateShort(priorRecovery.start)}`,
        before: '08:00–12:00', after: '08:00–14:00 · +2 line-hours',
      }], operators: 2 },
    ],
  },
}

export function evaluateStress(test: StressCase) {
  const { description, focus, choices } = definitions[test]
  const baseline = [...plan('Sussex', scenarios[0], 1).due, ...plan('Elkhorn', scenarios[0], 1).due]
  return { description, focus, choices: choices.map(choice => {
    const sussex = plan('Sussex', scenarios[0], 1, choice.sx)
    const elkhorn = plan('Elkhorn', scenarios[0], 1, choice.el)
    const orders = [
      ...sussex.due.map(order => ({ ...order, plant: 'Sussex' })),
      ...elkhorn.due.map(order => ({ ...order, plant: 'Elkhorn' })),
    ]
    const reference = orders.find(order => order.id === focus)!
    const changed = orders.flatMap(order => {
      const original = baseline.find(item => item.id === order.id)!
      return original.delivery !== order.delivery ? [{
        id: order.id, from: dateTime(original.delivery), to: dateTime(order.delivery), late: order.atRisk,
      }] : []
    })
    return { ...choice, sussex, elkhorn, orders, reference, changed,
      priorLoad: test === 'Elkhorn transfer' ? plan('Elkhorn', scenarios[0], 0, choice.el).capacity[2] : undefined,
      sussexLate: orders.filter(order => order.id.startsWith('SO-') && order.atRisk).length,
      elkhornLate: orders.filter(order => order.id.startsWith('EL-') && order.atRisk).length,
      mondayCapacity: sussex.mondayConvertingCapacity,
      labor: sussex.recoveryLabor + elkhorn.recoveryLabor,
    }
  }) }
}
