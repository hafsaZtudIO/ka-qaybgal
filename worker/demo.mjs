import { createDemoData } from '../src/demoData.ts'

export async function seedDemo(db) {
  const { events, registrations } = createDemoData()
  const statements = events.map(e => db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(
    e.id,e.title,e.title_en,e.description,e.description_en,e.category,e.venue,e.starts_at,e.duration,e.capacity,e.organizer,e.theme
  ))
  // Deterministic event IDs and unique event/email pairs make simultaneous first
  // visits safe. The complete seed is one atomic D1 batch.
  for (let i = 0; i < registrations.length; i += 10) {
    const chunk = registrations.slice(i, i + 10)
    statements.push(db.prepare('INSERT OR IGNORE INTO registrations(token,event_id,name,email,status,created_at) VALUES ' + chunk.map(() => '(?,?,?,?,?,?)').join(','))
      .bind(...chunk.flatMap(r => [r.token,r.event_id,r.name,r.email,r.status,r.created_at])))
  }
  await db.batch(statements)
}
