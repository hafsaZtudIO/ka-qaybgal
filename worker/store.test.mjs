import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {D1Store} from './store.mjs'
import worker from '../dist/server/index.js'

// Exercise the same SQL against real SQLite, with D1's asynchronous interface
// and atomic batch semantics. Hosted smoke tests additionally cover real D1.
class Database {
  constructor() {this.db=new DatabaseSync(':memory:');this.db.exec('PRAGMA foreign_keys=ON');for(const file of readdirSync('drizzle').sort()) this.db.exec(readFileSync('drizzle/'+file,'utf8'))}
  prepare(sql) {
    const stmt=this.db.prepare(sql)
    const build=(args=[])=>({
      bind:(...values)=>build(values),
      first:async()=>stmt.get(...args)||null,
      all:async()=>({results:stmt.all(...args)}),
      run:async()=>{const result=stmt.run(...args);return {results:[],meta:{changes:Number(result.changes)}}},
      execute:()=>{
        if(/\bRETURNING\b/i.test(sql)) {const results=stmt.all(...args);return {results,meta:{changes:results.length}}}
        const result=stmt.run(...args);return {results:[],meta:{changes:Number(result.changes)}}
      }
    });return build()
  }
  async batch(statements) {this.db.exec('BEGIN IMMEDIATE');try{const results=statements.map(s=>s.execute());this.db.exec('COMMIT');return results}catch(e){this.db.exec('ROLLBACK');throw e}}
  close(){this.db.close()}
}
const input=(capacity=2)=>({title:'Kulan',titleEn:'Meetup',description:'Dhacdo tijaabo ah.',descriptionEn:'A fictional event.',category:'technology',venue:'Demo hall',startsAt:new Date(Date.now()+86400000).toISOString(),duration:90,capacity,organizer:'Demo team'})
test('D1 SQL preserves capacity under parallel registration and promotes FIFO after cancellation',async()=>{
  const db=new Database(),store=new D1Store(db)
  try {
    const event=await store.createEvent(input())
    const tickets=await Promise.all(Array.from({length:8},(_,i)=>store.register(event.id,{name:'Guest '+i,email:`guest${i}@example.com`})))
    assert.equal(tickets.filter(t=>t.status==='confirmed').length,2)
    assert.equal(tickets.filter(t=>t.status==='waitlisted').length,6)
    const waiting=tickets.filter(t=>t.status==='waitlisted')
    assert.equal((await store.ticket(waiting[0].token)).position,1)
    await store.cancel(tickets.find(t=>t.status==='confirmed').token)
    assert.equal((await store.ticket(waiting[0].token)).status,'confirmed')
    assert.equal((await store.ticket(waiting[1].token)).position,1)
    await assert.rejects(()=>store.updateCapacity(event.id,1),{code:'CAPACITY_BELOW_BOOKINGS'})
    await store.updateCapacity(event.id,3)
    assert.equal((await store.ticket(waiting[1].token)).status,'confirmed')
    assert.equal((await store.event(event.id)).confirmed,3)
  }finally{db.close()}
})
test('D1 rejects duplicates, renews cancelled tokens, and prevents repeated or wrong-event check-in',async()=>{
  const db=new Database(),store=new D1Store(db)
  try{
    const event=await store.createEvent(input(1))
    const a=await store.register(event.id,{name:'Ayaan',email:' AYAAN@example.com '})
    await assert.rejects(()=>store.register(event.id,{name:'Ayaan',email:'ayaan@example.com'}),{code:'DUPLICATE'})
    const b=await store.register(event.id,{name:'B',email:'b@example.com'})
    await assert.rejects(()=>store.checkIn(b.token,event.id),{code:'NOT_CONFIRMED'})
    await assert.rejects(()=>store.checkIn(a.token,'wrong-event'),{code:'WRONG_EVENT'})
    assert.equal((await store.ticket(a.token)).checkedInAt,null)
    await store.checkIn(a.token,event.id)
    await assert.rejects(()=>store.checkIn(a.token,event.id),{code:'ALREADY_CHECKED_IN'})
    await assert.rejects(()=>store.cancel(a.token),{code:'CHECKED_IN'})
    await store.cancel(b.token)
    const renewed=await store.register(event.id,{name:'B',email:'b@example.com'})
    assert.notEqual(b.token,renewed.token)
    await assert.rejects(()=>store.ticket(b.token),{code:'TICKET_NOT_FOUND'})
    await assert.rejects(()=>store.register(event.id,{name:'Real',email:'real@gmail.com'}),{code:'DEMO_EMAIL'})
  }finally{db.close()}
})
test('Live Worker protects organizer access, accepts real addresses, and issues QR tickets',async()=>{
  const db=new Database(),env={DB:db,DEMO_MODE:'false',ADMIN_TOKEN:'private-test-organizer-code-with-at-least-32-characters',PUBLIC_URL:'https://example.com',ASSETS:{fetch:async()=>new Response('Ka Qaybgal')}}
  const call=(path,method='GET',data,auth=false)=>worker.fetch(new Request('https://example.com'+path,{method,headers:{...(auth?{Authorization:'Bearer '+env.ADMIN_TOKEN}:{}),'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),env)
  try{
    assert.equal((await call('/')).status,200)
    const config=await (await call('/api/config')).json();assert.equal(config.demo,false);assert.equal(config.authMode,'code')
    assert.equal((await call('/api/admin/session')).status,401)
    assert.equal((await call('/api/admin/session','GET',null,true)).status,200)
    const crossSite=await worker.fetch(new Request('https://example.com/api/admin/events',{method:'POST',headers:{Origin:'https://untrusted.test',Authorization:'Bearer '+env.ADMIN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(input())}),env)
    assert.equal(crossSite.status,403)
    assert.equal((await call('/api/admin/seed','POST',{},true)).status,404)
    const created=await call('/api/admin/events','POST',input(),true);assert.equal(created.status,201)
    const event=await created.json()
    const response=await call(`/api/events/${event.id}/registrations`,'POST',{name:'Attendee',email:'person@company.test'})
    assert.equal(response.status,201)
    const ticket=await response.json();assert.equal(ticket.status,'confirmed');assert.equal('email' in ticket,false)
    const qr=await call(`/api/tickets/${ticket.token}/qr.svg`);assert.equal(qr.status,200);assert.match(await qr.text(),/<svg/)
    assert.equal((await call('/api/admin/check-in','POST',{code:ticket.token,eventId:event.id},true)).status,200)
    assert.equal((await call('/api/admin/check-in','POST',{code:ticket.token,eventId:event.id},true)).status,409)
    const csv=await call(`/api/admin/events/${event.id}/export.csv`,'GET',null,true);assert.equal(csv.status,200);assert.match(await csv.text(),/person@company.test/)
  }finally{db.close()}
})
test('Retired sample seeding and maintenance endpoints remain unavailable',async()=>{
 const db=new Database(),env={DB:db,OWNER_EMAIL:'owner@host.test',MAINTENANCE_TOKEN:'retired-token'}
 try {
  const request=new Request('https://example.com/api/internal/remove-samples',{method:'POST',headers:{Authorization:'Bearer retired-token'}})
  assert.equal((await worker.fetch(request,env)).status,404)
 } finally {db.close()}
})

test('Demo initializes sample data once, restricts real addresses, and supports organizer and waitlist flows',async()=>{
 const db=new Database(),env={DB:db,DEMO_MODE:'true'}
 const call=(path,method='GET',data,admin=false)=>worker.fetch(new Request('https://example.com'+path,{method,headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer kaqaybgal-demo'}:{})},...(data?{body:JSON.stringify(data)}:{})}),env)
 try {
  const initial=await Promise.all([call('/api/events'),call('/api/events')])
  assert.ok(initial.every(r=>r.status===200))
  const events=await (await call('/api/events')).json()
  assert.equal(events.length,6)
  assert.equal(events.reduce((n,e)=>n+e.confirmed,0),130)
  assert.ok(events.every(e=>e.registrationOpen))
  assert.equal((await (await call('/api/config')).json()).demo,true)
  assert.equal((await call('/api/admin/session','GET',null,true)).status,200)
  assert.equal((await call('/api/admin/session')).status,401)
  const available=events.find(e=>e.remaining>0),full=events.find(e=>e.remaining===0)
  const rejected=await call(`/api/events/${available.id}/registrations`,'POST',{name:'Guest',email:'guest@company.test'})
  assert.equal(rejected.status,400);assert.equal((await rejected.json()).code,'DEMO_EMAIL')
  const registered=await call(`/api/events/${available.id}/registrations`,'POST',{name:'Demo guest',email:'guest@example.com'})
  assert.equal(registered.status,201)
  const ticket=await registered.json();assert.equal(ticket.status,'confirmed')
  assert.equal((await call(`/api/tickets/${ticket.token}/qr.svg`)).status,200)
  const waiting=await (await call(`/api/events/${full.id}/registrations`,'POST',{name:'Waiting guest',email:'waiting@example.com'})).json()
  assert.equal(waiting.status,'waitlisted');assert.equal(waiting.position,1)
  assert.equal((await call(`/api/admin/events/${full.id}/capacity`,'PATCH',{capacity:full.capacity+1},true)).status,200)
  assert.equal((await (await call(`/api/tickets/${waiting.token}`)).json()).status,'confirmed')
 } finally {db.close()}
})
