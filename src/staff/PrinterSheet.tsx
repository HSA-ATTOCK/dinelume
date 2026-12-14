import { useEffect, useRef, useState } from 'react'
import type { Order } from '../../shared/types.ts'
import { Button, Segments, Switch, useToast } from '../lib/ui.tsx'
import { getPrinter, printed, printHtml, setPrinter, ticketHtml, type Printer } from './print.ts'
import { useStaff } from './Staff.tsx'
import { placeName } from './Floor.tsx'

/** Prints every order the moment the kitchen should start on it, on the one screen that has the printer. */
export function useTicketPrinter(orders: Order[]) {
  const { s } = useStaff(), [p, setP] = useState(getPrinter), first = useRef(true)
  const print = (o: Order) => { const h = ticketHtml(s, o, placeName(s, o), p); if (h) void printHtml(h) }
  useEffect(() => {
    const fresh = orders.filter(o => !printed.has(o.id))
    if (fresh.length) {
      printed.add(fresh.map(o => o.id))
      // A screen that was off for hours must not print the whole evening at once.
      if (p.on) for (const o of fresh) if (!first.current || Date.now() - o.acceptedAt! < 10 * 60e3) print(o)
    }
    first.current = false
  }, [orders.map(o => o.id).join(), p])
  return { p, set: (x: Printer) => { setPrinter(x); setP(x) }, print }
}

export function PrinterSheet({ p, set }: { p: Printer; set: (p: Printer) => void }) {
  const { s } = useStaff(), toast = useToast(), stations = s.restaurant.settings.stations
  const test = () => { const now = Date.now(); void printHtml(ticketHtml(s, { id: 'test', number: 1, visitId: '', status: 'accepted', createdAt: now, acceptedAt: now, dueAt: now, tables: [], items: stations.map((station, i) => ({ id: String(i), dishId: '', name: 'Test dish', size: null, price: 0, qty: i + 1, note: i ? '' : 'No onions', station, status: 'cooking', dinerId: null, readyAt: null })) }, 'Test ticket', p) ?? ''); toast('Test ticket sent to the printer') }
  return <div className="stack" style={{ gap: 20 }}><p>Orders can come out of a receipt printer next to the stove. Set this up only on the computer or tablet that is connected to the printer, and keep this page open there.</p>
    <Switch on={p.on} label={p.on ? 'This screen prints every new order' : 'This screen does not print'} onChange={on => set({ ...p, on })} />
    <div className="field"><span>Paper</span><Segments label="Paper" value={p.width} onChange={width => set({ ...p, width })} options={[['80', '80 mm'], ['58', '58 mm']]} /></div><div className="field"><span>Copies</span><Segments label="Copies" value={p.copies} onChange={copies => set({ ...p, copies })} options={[['1', 'One'], ['2', 'Two']]} /></div>
    {stations.length > 1 && <div className="field"><span>Print dishes for</span><div className="chips"><button type="button" aria-pressed={!p.stations.length} onClick={() => set({ ...p, stations: [] })}>Every station</button>{stations.map(x => <button type="button" key={x} aria-pressed={p.stations.includes(x)} onClick={() => set({ ...p, stations: p.stations.includes(x) ? p.stations.filter(y => y !== x) : [...p.stations, x] })}>{x}</button>)}</div></div>}
    <Button icon="print" onClick={test}>Print a test ticket</Button>
    <details><summary>Print without a question each time</summary><p className="dim" style={{ marginTop: 8 }}>Browsers ask before they print. To skip that on a Windows computer: make the receipt printer the default printer, close Chrome, add <code>--kiosk-printing</code> after chrome.exe in the Chrome shortcut, and open this page with that shortcut.</p></details></div>
}
