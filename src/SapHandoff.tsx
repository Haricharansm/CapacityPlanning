import { useState } from 'react'
import { ArrowDownToLine, ArrowRight, Database, FileCheck2 } from 'lucide-react'
import { clock, dateShort, dateTime, scenarios, stages, weekStart } from './planner'
import type { plan, Plant, Scenario } from './planner'
import type { SapChange as Change } from './stressModel'

type Plan = ReturnType<typeof plan>
type StressProposal = { id: string; label: string; changes: Change[]; operators?: number }
const replies = ['Apply all', 'Reject first record', 'Supersede first record'] as const
type Receipt = { scenario: Scenario; changes: Change[]; readback?: Record<string, string> }
type Reply = typeof replies[number]

function simulateReadback(changes: Change[], reply: Reply) {
  return Object.fromEntries(changes.map((change, index) => [
    change.record, index > 0 || reply === 'Apply all' ? change.after
      : reply === 'Reject first record' ? change.before : 'Newer SAP plan revision',
  ]))
}

function ChangeTable({ changes }: { changes: Change[] }) {
  return <div className="table-scroll"><table>
    <thead><tr>{['SAP record', 'Field', 'Before', 'Proposed'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{changes.map(change => <tr key={change.record}><th scope="row">{change.record}</th><td>{change.field}</td><td>{change.before}</td><td>{change.after}</td></tr>)}</tbody>
  </table></div>
}

function Readback({ changes, values }: { changes: Change[]; values: Record<string, string> }) {
  return <ul>{changes.map(change => {
    const actual = values[change.record]
    const status = actual === change.after ? 'Accepted' : actual === change.before ? 'Rejected' : 'Superseded'
    return <li key={change.record}>{status} · {change.record} · {actual}</li>
  })}</ul>
}

function StressReview({ proposal }: { proposal: StressProposal }) {
  const [confirmed, setConfirmed] = useState(false)
  const [approved, setApproved] = useState(false)
  const [readback, setReadback] = useState<Record<string, string>>()
  const [reply, setReply] = useState<Reply>(replies[0])
  return <section className="sap-step" id="stress-sap">
    <div className="sap-step-head"><div><h3>Stress test SAP proposal</h3><p>{proposal.label} · Synthetic planning records</p></div>
      <a className="sap-link" href="#stress-tests">Back to comparison <ArrowRight size={14}/></a></div>
    <ChangeTable changes={proposal.changes}/>
    {proposal.operators && <div className="sap-checks"><label><input type="checkbox" checked={confirmed}
      onChange={event => setConfirmed(event.target.checked)} disabled={approved}/>
      Simulate Operations confirming {proposal.operators} recovery shift operators</label></div>}
    {!approved && <button className="reset sap-approve" disabled={Boolean(proposal.operators) && !confirmed}
      onClick={() => setApproved(true)}><FileCheck2 size={15}/> Approve stress test proposal</button>}
    {approved && <div className="sap-receipt" role="status">
      <strong>{readback ? 'Stress test proposal reconciled' : 'Approved in the simulator'}</strong>
      {readback ? <Readback changes={proposal.changes} values={readback}/> : <div className="sap-reconcile">
        <label className="sap-picker">Simulated SAP response<select aria-label="Stress test SAP response"
          value={reply} onChange={event => setReply(event.target.value as Reply)}>
          {replies.map(item => <option key={item}>{item}</option>)}</select></label>
        <button className="reset" onClick={() => setReadback(simulateReadback(proposal.changes, reply))}>Reconcile stress test proposal</button>
      </div>}
    </div>}
  </section>
}
const units = (value: number) => value.toLocaleString('en-US')
const componentNames = ['Film stock', 'Printing ink', 'Packaging']
const coverageMultipliers = { Sussex: [1.2, 1.05, 1.1], Elkhorn: [1.1, 1.15, 1.2] }
const plantCodes = { Sussex: 'SX01', Elkhorn: 'EL01' }

function changesFor(index: number, plant: Plant, baseline: Plan, selected: Plan): Change[] {
  if (index === 1) {
    return selected.orders.filter(order => order.prebuild).map(order => {
      const original = baseline.allRuns.filter(run => run.id === order.id && run.stage === 'Converting')
      const moved = selected.allRuns.filter(run => run.id === order.id && run.stage === 'Converting' && run.prebuild)
      const remaining = selected.allRuns.filter(run => run.id === order.id && run.stage === 'Converting' && !run.prebuild)
      const movedUnits = moved.reduce((total, run) => total + (run.end - run.start) * order.rate, 0)
      const window = (runs: typeof original) => dateShort(Math.min(...runs.map(run => run.start)))
      return {
        record: `Planned order PL-${order.id.split('-')[1]} · ${order.id}`,
        field: 'Converting lot split and start dates',
        before: `${units(order.quantity)} units starting ${window(original)}`,
        after: `${units(movedUnits)} units starting ${window(moved)}; ${units(order.quantity - movedUnits)} units starting ${window(remaining)}`,
      }
    })
  }
  if (index === 2) {
    const lines = Array.from({ length: selected.lines }, (_, i) => `${plantCodes[plant]}-C-0${i + 1}`)
    return lines.map(line => ({
      record: `Work center ${line}`, field: `Capacity interval · ${dateShort(weekStart(1))}`,
      before: '08:00–12:00', after: '08:00–12:00 and 12:00–17:00 · +5 line-hours',
    }))
  }
  return []
}

export function SapHandoff({ plant, scenario, comparisons, stressProposal, onScenario, onTrace }: {
  plant: Plant; scenario: Scenario; comparisons: Plan[]
  stressProposal?: StressProposal
  onScenario: (scenario: Scenario) => void
  onTrace: (orderId: string, week: number) => void
}) {
  const [importedAt, setImportedAt] = useState('')
  const [orderId, setOrderId] = useState('')
  const [staffed, setStaffed] = useState(false)
  const [receipt, setReceipt] = useState<Receipt>()
  const [reply, setReply] = useState<Reply>('Apply all')
  const baseline = comparisons[0]
  const selectedIndex = scenarios.indexOf(scenario)
  const selected = comparisons[selectedIndex]
  const order = baseline.orders.find(item => item.id === orderId) ?? baseline.atRisk[0] ?? baseline.due[0]
  const projected = selected.orders.find(item => item.id === order.id)!
  const shift = selected.staffingRows.find(row => row.shift === 'Extra')
  const components = componentNames.map((name, index) => ({
    name, required: selected.prebuilt,
    available: Math.floor(selected.prebuilt * coverageMultipliers[plant][index]),
  }))
  const shortage = components.some(item => item.available < item.required)
  const changes = changesFor(selectedIndex, plant, baseline, selected)
  const refreshedCapacity = baseline.capacity[2].available + (receipt?.scenario === scenarios[2] && receipt.readback
    ? receipt.changes.filter(change => receipt.readback?.[change.record] === change.after).length * 5 : 0)
  const canSubmit = changes.length > 0 && !receipt && !shortage && (!shift?.gap || staffed)

  function importSnapshot() {
    setImportedAt(new Date().toLocaleString())
    setReceipt(undefined)
    setReply('Apply all')
    setStaffed(false)
    setOrderId('')
  }

  function applyProposal() {
    if (!canSubmit) return
    setReceipt({ scenario, changes })
  }

  function refresh() {
    if (!receipt || receipt.readback) return
    setReceipt({ ...receipt, readback: simulateReadback(receipt.changes, reply) })
  }

  return <section className="panel sap-panel" id="sap">
    <div className="panel-heading">
      <div><h2><Database size={18}/> SAP planning handoff</h2><p>Import a planning snapshot, trace an exception, and review proposed changes.</p></div>
      <span className="pill full">Simulation · Synthetic SAP data</span>
    </div>
    <div className="sap-body">
      <section className="sap-step">
        <div className="sap-step-head"><div><h3>Import SAP snapshot</h3><p>{plant} · Plant {plantCodes[plant]} · Peak Week</p></div>
          <button className="reset" onClick={importSnapshot}><ArrowDownToLine size={15}/>{importedAt ? 'Reload baseline snapshot' : 'Import demo snapshot'}</button>
        </div>
        {importedAt && <>
          <p className="sap-status" role="status">Imported {importedAt} · {receipt?.readback ? 'Revision 2 reconciled' : 'Revision 1 baseline'}</p>
          <div className="sap-metrics">
            <div><span>Demand forecast</span><strong>{units(baseline.forecast)}</strong><small>Planned independent requirements</small></div>
            <div><span>Committed demand</span><strong>{units(baseline.committed)}</strong><small>{baseline.due.length} sales schedule lines included in forecast</small></div>
            <div><span>Forecast above commitments</span><strong>{units(baseline.forecast - baseline.committed)}</strong><small>Forecast units without committed orders</small></div>
            <div><span>Open planned supply</span><strong>{units(baseline.due.reduce((sum, item) => sum + item.quantity, 0))}</strong><small>Planned production tied to these demands</small></div>
          </div>
          <p className="sap-note">Synthetic BOM component stock and work-center calendars are checked below. The demo snapshot assumes no finished stock already reserved against these orders.</p>
        </>}
      </section>
      {importedAt && <>
        <section className="sap-step">
          <div className="sap-step-head"><div><h3>Trace customer demand to operations</h3><p>Compare the imported projection with the selected scenario.</p></div>
          <label className="sap-picker">Sales order<select aria-label="Sales order" value={order.id} onChange={event => setOrderId(event.target.value)}>
            {baseline.orders.map(item => <option key={item.id} value={item.id}>{item.id} · {item.sku}</option>)}
          </select></label></div>
          <p className="sap-note"><strong>{order.id} · {order.name}</strong> · Due {dateTime(order.due)} · Imported finish {dateTime(order.completion)} · Scenario finish {dateTime(projected.completion)}</p>
          <div className="sap-routing">{stages.map(stage => {
            const runs = selected.allRuns.filter(run => run.id === order.id && run.stage === stage)
            const lines = [...new Set(runs.map(run => run.line))].map(line => plantCodes[plant] + '-' + line)
            const first = Math.min(...runs.map(run => run.start))
            const end = Math.max(...runs.map(run => run.end))
            return <div key={stage}><strong>{stage}</strong><span>{lines.join(', ')}</span><small>{dateShort(first)} {clock(first)} → {dateShort(end)} {clock(end)}</small></div>
          })}</div>
          <a className="sap-link" href="#order-detail" onClick={() => onTrace(order.id, order.week)}>Open order in schedule <ArrowRight size={14}/></a>
        </section>
        <section className="sap-step">
          <div className="sap-step-head"><div><h3>Review proposed SAP changes</h3><p>Planner reviews production changes. Operations confirms shift staffing.</p></div>
          <label className="sap-picker">Scenario<select aria-label="Scenario" value={scenario} onChange={event => onScenario(event.target.value as Scenario)}>
            {scenarios.map(option => <option key={option}>{option}</option>)}
          </select></label></div>
          <p className="sap-note">Imported converting capacity: {refreshedCapacity} line-hours · Scenario: {selected.capacity[2].available} line-hours · {selected.atRisk.length} projected late{shift?.gap && !staffed ? ' if fully staffed' : ''}.</p>
          {selectedIndex === 1 && <ul className="sap-checks" aria-label="Prior-week BOM coverage">
            {components.map(item => <li key={item.name}><strong>{item.name}</strong> · {units(item.available)} available / {units(item.required)} required in finished-unit equivalents · {item.available >= item.required ? 'Covered' : 'Short'}</li>)}
          </ul>}
          {shift && <div className="sap-checks">
            <p><strong>{shift.required} operators needed · {shift.available} available · {shift.gap} to assign</strong> · {selected.extraLabor} incremental labor-hours</p>
            {shift.gap > 0 && <label><input type="checkbox" checked={staffed} disabled={Boolean(receipt)} onChange={event => setStaffed(event.target.checked)}/> Simulate Operations confirming {shift.gap} additional operators</label>}
          </div>}
          {changes.length > 0 ? <ChangeTable changes={changes}/> : <p className="sap-note">Select prebuild or extra shift to review a change proposal.</p>}
          {changes.length > 0 && !receipt && <button className="reset sap-approve" disabled={!canSubmit} onClick={applyProposal}><FileCheck2 size={15}/> Approve simulated changes</button>}
          {receipt && <div className="sap-receipt" role="status">
            <strong>{receipt.scenario} · {receipt.readback ? 'Reconciled against simulated revision 2' : 'Approved in the simulator'}</strong>
            {receipt.readback ? <Readback changes={receipt.changes} values={receipt.readback}/> : <div className="sap-reconcile">
              <label className="sap-picker">Simulated SAP response<select aria-label="Simulated SAP response" value={reply} onChange={event => setReply(event.target.value as Reply)}>
                {replies.map(item => <option key={item}>{item}</option>)}
              </select></label>
              <button className="reset" onClick={refresh}>Refresh and reconcile</button>
            </div>}
          </div>}
        </section>
      </>}
      {stressProposal && <StressReview key={stressProposal.id} proposal={stressProposal}/>}
    </div>
  </section>
}
