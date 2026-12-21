import { createDemoData } from './demoData.js'
import type { CampusEvent, EventInput, RegistrationStatus, Ticket } from './types.js'

type StoredEvent = Omit<CampusEvent, 'confirmed' | 'waitlisted' | 'checkedIn' | 'remaining' | 'registrationOpen'>
type Registration = { id: number; token: string; eventId: string; name: string; email: string; status: RegistrationStatus; checkedInAt: string | null; createdAt: string }
type State = { events: StoredEvent[]; registrations: Registration[]; nextId: number }
type Options = { method?: string; body?: unknown; token?: string }
export class DemoError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}
const fail = (code: string, message = 'Please check the supplied details.'): never => { throw new DemoError(code, message) }
const text = (value: unknown, max = 120) => typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : fail('VALIDATION')
const storageKey = 'kaqaybgal-browser-demo-v1'

/** An isolated, fictional single-browser demo. The Node and D1 APIs remain
 * separate implementations for shared-server deployments. */
export class BrowserDemo {
  private storage: Pick<Storage, 'getItem' | 'setItem'>
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage }
  private read(): State {
    const saved = this.storage.getItem(storageKey)
    if (saved) {
      try { const state = JSON.parse(saved) as State; if (Array.isArray(state.events) && Array.isArray(state.registrations) && Number.isInteger(state.nextId)) return state } catch { /* Initialize a fresh fictional dataset. */ }
    }
    const data = createDemoData()
    const state: State = {
      events: data.events.map(e => ({ id:e.id,title:e.title,titleEn:e.title_en,description:e.description,descriptionEn:e.description_en,category:e.category,venue:e.venue,startsAt:e.starts_at,duration:e.duration,capacity:e.capacity,organizer:e.organizer,theme:e.theme })),
      registrations: data.registrations.map((r,i) => ({ id:i+1,token:r.token,eventId:r.event_id,name:r.name,email:r.email,status:'confirmed',checkedInAt:null,createdAt:r.created_at })),
      nextId: data.registrations.length + 1
    }
    this.save(state)
    return state
  }
  private save(state: State) { this.storage.setItem(storageKey, JSON.stringify(state)) }
  private event(state: State, id: string): CampusEvent {
    const event = state.events.find(e => e.id === id) || fail('NOT_FOUND')
    const registrations = state.registrations.filter(r => r.eventId === id)
    const confirmed = registrations.filter(r => r.status === 'confirmed').length
    return { ...event,confirmed,waitlisted:registrations.filter(r=>r.status==='waitlisted').length,checkedIn:registrations.filter(r=>r.status==='confirmed'&&r.checkedInAt).length,remaining:Math.max(0,event.capacity-confirmed),registrationOpen:Date.parse(event.startsAt)>Date.now() }
  }
  private ticket(state: State, token: string): Ticket {
    const r = state.registrations.find(r => r.token === token) || fail('TICKET_NOT_FOUND')
    return { token:r.token,name:r.name,status:r.status,checkedInAt:r.checkedInAt,createdAt:r.createdAt,event:this.event(state,r.eventId),position:r.status==='waitlisted'?state.registrations.filter(x=>x.eventId===r.eventId&&x.status==='waitlisted'&&x.id<=r.id).length:null }
  }
  private promote(state: State, eventId: string) {
    const remaining = this.event(state,eventId).remaining
    const waiting = state.registrations.filter(r=>r.eventId===eventId&&r.status==='waitlisted').sort((a,b)=>a.id-b.id).slice(0,remaining)
    waiting.forEach(r => { r.status = 'confirmed' })
    return waiting.length
  }
  async request<T>(path: string, options: Options = {}): Promise<T> {
    // Each operation reads, changes, and writes synchronously before yielding.
    const state=this.read(),method=options.method||'GET'
    const body=(options.body||{}) as Record<string, unknown>
    if(path.startsWith('/admin/') && options.token!=='kaqaybgal-demo') fail('UNAUTHORIZED')
    let result: unknown,match: RegExpMatchArray|null
    if(path==='/config') result={demo:true,adminConfigured:true,authMode:'code',storage:'browser'}
    else if(path==='/admin/session') result={authenticated:true,demo:true}
    else if(path==='/events' && method==='GET') result=state.events.map(e=>this.event(state,e.id)).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))
    else if(method==='GET' && (match=path.match(/^\/events\/([^/]+)$/))) result=this.event(state,match[1])
    else if(method==='POST' && (match=path.match(/^\/events\/([^/]+)\/registrations$/))) {
      const event=this.event(state,match[1]),name=text(body.name,100),email=text(body.email,254).toLowerCase()
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('EMAIL')
      if(!email.endsWith('@example.com')) fail('DEMO_EMAIL')
      if(!event.registrationOpen) fail('CLOSED')
      const existing=state.registrations.find(r=>r.eventId===event.id&&r.email===email)
      if(existing && existing.status!=='cancelled') fail('DUPLICATE')
      if(existing) state.registrations=state.registrations.filter(r=>r!==existing)
      const registration: Registration={id:state.nextId++,token:crypto.randomUUID(),eventId:event.id,name,email,status:event.remaining?'confirmed':'waitlisted',checkedInAt:null,createdAt:new Date().toISOString()}
      state.registrations.push(registration);result=this.ticket(state,registration.token)
    }
    else if(method==='GET' && (match=path.match(/^\/tickets\/([^/]+)$/))) result=this.ticket(state,match[1])
    else if(method==='POST' && (match=path.match(/^\/tickets\/([^/]+)\/cancel$/))) {
      const ticket=this.ticket(state,match[1]),r=state.registrations.find(r=>r.token===ticket.token)!
      if(r.status==='cancelled') result={ticket,promoted:0}
      else {
        if(r.checkedInAt) fail('CHECKED_IN')
        if(!ticket.event.registrationOpen) fail('CLOSED')
        r.status='cancelled';const promoted=this.promote(state,r.eventId);result={ticket:this.ticket(state,r.token),promoted}
      }
    }
    else if(method==='GET' && (match=path.match(/^\/admin\/events\/([^/]+)\/attendees$/))) {
      this.event(state,match[1]);result=state.registrations.filter(r=>r.eventId===match![1]).sort((a,b)=>b.id-a.id).map(r=>({...r}))
    }
    else if(method==='GET' && (match=path.match(/^\/admin\/events\/([^/]+)\/export.csv$/))) {
      this.event(state,match[1])
      const safe=(value:string)=>'"'+(/^[=+\-@\t\r]/.test(value)?"'":'')+value.replaceAll('"','""')+'"'
      result='\uFEFF'+['Name,Email,Status,Checked in at',...state.registrations.filter(r=>r.eventId===match![1]).map(r=>[r.name,r.email,r.status,r.checkedInAt||''].map(safe).join(','))].join('\r\n')
    }
    else if(method==='PATCH' && (match=path.match(/^\/admin\/events\/([^/]+)\/capacity$/))) {
      const event=this.event(state,match[1]),capacity=Number(body.capacity)
      if(!Number.isInteger(capacity)||capacity<1||capacity>10000) fail('CAPACITY')
      if(!event.registrationOpen) fail('CLOSED')
      if(capacity<event.confirmed) fail('CAPACITY_BELOW_BOOKINGS')
      state.events.find(e=>e.id===event.id)!.capacity=capacity;this.promote(state,event.id);result=this.event(state,event.id)
    }
    else if(method==='POST' && path==='/admin/check-in') {
      let code=text(body.code,2048)
      if(/^https?:\/\//.test(code)) {try{code=new URL(code).searchParams.get('ticket')||''}catch{fail('TICKET_CODE')}}
      const ticket=this.ticket(state,code)
      if(body.eventId && ticket.event.id!==body.eventId) fail('WRONG_EVENT')
      if(ticket.status!=='confirmed') fail('NOT_CONFIRMED')
      if(ticket.checkedInAt) fail('ALREADY_CHECKED_IN')
      state.registrations.find(r=>r.token===code)!.checkedInAt=new Date().toISOString();result=this.ticket(state,code)
    }
    else if(method==='POST' && path==='/admin/events') {
      const input=body as unknown as EventInput,category=input.category
      if(!['technology','career','creative','community'].includes(category)) fail('VALIDATION')
      if(!Number.isInteger(input.capacity)||input.capacity<1||input.capacity>10000) fail('CAPACITY')
      if(!Number.isInteger(input.duration)||input.duration<15||input.duration>1440) fail('VALIDATION')
      const date=new Date(input.startsAt)
      if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now()) fail('DATE')
      const optional=(value:unknown,max:number)=>value===undefined||value===''?'':text(value,max)
      const event: StoredEvent={id:crypto.randomUUID(),title:text(input.title),titleEn:optional(input.titleEn,120),description:text(input.description,2000),descriptionEn:optional(input.descriptionEn,2000),category,theme:category,venue:text(input.venue,160),organizer:text(input.organizer),capacity:input.capacity,duration:input.duration,startsAt:date.toISOString()}
      state.events.push(event);result=this.event(state,event.id)
    }
    else fail('NOT_FOUND')
    this.save(state)
    return structuredClone(result) as T
  }
}

let browserDemo: BrowserDemo|undefined
export function demoRequest<T>(path: string, options: Options = {}) {
  browserDemo ||= new BrowserDemo(localStorage)
  return browserDemo.request<T>(path,options)
}
