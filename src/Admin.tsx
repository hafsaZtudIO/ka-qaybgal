import { useCallback, useEffect, useState } from 'react'

import type { FormEvent } from 'react'

import { CalendarDays, CheckCheck, CheckCircle2, CircleAlert, Clock3, Download, LayoutDashboard, Plus, QrCode, Search, ShieldCheck, Users } from 'lucide-react'

import { api, errorMessage, exportCsvBlob } from './api'

import type { Attendee, CampusEvent, Category, EventInput, Ticket } from './types'

import { categories, categoryNames, Modal, Spinner, Status, useCopy, useEventTitle } from './ui'

import { QrScanner } from './Scanner'



function EventForm({ close, done, token }: { close: () => void; done: () => void; token: string }) {

  const { lang, t } = useCopy(), [busy, setBusy] = useState(false), [error, setError] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {

    e.preventDefault(); setBusy(true); setError(''); const data = new FormData(e.currentTarget)

    try {

      const date = new Date(String(data.get('startsAt')))

      if (!Number.isFinite(date.getTime())) { setError(t('Geli taariikh sax ah.','Enter a valid date.')); return }

      const body: EventInput = { title: String(data.get('title')), titleEn: String(data.get('titleEn')), description: String(data.get('description')), descriptionEn: String(data.get('descriptionEn')), category: data.get('category') as Category, venue: String(data.get('venue')), startsAt: date.toISOString(), capacity: Number(data.get('capacity')), duration: Number(data.get('duration')), organizer: String(data.get('organizer')) }

      await api('/admin/events', { method: 'POST', token, body }); done()

    } catch (e) { setError(errorMessage(e, lang)) } finally { setBusy(false) }

  }

  return <Modal title={t('Samee dhacdo cusub','Create an event')} close={close} wide><form className="create-event-form" onSubmit={submit}><div className="form-grid"><label>{t('Magaca dhacdada','Event title')}<input name="title" required maxLength={120} /></label><label>{t('Magaca Ingiriisiga (ikhtiyaari)','English title (optional)')}<input name="titleEn" maxLength={120} /></label><label>{t('Qaybta','Category')}<select name="category">{categories.map(c => <option key={c} value={c}>{categoryNames[c][lang === 'so' ? 0 : 1]}</option>)}</select></label><label>{t('Qabanqaabiyaha','Organizer')}<input name="organizer" required maxLength={120} /></label><label>{t('Goobta','Venue')}<input name="venue" required maxLength={160} /></label><label>{t('Taariikh & saacad','Date & time')}<input name="startsAt" type="datetime-local" required /></label><label>{t('Tirada kuraasta','Seat capacity')}<input name="capacity" type="number" min={1} max={10000} defaultValue={50} required /></label><label>{t('Muddada (daqiiqo)','Duration (minutes)')}<input name="duration" type="number" min={15} max={1440} step={1} defaultValue={90} required /></label><label className="span-two">{t('Faahfaahinta','Description')}<textarea name="description" rows={3} maxLength={2000} required /></label><label className="span-two">{t('Faahfaahin Ingiriisi ah (ikhtiyaari)','English description (optional)')}<textarea name="descriptionEn" rows={2} maxLength={2000} /></label></div>{error && <p className="form-error" role="alert">{error}</p>}<button className="button primary" disabled={busy}>{busy ? <Spinner /> : <Plus size={17} />}{t('Daabac dhacdada','Publish event')}</button></form></Modal>

}

export function Admin({ events, refresh, demo }: { events: CampusEvent[]; refresh: () => Promise<void>; demo: boolean }) {

  const { lang, t } = useCopy(), title = useEventTitle()

  const [token, setToken] = useState(() => sessionStorage.getItem('kaqaybgal-admin') || ''), [authenticated, setAuthenticated] = useState(false), [checking, setChecking] = useState(Boolean(token)), [error, setError] = useState(''), [busy, setBusy] = useState(false)

  const [selected, setSelected] = useState(events[0]?.id || ''), [attendees, setAttendees] = useState<Attendee[]>([]), [query, setQuery] = useState(''), [showCreate, setShowCreate] = useState(false), [showScanner, setShowScanner] = useState(false), [checkCode, setCheckCode] = useState(''), [checkResult, setCheckResult] = useState<Ticket | null>(null), [capacity, setCapacity] = useState('')

  const current = events.find(e => e.id === selected)

  const loadAttendees = useCallback(async () => { if (!selected || !authenticated) return; try { setAttendees(await api<Attendee[]>(`/admin/events/${selected}/attendees`, { token })) } catch (e) { setError(errorMessage(e, lang)); if (e && typeof e === 'object' && 'code' in e && e.code === 'UNAUTHORIZED') setAuthenticated(false) } }, [selected, authenticated, token, lang])

  useEffect(() => { if (token) { setChecking(true); api('/admin/session', { token }).then(() => setAuthenticated(true)).catch(() => { setAuthenticated(false); sessionStorage.removeItem('kaqaybgal-admin'); setToken('') }).finally(() => setChecking(false)) } }, [])

  useEffect(() => { void loadAttendees() }, [loadAttendees])

  useEffect(() => { setCapacity(String(current?.capacity || '')) }, [current?.capacity])

  useEffect(() => { if (!selected && events[0]) setSelected(events[0].id) }, [events, selected])

  async function login(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setBusy(true); setError(''); const code = String(new FormData(e.currentTarget).get('code')); try { await api('/admin/session', { token: code }); setToken(code); sessionStorage.setItem('kaqaybgal-admin', code); setAuthenticated(true) } catch (e) { setError(errorMessage(e, lang)) } finally { setBusy(false) } }

  async function checkIn(code: string) { setBusy(true); setError(''); setCheckResult(null); try { const result = await api<Ticket>('/admin/check-in', { method: 'POST', token, body: { code, eventId: selected } }); setCheckResult(result); setCheckCode(''); await refresh(); await loadAttendees() } catch (e) { setError(errorMessage(e, lang)) } finally { setBusy(false) } }

  const scanned = useCallback((code: string) => { setShowScanner(false); setCheckCode(code) }, [])

  async function changeCapacity(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setBusy(true); setError(''); try { await api(`/admin/events/${selected}/capacity`, { method: 'PATCH', token, body: { capacity: Number(capacity) } }); await refresh(); await loadAttendees() } catch (e) { setError(errorMessage(e, lang)) } finally { setBusy(false) } }

  async function exportCsv() { setError(''); try { const blob = await exportCsvBlob(`/admin/events/${selected}/export.csv`, token); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'ka-qaybgal-attendees.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) } catch { setError(t('Xogta lama soo dejin. Isku day mar kale.','The export failed. Please try again.')) } }

  if (checking) return <div className="loading-state page-width"><Spinner />{t('Waa la hubinayaa…','Checking session…')}</div>

  if (!authenticated) return <section className="login-section page-width"><div className="login-art"><span className="eyebrow">KA QAYBGAL / ORGANIZER</span><h1>{t('Qorshee.','Plan.')}<br />{t('Isku xidh.','Connect.')}<br /><span>{t('Soo dhawayn.','Welcome.')}</span></h1><p>{t('Dhacdo wanaagsan waxay ka bilaabataa qorshe wanaagsan.','A good event starts with a thoughtful plan.')}</p><LayoutDashboard size={150} strokeWidth={.7} /></div><form onSubmit={login} className="login-form"><span className="form-symbol"><ShieldCheck size={28} /></span><h2>{t('Aagga qabanqaabiyaha','Organizer workspace')}</h2><p>{t('Geli koodhka maamulka si aad u maamusho dhacdooyinka iyo tigidhada.','Enter the organizer code to manage events and tickets.')}</p><label>{t('Koodhka maamulka','Organizer code')}<input name="code" type="password" required autoComplete="current-password" /></label>{demo && <div className="demo-login"><span>{t('Koodhka tijaabada','Demo organizer code')}</span><code>kaqaybgal-demo</code></div>}{error && <p className="form-error" role="alert">{error}</p>}<button className="button primary full" disabled={busy}>{busy ? <Spinner /> : <ShieldCheck size={17} />}{t('Gal maamulka','Open workspace')}</button></form></section>

  const stats = [{ Icon: CalendarDays, label: t('Dhacdooyinka','Events'), value: events.length }, { Icon: Users, label: t('La xaqiijiyey','Confirmed'), value: events.reduce((n,e)=>n+e.confirmed,0) }, { Icon: Clock3, label: t('Liiska sugitaanka','Waitlisted'), value: events.reduce((n,e)=>n+e.waitlisted,0) }, { Icon: CheckCircle2, label: t('Soo galay','Checked in'), value: events.reduce((n,e)=>n+e.checkedIn,0) }]

  return <section className="admin-page page-width"><div className="page-heading"><div><span className="eyebrow">{t('AAGGA QABANQAABIYAHA','ORGANIZER WORKSPACE')}</span><h1>{t('Dulmar','Overview')}<span className="accent-dot">.</span></h1><p>{t('Dhacdo kasta, hal meel.','Every event, in one place.')}</p></div><div className="heading-actions"><button className="button secondary" onClick={() => { sessionStorage.removeItem('kaqaybgal-admin'); setToken(''); setAuthenticated(false) }}>{t('Ka bax','Sign out')}</button><button className="button primary" onClick={() => setShowCreate(true)}><Plus size={17} />{t('Dhacdo cusub','New event')}</button></div></div><div className="admin-stats">{stats.map(({ Icon, label, value })=><div className="admin-stat" key={label}><span><Icon size={19} /></span><p>{label}</p><strong>{value}</strong></div>)}</div>{error && <p className="notice error" role="alert"><CircleAlert size={17} />{error}</p>}<div className="admin-event-picker"><label>{t('Dooro dhacdo','Select an event')}<select value={selected} onChange={e => { setSelected(e.target.value); setCheckResult(null); setError('') }}>{events.map(event => <option key={event.id} value={event.id}>{title(event)}</option>)}</select></label><form onSubmit={changeCapacity}><label>{t('Kuraasta','Capacity')}<input type="number" min={1} max={10000} required value={capacity} onChange={e => setCapacity(e.target.value)} /></label><button className="button secondary" disabled={busy || !current}>{t('Kaydi','Save')}</button></form></div><div className="admin-workspace"><div className="attendee-panel"><div className="panel-heading"><div><h2>{t('Ka qaybgalayaasha','Attendees')}</h2><span>{attendees.length} {t('diiwaangelin','registrations')}</span></div><button className="button secondary small" onClick={exportCsv} disabled={!selected}><Download size={15} />CSV</button></div><div className="table-search"><Search size={17} /><input aria-label={t('Raadi ka qaybgale','Search attendees')} placeholder={t('Raadi magac ama iimayl…','Search name or email…')} value={query} onChange={e => setQuery(e.target.value)} /></div><div className="table-scroll"><table><thead><tr><th>{t('Magaca','Attendee')}</th><th>{t('Xaaladda','Status')}</th><th>{t('Gelitaanka','Check-in')}</th></tr></thead><tbody>{attendees.filter(a=>`${a.name} ${a.email}`.toLowerCase().includes(query.toLowerCase())).map(a=><tr key={a.id}><td><strong>{a.name}</strong><small>{a.email}</small></td><td><Status ticket={a} /></td><td>{a.checkedInAt ? <CheckCheck size={18} className="checked-icon" /> : a.status==='confirmed' ? <button className="table-check-in" disabled={busy} onClick={()=>void checkIn(a.token)}>{t('Geli','Check in')}</button> : '—'}</td></tr>)}</tbody></table>{!attendees.length && <p className="table-empty">{t('Weli cidina isma diiwaangelin.','No registrations yet.')}</p>}</div></div><aside className="checkin-panel"><span className="form-symbol"><QrCode size={25} /></span><h2>{t('Gelitaanka tigidhka','Ticket check-in')}</h2><p>{t('Baadh QR-ga ama geli koodhka tigidhka. Hubi inaad dooratay dhacdada saxda ah.','Scan a QR ticket or paste its code. Make sure the correct event is selected.')}</p><button className="button secondary full" onClick={()=>setShowScanner(true)}><QrCode size={18} />{t('Baadh QR','Scan QR code')}</button><div className="or-divider"><span>{t('ama','or')}</span></div><form onSubmit={e=>{e.preventDefault();void checkIn(checkCode)}}><label>{t('Koodhka ama linkiga tigidhka','Ticket code or link')}<input value={checkCode} onChange={e=>setCheckCode(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" required maxLength={2048} /></label><button className="button primary full" disabled={busy||!selected}>{busy ? <Spinner /> : <CheckCircle2 size={17} />}{t('Xaqiiji gelitaanka','Confirm check-in')}</button></form>{checkResult && <div className="checkin-success" role="status"><CheckCircle2 size={22} /><div><strong>{checkResult.name}</strong><span>{t('Si guul leh ayuu u soo galay.','Successfully checked in.')}</span></div></div>}<p className="field-note"><ShieldCheck size={14} />{t('Tigidh kasta hal mar ayaa la isticmaali karaa.','Each ticket can only be checked in once.')}</p></aside></div>{showCreate && <EventForm token={token} close={()=>setShowCreate(false)} done={()=>{setShowCreate(false);void refresh()}} />}{showScanner && <QrScanner close={()=>setShowScanner(false)} onCode={scanned} />}</section>

}

