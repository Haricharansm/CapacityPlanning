import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowDown, ArrowRight, Boxes, CalendarDays, ChevronDown, CircleCheck, Clock3, Factory, Layers3, PackageCheck, RotateCcw, TriangleAlert, Users } from 'lucide-react'
import { clock, dateLabel, dateShort, dateTime, plan, plants, scenarios, stages, weeks, weekStart } from './planner'
import type { Plant, Scenario, Stage } from './planner'
import { Assistant } from './Assistant'
import { SapHandoff } from './SapHandoff'
import { StressTests } from './StressTests'
import { evaluateStress, stressCases } from './stressModel'
import type { StressCase } from './stressModel'
import './styles.css'

const format = (value: number) => value.toLocaleString('en-US')
const explanations = [
  'Use the existing shift calendar and carry any unfinished work into the next week.',
  'Move eligible work into spare prior-week capacity and carry finished inventory into peak week.',
  'Open a five-hour Monday shift across parallel converting lines. Delivery recovery assumes the shift is fully staffed.',
]

function App() {
  const [plant, setPlant] = useState<Plant>('Sussex')
  const [week, setWeek] = useState(1)
  const [scenario, setScenario] = useState<Scenario>(scenarios[0])
  const [stage, setStage] = useState<Stage>('Converting')
  const [selected, setSelected] = useState('')
  const [resetVersion, setResetVersion] = useState(0)
  const [stressCase, setStressCase] = useState<StressCase>(stressCases[0])
  const [stressChoice, setStressChoice] = useState(0)
  const stressResults = useMemo(() => evaluateStress(stressCase), [stressCase])
  const stressProposal = stressResults.choices[stressChoice]
  const comparisons = useMemo(() => scenarios.map(option => plan(plant, option, 1)), [plant])
  const scenarioIndex = scenarios.indexOf(scenario)
  const peak = comparisons[scenarioIndex]
  const result = useMemo(() => week === 1 ? peak : plan(plant, scenario, week), [plant, scenario, week, peak])
  const converting = result.capacity[2]
  const chosen = result.orders.find(order => order.id === selected) ?? result.atRisk[0] ?? result.due[0]
  const recovered = comparisons[0].atRisk.filter(order => !peak.atRisk.some(risk => risk.id === order.id))
  const extra = result.staffingRows.find(row => row.shift === 'Extra')
  const runs = result.weekRuns.filter(run => run.stage === stage)
  const rows = Array.from(new Map(runs.map(run => [run.shift + run.line, { line: run.line, shift: run.shift }])).values())
    .sort((a, b) => Number(a.shift === 'Extra') - Number(b.shift === 'Extra') || a.line.localeCompare(b.line))
  const start = weekStart(week)
  const days = Array.from({ length: 5 }, (_, i) => start + i * 24)
  const scheduledConverting = result.weekRuns.filter(run => run.stage === 'Converting')
    .reduce((hours, run) => hours + run.end - run.start, 0)
  const movedHours = comparisons[0].capacity[2].load - peak.capacity[2].load
  const prebuildSummary = peak.prebuilt
    ? format(peak.prebuilt) + ' units carried into peak week · ' + movedHours + ' converting line-hours moved'
    : ''
  function changeWeek(value: number) {
    setWeek(value)
    setSelected('')
  }
  function reset() {
    setPlant('Sussex')
    changeWeek(1)
    setScenario(scenarios[0])
    setStage('Converting')
    setStressCase(stressCases[0])
    setStressChoice(0)
    setResetVersion(version => version + 1)
  }
  const describeOrder = (order: typeof chosen, option = peak) => {
    const day = weekStart(order.week)
    const mondayHours = (option.capacity[2].available - option.extraLineHours) / 5 + (order.week === 1 ? option.extraLineHours : 0)
    const mondayShort = order.priority && order.atRisk && order.due < day + 24 && order.hours > mondayHours
    return `${order.id} is projected ${order.atRisk ? 'late' : 'on time'}. Customer due: ${dateTime(order.due)}. Projected completion: ${dateTime(order.completion)}. Requires ${order.hours} converting line-hours.`
      + (mondayShort ? ` Monday offers only ${mondayHours} converting line-hours, so ${order.hours - mondayHours} line-hours miss the Monday deadline.` : '')
  }
  const peakFacts = comparisons.map((option, index) => {
    const { load, available, utilization } = option.capacity[2]
    const shift = option.staffingRows.find(row => row.shift === 'Extra')
    const late = option.atRisk.length ? ' (' + option.atRisk.map(order => order.id).join(', ') + ')' : ''
    const mondayCapacity = comparisons[0].capacity[2].available / 5 + option.extraLineHours
    return `${scenarios[index]}: ${option.atRisk.length} late orders${late}; ${load}/${available} converting line-hours (${utilization}%); Monday has ${mondayCapacity} converting line-hours; ${option.prebuilt} prebuilt units; ${option.extraLabor} extra labor-hours.`
      + (shift ? ` Extra shift: ${shift.window}, adds ${option.extraLineHours} line-hours; ${shift.required} operators required, ${shift.available} available, ${shift.gap} more needed. Zero late orders assumes the shift is fully staffed.` : '')
  })
  const onTimeOptions = scenarios.filter((_, index) => comparisons[index].atRisk.length === 0)
  const peakExtraGap = comparisons[2].staffingRows.find(row => row.shift === 'Extra')?.gap ?? 0
  const assistantFacts = {
    orders: peak.orders.map(order => ({
      id: order.id, week: weeks[order.week], detail: describeOrder(order),
      options: order.week === 1 ? comparisons.map((option, index) => {
        const projected = option.orders.find(item => item.id === order.id)!
        return { scenario: scenarios[index], completion: dateTime(projected.completion),
          status: projected.atRisk ? 'Late' : index === 2 ? 'On time if the shift is staffed' : 'On time' }
      }) : [],
    })),
    staffingNote: peakExtraGap ? `Peak-week extra-shift results assume full staffing. ${peakExtraGap} more operators are needed.` : '',
    briefing: [
      `Plant: ${plant}. Selected week: ${weeks[week]}. Selected scenario: ${scenario}.`,
      `Peak-week options that meet every due date: ${onTimeOptions.join(', ') || 'none'}. An extra shift assumes full staffing.`,
      ...peakFacts,
      `Selected order: ${describeOrder(chosen)}`,
      ...result.due.filter(item => item.id !== chosen.id).map(order => describeOrder(order)),
      `Forecast: ${result.forecast} units including ${result.committed} committed units.`,
      ...result.capacity.map(row => `${row.stage} in selected week: ${row.load}/${row.available} line-hours.`),
    ].join('\n'),
  }
  return <>
    <header className="topbar"><div className="top-inner">
      <div className="brand"><span className="brand-symbol"><Layers3 size={21} /></span><span>SAXON</span></div>
      <span className="top-divider" /><span className="workspace">Planning workspace</span>
      <nav className="assistant-jump"><a href="#stress-tests">Stress tests</a><a href="#sap">SAP handoff</a><a href="#assistant">Ask the plan</a></nav>
      <span className="synthetic"><i />Illustrative demo • Synthetic data</span>
    </div></header>
    <main>
      <div className="intro">
        <div><div className="eyebrow"><span /> PRODUCTION &amp; STAFFING</div><h1>Capacity Planning</h1>
          <p>Can we meet customer due dates during peak week?</p></div>
        <div className="controls">
          <label>Plant<span><Factory size={15}/><select value={plant} onChange={event => {setPlant(event.target.value as Plant); setSelected('')}}>{plants.map(option => <option key={option}>{option}</option>)}</select><ChevronDown size={14}/></span></label>
          <label>Planning week<span><CalendarDays size={15}/><select value={week} onChange={event => changeWeek(Number(event.target.value))}>{weeks.map((option, i) => <option key={option} value={i}>{option}</option>)}</select><ChevronDown size={14}/></span></label>
          <button className="reset" onClick={reset}><RotateCcw size={15}/> Reset demo</button>
        </div>
      </div>

      <div className="scenario-strip">
        <span className="scenario-label">SCENARIO</span>
        <div className="scenario-buttons" role="group" aria-label="Scenario">
          {scenarios.map((option, i) => <button key={option} aria-pressed={scenario === option} onClick={() => setScenario(option)}>
            {i === 0 ? <Activity size={16}/> : i === 1 ? <Boxes size={16}/> : <Users size={16}/>} {option}
          </button>)}
        </div>
        <span className="week-range"><CalendarDays size={14}/> {dateShort(start)} – {dateShort(start + 96)}, 2026</span>
      </div>

      <section className={'outlook ' + (result.atRisk.length ? 'warning' : 'positive')} aria-live="polite">
        <span className="outlook-icon">{result.atRisk.length ? <TriangleAlert size={19}/> : <CircleCheck size={19}/>}</span>
        <div>
          <strong>{result.atRisk.length ? `${result.atRisk.length} of ${result.due.length} orders projected late` : extra ? 'All orders projected on time if the extra shift is staffed' : 'All orders projected on time'}</strong>
          <div>{week === 1 && prebuildSummary ? prebuildSummary + '. ' : ''}{result.atRisk.length
            ? result.atRisk.map(item => item.id).join(' and ') + (result.atRisk.length > 1 ? ' miss' : ' misses') + ' the customer deadline.'
            : extra ? `Monday 12:00–17:00 · ${result.lines} converting lines × 5 hours · ${extra.gap} operators to cover.` : 'The selected plan meets each committed due date.'}
            {week === 1 && recovered.length > 0 && ' Recovered: ' + recovered.map(order => order.id).join(', ') + '.'}</div>
        </div>
        {scenarioIndex === 1 && week === 1 && <button onClick={() => changeWeek(0)}>View prior week <ArrowRight size={15}/></button>}
        {scenarioIndex === 1 && week === 0 && <button onClick={() => changeWeek(1)}>View peak week <ArrowRight size={15}/></button>}
        {scenarioIndex === 0 && result.atRisk.length > 0 && <a href="#orders">Review orders <ArrowDown size={15}/></a>}
      </section>

      <div className="metrics">
        <Metric icon={<Boxes size={19}/>} label="Forecast volume" value={format(result.forecast)} unit="units" note="Total demand estimate" />
        <Metric icon={<PackageCheck size={19}/>} label="Committed orders" value={format(result.committed)} unit="units" note={`${result.due.length} orders due · included in forecast`} />
        <Metric icon={<Activity size={19}/>} label="Converting load" value={`${converting.load} / ${converting.available}`} unit="line-hours" note={`${converting.utilization}% utilization`} alert={converting.load > converting.available} />
        <Metric icon={scenarioIndex === 1 ? <Boxes size={19}/> : <Users size={19}/>} label="Scenario impact"
          value={format(scenarioIndex === 1 && week !== 2 ? peak.prebuilt : result.extraLabor)} unit={scenarioIndex === 1 ? 'units' : 'labor-hours'}
          note={scenarioIndex === 1 && week !== 2 ? (week === 0 ? 'Finished goods built this week' : 'Finished goods carried into peak') : extra ? `+${result.extraLineHours} line-hours · ${extra.required} operators needed` : 'No additional staffing or inventory'}
        />
      </div>

      <div className="overview">
        <section className="panel capacity">
          <div className="panel-heading"><div><h2>Capacity by operation</h2><p>{plant} · {weeks[week]}</p></div><span className="mini-label">LINE-HOURS</span></div>
          <div className="capacity-rows">
            {result.capacity.map(row => <div className="capacity-row" key={row.stage}>
              <div className="bar-title"><strong>{row.stage}</strong>{row.load > row.available && <span className="pill risk">Bottleneck</span>}{row.load === row.available && <span className="pill full">At capacity</span>}<span className="bar-numbers">{row.load} / {row.available} h <b>{row.utilization}%</b></span></div>
              <div className="bar-track" aria-hidden="true"><span className={row.load >= row.available ? 'hot' : ''} style={{width: Math.min(row.utilization / 1.25, 100) + '%'}}/><i/></div>
            </div>)}
          </div>
          <div className="driver-list"><strong>Converting load by order</strong>{scheduledConverting !== converting.load && <p className="scheduled-note">{scheduledConverting} h scheduled this week after carryover.</p>}<div>{result.drivers.map(driver => <button key={driver.id} className={chosen.id === driver.id ? 'selected-driver' : ''} onClick={() => {setSelected(driver.id); document.getElementById('order-detail')?.scrollIntoView({block: 'nearest', behavior: 'smooth'})}}>{driver.id} <span>{driver.hours} h</span></button>)}</div></div>
        </section>

        <section className="panel comparison">
          <div className="panel-heading"><div><h2>Scenario comparison</h2><p>Peak Week · {plant}</p></div><span className="mini-label">3 OPTIONS</span></div>
          <div className="table-scroll"><table>
            <thead><tr><th scope="col">Measure</th>{['Current plan', 'Prebuild', 'Extra shift'].map((name, i) => <th scope="col" key={name} className={i === scenarioIndex ? 'active-col' : ''}><button aria-pressed={i === scenarioIndex} onClick={() => setScenario(scenarios[i])}>{name}</button></th>)}</tr></thead>
            <tbody>{['Converting utilization', 'Orders at risk', 'Extra labor-hours', 'Prebuilt units'].map((label, row) => <tr key={label}><th scope="row">{label}</th>{comparisons.map((item, i) => {
              const values = [item.capacity[2].utilization + '%', item.atRisk.length, item.extraLabor, format(item.prebuilt)]
              return <td key={scenarios[i]} className={i === scenarioIndex ? 'active-col' : ''}><span className={(row === 0 && item.capacity[2].utilization > 100) || (row === 1 && item.atRisk.length) ? 'bad-number' : ''}>{values[row]}</span></td>
            })}</tr>)}</tbody>
          </table></div>
          <p className="tradeoff"><span/> {explanations[scenarioIndex]}</p>
        </section>
      </div>

      <StressTests test={stressCase} choice={stressChoice} results={stressResults}
        onTest={test => { setStressCase(test); setStressChoice(0) }} onChoice={setStressChoice}/>
      <SapHandoff key={plant + resetVersion} plant={plant} scenario={scenario} comparisons={comparisons}
        stressProposal={stressProposal.changes.length > 0 ? {
          id: stressCase + stressChoice, label: stressCase + ' · ' + stressProposal.label,
          changes: stressProposal.changes, operators: stressProposal.operators,
        } : undefined}
        onScenario={option => { setScenario(option); changeWeek(1) }}
        onTrace={(orderId, orderWeek) => {
          setWeek(orderWeek)
          setSelected(orderId)
          setStage('Converting')
        }}/>
      <Assistant key={JSON.stringify([plant, week, scenario, chosen.id])} facts={assistantFacts}/>

      <div className="operations" id="orders">
        <section className="panel schedule">
          <div className="panel-heading"><div><h2>Production schedule</h2><p>{weeks[week]} · Select a run to inspect the order</p></div></div>
          <div className="stage-tabs" role="group" aria-label="Schedule operation">
            {stages.map(option => <button key={option} aria-pressed={stage === option} onClick={() => setStage(option)}>{option}</button>)}
          </div>
          <div className="table-scroll"><table className="schedule-table">
            <thead><tr><th scope="col">Line / shift</th>{days.map(day => <th key={day} scope="col">{dateLabel(day, {weekday:'short'})}<span>{dateShort(day)}</span></th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.line + row.shift}><th scope="row">{row.line}<span>{row.shift}</span></th>{days.map(day => {
              const dayRuns = runs.filter(run => run.line === row.line && run.shift === row.shift && run.start >= day && run.start < day + 24)
              return <td key={day}>{dayRuns.length ? dayRuns.map(run => <button key={run.start} className={'run ' + (run.prebuild ? 'prebuilt ' : '') + (run.shift === 'Extra' ? 'extra-run ' : '') + (chosen.id === run.id ? 'current-run' : '')} onClick={() => setSelected(run.id)} aria-pressed={chosen.id === run.id}>
                <strong>{run.id}</strong><span>{clock(run.start)}–{clock(run.end)}{run.prebuild && ' · Prebuild'}</span>
              </button>) : <span className="empty-slot">—</span>}</td>
            })}</tr>)}</tbody>
          </table></div>
          {runs.length === 0 && <p className="schedule-note">No production runs scheduled for this operation.</p>}
          <p className="schedule-note">Film → Printing → Converting. Each batch clears an operation before it starts the next. Times are plant-local.</p>
        </section>
        <aside className="panel detail" id="order-detail">
          <div className="panel-heading"><div><h2>Order details</h2><p>{chosen.name}</p></div></div>
          <div className="detail-body">
            <div className="detail-title"><strong>{chosen.id}</strong><span className={'pill ' + (chosen.atRisk ? 'risk' : 'good')}>{chosen.atRisk ? 'At risk' : 'On time'}</span></div>
            <dl><div><dt>SKU</dt><dd>{chosen.sku}</dd></div><div><dt>Priority</dt><dd>{chosen.priority ? 'Priority' : 'Standard'}</dd></div>
              <div><dt>Quantity</dt><dd>{format(chosen.quantity)} units</dd></div><div><dt>Converting rate</dt><dd>{format(chosen.rate)} units/h</dd></div>
              <div><dt>Customer due</dt><dd>{dateTime(chosen.due)}</dd></div><div><dt>Projected completion</dt><dd>{dateTime(chosen.completion)}</dd></div></dl>
            <label className="order-picker">Orders due this week<select value={result.due.some(order => order.id === chosen.id) ? chosen.id : ''} onChange={event => setSelected(event.target.value)}>
              {!result.due.some(order => order.id === chosen.id) && <option value="">Select an order</option>}
              {result.due.map(order => <option value={order.id} key={order.id}>{order.id} · {order.atRisk ? 'At risk' : 'On time'}</option>)}</select></label>
          </div>
        </aside>
      </div>

      <section className="panel staffing" id="staffing">
        <div className="panel-heading"><div><h2>Staffing by shift</h2><p>Operators required at the busiest point in each shift</p></div><Users size={20}/></div>
        {extra && <div className="staff-callout"><Clock3 size={17}/> <strong>Monday extra shift:</strong> {result.lines} parallel lines × 5 hours = {result.extraLineHours} line-hours. {extra.required} operators × 5 hours = {result.extraLabor} labor-hours. {extra.gap} additional operators needed ({extra.gap * 5} labor-hours to cover).</div>}
        <div className="table-scroll"><table>
          <thead><tr>{['Operation', 'Shift', 'Scheduled window', 'Required', 'Available', 'Gap'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{result.staffingRows.map(row => <tr key={row.stage + row.shift}><th scope="row">{row.stage}</th><td>{row.shift}</td><td>{row.window}</td><td>{row.required}</td><td>{row.available}</td><td>{row.gap ? <span className="pill risk">{row.gap} short</span> : '0'}</td></tr>)}</tbody>
        </table></div>
      </section>
      <footer><span>SAXON</span><span>Illustrative demo • Synthetic data</span></footer>
    </main>
  </>
}

function Metric({ icon, label, value, unit, note, alert = false }: {
  icon: React.ReactNode; label: string; value: string; unit: string; note: string; alert?: boolean
}) {
  return <div className={'metric ' + (alert ? 'metric-alert' : '')}>
    <div className="metric-label"><span>{icon}</span>{label}</div>
    <div className="metric-value">{value} <small>{unit}</small></div>
    <div className="metric-note">{note}</div>
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)
