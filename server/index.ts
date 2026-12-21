import { createDemoData } from '../src/demoData.js'
import 'dotenv/config'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createApp } from './app.js'
import { EventStore } from './store.js'

const demo = process.env.DEMO_MODE !== 'false'
const adminToken = demo ? 'kaqaybgal-demo' : process.env.ADMIN_TOKEN || ''
if (!demo && adminToken.length < 32) throw new Error('Set a unique ADMIN_TOKEN of at least 32 characters before disabling DEMO_MODE.')
const port = Number(process.env.PORT || 3002)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port.')
const publicUrl = process.env.PUBLIC_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:5174')
if (!publicUrl || !/^https?:\/\//.test(publicUrl)) throw new Error('Set PUBLIC_URL to the deployed site URL.')
const databasePath = resolve(process.env.DATABASE_PATH || (demo ? 'data/ka-qaybgal-demo.sqlite' : 'data/ka-qaybgal.sqlite'))
mkdirSync(dirname(databasePath), { recursive: true })
const store = new EventStore(databasePath)
if (demo && !store.listEvents().length) {
  const data = createDemoData()
  store.transaction(() => {
    for (const e of data.events) store.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(e.id,e.title,e.title_en,e.description,e.description_en,e.category,e.venue,e.starts_at,e.duration,e.capacity,e.organizer,e.theme)
    for (const r of data.registrations) store.db.prepare('INSERT INTO registrations(token,event_id,name,email,status,created_at) VALUES(?,?,?,?,?,?)').run(r.token,r.event_id,r.name,r.email,r.status,r.created_at)
  })
}
const app = createApp(store, { adminToken, demo, publicUrl })
const server = app.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`Ka Qaybgal API: http://127.0.0.1:${port}`)
  console.log(demo ? 'Fictional demo data enabled. Organizer demo code: kaqaybgal-demo' : 'Live mode. Organizer credentials come from ADMIN_TOKEN.')
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => { store.close(); process.exit(0) }))
