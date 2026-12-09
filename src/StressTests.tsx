import { ArrowRight, Clock3, FlaskConical } from 'lucide-react'
import { dateTime, stages } from './planner'
import { stressCases } from './stressModel'
import type { evaluateStress, StressCase } from './stressModel'

type Results = ReturnType<typeof evaluateStress>
const hours = (capacity: { load: number; available: number }) => `${capacity.load} / ${capacity.available} h`

export function StressTests({ test, choice, results, onTest, onChoice }: {
  test: StressCase; choice: number; results: Results
  onTest: (test: StressCase) => void; onChoice: (choice: number) => void
}) {
  const selected = results.choices[choice]
  const order = selected.reference
  const transfer = test === 'Elkhorn transfer'
  const downtime = test === 'Line downtime'
  const runs = (order.plant === 'Sussex' ? selected.sussex : selected.elkhorn).allRuns.filter(run => run.id === order.id)
  return <section className="panel sap-panel" id="stress-tests">
    <div className="panel-heading"><div><h2><FlaskConical size={18}/> Production stress tests</h2>
      <p>Sussex peak-week sandbox · includes Elkhorn receiving capacity</p></div><span className="pill full">Synthetic scenarios</span></div>
    <div className="sap-body">
      <section className="sap-step">
        <div className="stage-tabs stress-tabs" role="group" aria-label="Production disruption">
          {stressCases.map(item => <button key={item} aria-pressed={item === test} onClick={() => onTest(item)}>{item}</button>)}
        </div>
        <p className="sap-note">{results.description}</p>
        <div className="table-scroll stress-table"><table>
          <thead><tr>{['Recovery option', 'Sussex peak load / cap.', transfer ? 'Elkhorn peak load / cap.' : downtime ? 'Monday capacity' : 'Material constraint', 'Late orders SX / EL', order.id + ' delivery'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{results.choices.map((item, index) => <tr key={item.label} className={index === choice ? 'stress-selected' : ''}>
            <th scope="row"><button className="stress-choice" aria-pressed={index === choice} onClick={() => onChoice(index)}>{item.label}</button><small>{item.note}</small></th>
            <td>{hours(item.sussex.capacity[2])}</td>
            <td>{transfer ? hours(item.elkhorn.capacity[2]) : downtime ? item.mondayCapacity + ' h' : index === 1 ? 'Delayed receipt' : 'Ink released'}</td>
            <td>{item.sussexLate} / {item.elkhornLate}</td>
            <td><strong className={'pill ' + (item.reference.atRisk ? 'risk' : 'good')}>{item.reference.atRisk ? 'Late' : 'On time'}</strong><small>{dateTime(item.reference.delivery)}</small></td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <section className="sap-step">
        <div className="sap-step-head"><div><h3>{selected.label} · {order.id}</h3><p>{order.name} · {order.quantity.toLocaleString('en-US')} units · Producing plant {order.plant} · Customer due {dateTime(order.due)}</p></div>
          {selected.changes.length > 0 && <a className="sap-link" href="#stress-sap">Review SAP changes <ArrowRight size={14}/></a>}
        </div>
        <div className="sap-metrics stress-metrics">
          <div><span>Projected delivery</span><strong>{dateTime(order.delivery)}</strong><small>{order.atRisk ? 'After customer deadline' : 'Meets customer deadline'}</small></div>
          <div><span>Incremental labor</span><strong>{selected.labor} labor-hours</strong><small>{selected.operators ? `${selected.operators} operators to confirm` : 'Existing shift calendar'}</small></div>
          {transfer ? <div><span>Elkhorn prior-week load / cap.</span><strong>{selected.priorLoad && hours(selected.priorLoad)}</strong><small>{order.plant === 'Elkhorn' ? '2 setup hours · 24-hour transit · $650 freight' : 'No interplant shipment'}</small></div>
            : <div><span>{downtime ? 'Monday converting capacity' : 'Printing record'}</span>
              <strong>{downtime ? selected.mondayCapacity + ' line-hours' : dateTime(Math.min(...runs.filter(run => run.stage === 'Printing').map(run => run.start)))}</strong>
              <small>{downtime ? `${order.hours} hours required by ${order.id}` : 'Scheduled start after material release'}</small></div>}
        </div>
        <div className="sap-routing">{stages.map(stage => {
          const matching = runs.filter(run => run.stage === stage)
          return <div key={stage}><strong>{stage}</strong><span>{[...new Set(matching.map(run => run.line))].join(', ')}</span>
            <small><Clock3 size={12}/> {dateTime(Math.max(...matching.map(run => run.end)))} finish</small></div>
        })}</div>
        {selected.changed.length > 0 ? <details open><summary>Projected dates changed versus current plan ({selected.changed.length})</summary>
          <div className="table-scroll stress-table"><table><thead><tr>
            <th scope="col">Order</th><th scope="col">Current plan</th><th scope="col">Stress test</th><th scope="col">Due-date status</th>
          </tr></thead><tbody>{selected.changed.map(item => <tr key={item.id}><th scope="row">{item.id}</th><td>{item.from}</td><td>{item.to}</td><td>{item.late ? 'Late' : 'On time'}</td></tr>)}</tbody></table></div>
        </details> : <p className="sap-note">Projected deliveries match the current plan.</p>}
      </section>
    </div>
  </section>
}
