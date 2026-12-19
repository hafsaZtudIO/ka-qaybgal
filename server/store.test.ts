import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventStore, AppError } from './store.js'
import { createApp } from './app.js'
import type { EventInput } from '../src/types.js'

const eventInput = (capacity = 2): EventInput => ({ title: 'Dhacdo tijaabo', category: 'technology', venue: 'Demo hall', startsAt: new Date(Date.now() + 86400000).toISOString(), capacity, duration: 90, organizer: 'Demo team', description: 'An example event for automated tests.' })
test('capacity is enforced and cancellation promotes the oldest waitlisted registration', () => {
  const store = new EventStore()
  try {
    const event = store.createEvent(eventInput(1))
    const first = store.register(event.id, { name: 'First', email: 'first@example.com' })
    const second = store.register(event.id, { name: 'Second', email: 'second@example.com' })
    const third = store.register(event.id, { name: 'Third', email: 'third@example.com' })
    assert.equal(first.status, 'confirmed'); assert.equal(second.position, 1); assert.equal(third.position, 2)
    assert.equal(store.cancel(first.token).promoted, 1)
    assert.equal(store.ticket(second.token).status, 'confirmed'); assert.equal(store.ticket(third.token).position, 1)
    assert.equal(store.event(event.id).confirmed, 1)
  } finally { store.close() }
})
test('email normalization rejects duplicate registrations; cancelled tokens cannot be reused', () => {
  const store = new EventStore()
  try {
    const event = store.createEvent(eventInput())
    const ticket = store.register(event.id, { name: 'Ayaan', email: ' AYAAN@example.com ' })
    assert.throws(() => store.register(event.id, { name: 'Ayaan', email: 'ayaan@example.com' }), (e: unknown) => e instanceof AppError && e.code === 'DUPLICATE')
    store.cancel(ticket.token)
    const renewed = store.register(event.id, { name: 'Ayaan', email: 'ayaan@example.com' })
    assert.notEqual(ticket.token, renewed.token)
    assert.throws(() => store.ticket(ticket.token), (e: unknown) => e instanceof AppError && e.status === 404)
  } finally { store.close() }
})
test('capacity updates cannot invalidate confirmed bookings and promote the queue when expanded', () => {
  const store = new EventStore()
  try {
    const event = store.createEvent(eventInput(1))
    store.register(event.id, { name: 'A', email: 'a@example.com' })
    const b = store.register(event.id, { name: 'B', email: 'b@example.com' })
    const c = store.register(event.id, { name: 'C', email: 'c@example.com' })
    assert.equal(store.updateCapacity(event.id, 2).confirmed, 2)
    assert.equal(store.ticket(b.token).status, 'confirmed'); assert.equal(store.ticket(c.token).status, 'waitlisted')
    assert.throws(() => store.updateCapacity(event.id, 1), (e: unknown) => e instanceof AppError && e.code === 'CAPACITY_BELOW_BOOKINGS')
    assert.equal(store.event(event.id).capacity, 2)
  } finally { store.close() }
})
test('waitlisted, cancelled, and already-used tickets cannot check in', () => {
  const store = new EventStore()
  try {
    const event = store.createEvent(eventInput(1))
    const a = store.register(event.id, { name: 'A', email: 'a@example.com' })
    const b = store.register(event.id, { name: 'B', email: 'b@example.com' })
    assert.throws(() => store.checkIn(b.token), (e: unknown) => e instanceof AppError && e.code === 'NOT_CONFIRMED')
    assert.ok(store.checkIn(a.token).checkedInAt)
    assert.throws(() => store.checkIn(a.token), (e: unknown) => e instanceof AppError && e.code === 'ALREADY_CHECKED_IN')
    assert.throws(() => store.cancel(a.token), (e: unknown) => e instanceof AppError && e.code === 'CHECKED_IN')
    store.cancel(b.token)
    assert.throws(() => store.checkIn(b.token), (e: unknown) => e instanceof AppError && e.code === 'NOT_CONFIRMED')
  } finally { store.close() }
})
test('validation protects dates, capacity, and demo-only email addresses', () => {
  const store = new EventStore()
  try {
    assert.throws(() => store.createEvent({ ...eventInput(), startsAt: 'invalid' }))
    assert.throws(() => store.createEvent({ ...eventInput(), capacity: 0 }))
    assert.throws(() => store.createEvent({ ...eventInput(), titleEn: 42 as unknown as string }), (e: unknown) => e instanceof AppError && e.status === 400)
    const event = store.createEvent(eventInput())
    assert.throws(() => store.register(event.id, { name: 'A', email: 'person@gmail.com' }, true), (e: unknown) => e instanceof AppError && e.code === 'DEMO_EMAIL')
    assert.throws(() => store.register(event.id, { name: '', email: 'bad' }))
  } finally { store.close() }
})
test('HTTP registration races respect capacity; organizer endpoints require authorization', async () => {
  const store = new EventStore(), event = store.createEvent(eventInput(2))
  const app = createApp(store, { adminToken: 'test-admin', demo: true, publicUrl: 'https://example.com', serveClient: false, rateLimits: false })
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const base = `http://127.0.0.1:${address.port}`
  try {
    const responses = await Promise.all(Array.from({ length: 8 }, (_, i) => fetch(`${base}/api/events/${event.id}/registrations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `Guest ${i}`, email: `guest${i}@example.com` }) })))
    assert.ok(responses.every(r => r.status === 201))
    const tickets = await Promise.all(responses.map(r => r.json()))
    assert.equal(tickets.filter(t => t.status === 'confirmed').length, 2)
    assert.equal(tickets.filter(t => t.status === 'waitlisted').length, 6)
    assert.equal((await fetch(`${base}/api/admin/events/${event.id}/attendees`)).status, 401)
    const authorized = await fetch(`${base}/api/admin/events/${event.id}/attendees`, { headers: { Authorization: 'Bearer test-admin' } })
    assert.equal(authorized.status, 200); assert.equal((await authorized.json()).length, 8)
    const publicTicket = await (await fetch(`${base}/api/tickets/${tickets[0].token}`)).json()
    assert.equal('email' in publicTicket, false)
    const qr = await fetch(`${base}/api/tickets/${tickets[0].token}/qr.svg`)
    assert.match(qr.headers.get('content-type') || '', /image\/svg\+xml/)
    assert.match(await qr.text(), /<svg/)
    const lookup = await fetch(`${base}/api/tickets/not-a-token`)
    assert.equal(lookup.status, 400)
    const wrongEvent = await fetch(`${base}/api/admin/check-in`, { method: 'POST', headers: { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: tickets[0].token, eventId: 'another-event' }) })
    assert.equal(wrongEvent.status, 409)
    assert.equal((await wrongEvent.json()).code, 'WRONG_EVENT')
    const emptyCapacity = await fetch(`${base}/api/admin/events/${event.id}/capacity`, { method: 'PATCH', headers: { Authorization: 'Bearer test-admin' } })
    assert.equal(emptyCapacity.status, 400)
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); store.close() }
})
