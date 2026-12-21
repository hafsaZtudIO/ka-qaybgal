import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BrowserDemo } from '../src/browserDemo.js'
import type { CampusEvent, Ticket } from '../src/types.js'

function memory() { const data=new Map<string,string>();return {getItem:(key:string)=>data.get(key)||null,setItem:(key:string,value:string)=>{data.set(key,value)}} }
const organizer = {token:'kaqaybgal-demo'}
test('browser demo persists fictional data locally and isolates different visitors',async()=>{
 const storage=memory(),demo=new BrowserDemo(storage),other=new BrowserDemo(memory())
 const events=await demo.request<CampusEvent[]>('/events')
 assert.equal(events.length,6);assert.equal(events.reduce((n,e)=>n+e.confirmed,0),130)
 const event=events.find(e=>e.remaining>0)!
 const ticket=await demo.request<Ticket>(`/events/${event.id}/registrations`,{method:'POST',body:{name:'Demo guest',email:'guest@example.com'}})
 assert.equal(ticket.status,'confirmed')
 assert.equal((await new BrowserDemo(storage).request<Ticket>(`/tickets/${ticket.token}`)).name,'Demo guest')
 await assert.rejects(()=>other.request(`/tickets/${ticket.token}`),{code:'TICKET_NOT_FOUND'})
 await assert.rejects(()=>demo.request(`/events/${event.id}/registrations`,{method:'POST',body:{name:'Guest',email:'guest@company.test'}}),{code:'DEMO_EMAIL'})
 await assert.rejects(()=>demo.request(`/events/${event.id}/registrations`,{method:'POST',body:{name:'Guest',email:'GUEST@example.com'}}),{code:'DUPLICATE'})
})
test('browser demo supports waitlist promotion, code/URL check-in, CSV export, and duplicate rejection',async()=>{
 const demo=new BrowserDemo(memory()),events=await demo.request<CampusEvent[]>('/events'),event=events.find(e=>!e.remaining)!
 await assert.rejects(()=>demo.request('/admin/session'),{code:'UNAUTHORIZED'})
 const register=(email:string)=>demo.request<Ticket>(`/events/${event.id}/registrations`,{method:'POST',body:{name:'Waiting guest',email}})
 const first=await register('first@example.com'),second=await register('second@example.com')
 assert.equal(first.position,1);assert.equal(second.position,2)
 await demo.request(`/admin/events/${event.id}/capacity`,{...organizer,method:'PATCH',body:{capacity:event.capacity+1}})
 assert.equal((await demo.request<Ticket>(`/tickets/${first.token}`)).status,'confirmed')
 await demo.request(`/tickets/${first.token}/cancel`,{method:'POST'})
 assert.equal((await demo.request<Ticket>(`/tickets/${second.token}`)).status,'confirmed')
 await assert.rejects(()=>demo.request('/admin/check-in',{...organizer,method:'POST',body:{code:second.token,eventId:'wrong-event'}}),{code:'WRONG_EVENT'})
 await demo.request('/admin/check-in',{...organizer,method:'POST',body:{code:`https://example.com/ka-qaybgal/?ticket=${second.token}#tickets`,eventId:event.id}})
 await assert.rejects(()=>demo.request('/admin/check-in',{...organizer,method:'POST',body:{code:second.token,eventId:event.id}}),{code:'ALREADY_CHECKED_IN'})
 const csv=await demo.request<string>(`/admin/events/${event.id}/export.csv`,organizer);assert.match(csv,/second@example.com/)
})
