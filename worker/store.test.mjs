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
  const db=new Database(),env={DB:db,OWNER_EMAIL:'owner@host.test',PUBLIC_URL:'https://example.com'}
  const call=(path,method='GET',data,auth=false)=>worker.fetch(new Request('https://example.com'+path,{method,headers:{...(auth?{'oai-authenticated-user-id':'trusted-site-user','oai-authenticated-user-email':'owner@host.test'}:{}),'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),env)
  try{
    assert.equal((await call('/')).status,200)
    const config=await (await call('/api/config')).json();assert.equal(config.demo,false);assert.equal(config.authMode,'chatgpt')
    assert.equal((await call('/api/admin/session')).status,401)
    assert.equal((await call('/api/admin/session','GET',null,true)).status,200)
    const crossSite=await worker.fetch(new Request('https://example.com/api/admin/events',{method:'POST',headers:{Origin:'https://untrusted.test','oai-authenticated-user-id':'trusted-site-user','oai-authenticated-user-email':'owner@host.test','Content-Type':'application/json'},body:JSON.stringify(input())}),env)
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
test('One-time cleanup removes only known sample events and preserves genuine events',async()=>{
  const db=new Database(),store=new D1Store(db),env={DB:db,MAINTENANCE_TOKEN:'temporary-maintenance-test-only'}
  try{
    const ids=JSON.parse(readFileSync('worker/sample-event-ids.json','utf8'))
    const sample=await store.createEvent(input()),real=await store.createEvent(input())
    await db.prepare('UPDATE events SET id=? WHERE id=?').bind(ids[0],sample.id).run()
    await store.register(ids[0],{name:'Sample',email:'sample@example.com'})
    const realTicket=await store.register(real.id,{name:'Real attendee',email:'real@company.test'},false)
    const call=token=>worker.fetch(new Request('https://example.com/api/internal/remove-samples',{method:'POST',headers:{Authorization:'Bearer '+token}}),env)
    assert.equal((await call('wrong-token')).status,401)
    const removed=await (await call(env.MAINTENANCE_TOKEN)).json()
    assert.equal(removed.removedEvents,1);assert.equal(removed.removedRegistrations,1)
    assert.equal((await store.ticket(realTicket.token)).status,'confirmed')
    assert.equal((await store.listEvents()).length,1)
    delete env.MAINTENANCE_TOKEN
    assert.equal((await call('temporary-maintenance-test-only')).status,404)
  }finally{db.close()}
})
