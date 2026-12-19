import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { CampusEvent, Ticket, Attendee, EventInput, Category } from '../src/types.js'

export class AppError extends Error {
  status: number; code: string
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code }
}
type EventRow = { id: string; title: string; title_en: string; description: string; description_en: string; category: Category; venue: string; starts_at: string; duration: number; capacity: number; organizer: string; theme: string }
type RegistrationRow = { id: number; token: string; event_id: string; name: string; email: string; status: 'confirmed' | 'waitlisted' | 'cancelled'; checked_in_at: string | null; created_at: string }
export function text(value: unknown, label: string, max = 120): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new AppError(400, 'VALIDATION', `${label}: geli xog sax ah (ugu badnaan ${max} xaraf).`)
  return value.trim()
}
export class EventStore {
  db: DatabaseSync
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path)
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, title_en TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL, description_en TEXT NOT NULL DEFAULT '', category TEXT NOT NULL,
        venue TEXT NOT NULL, starts_at TEXT NOT NULL, duration INTEGER NOT NULL CHECK(duration BETWEEN 15 AND 1440),
        capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 10000), organizer TEXT NOT NULL, theme TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS registrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE,
        event_id TEXT NOT NULL REFERENCES events(id), name TEXT NOT NULL, email TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('confirmed','waitlisted','cancelled')),
        checked_in_at TEXT, created_at TEXT NOT NULL, UNIQUE(event_id,email)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS registrations_event_status ON registrations(event_id,status,id);
    `)
  }
  close() { this.db.close() }
  transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try { const result = operation(); this.db.exec('COMMIT'); return result }
    catch (error) { this.db.exec('ROLLBACK'); throw error }
  }
  listEvents() { return (this.db.prepare('SELECT * FROM events ORDER BY starts_at').all() as unknown as EventRow[]).map(row => this.serializeEvent(row)) }
  event(id: string): CampusEvent {
    const row = this.db.prepare('SELECT * FROM events WHERE id=?').get(id) as EventRow | undefined
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Dhacdadan lama helin.')
    return this.serializeEvent(row)
  }
  private serializeEvent(row: EventRow): CampusEvent {
    const counts = this.db.prepare(`SELECT SUM(status='confirmed') AS confirmed,SUM(status='waitlisted') AS waitlisted,SUM(checked_in_at IS NOT NULL AND status='confirmed') AS checkedIn FROM registrations WHERE event_id=?`).get(row.id) as { confirmed: number | null; waitlisted: number | null; checkedIn: number | null }
    const confirmed = Number(counts.confirmed || 0)
    return { id: row.id, title: row.title, titleEn: row.title_en, description: row.description, descriptionEn: row.description_en, category: row.category, venue: row.venue, startsAt: row.starts_at, duration: row.duration, capacity: row.capacity, organizer: row.organizer, theme: row.theme, confirmed, waitlisted: Number(counts.waitlisted || 0), checkedIn: Number(counts.checkedIn || 0), remaining: Math.max(0, row.capacity - confirmed), registrationOpen: new Date(row.starts_at).getTime() > Date.now() }
  }
  validateEvent(input: EventInput) {
    if (!input || typeof input !== 'object') throw new AppError(400, 'VALIDATION', 'Geli xogta dhacdada.')
    const categories: Category[] = ['technology', 'career', 'creative', 'community']
    if (!categories.includes(input.category)) throw new AppError(400, 'VALIDATION', 'Dooro qayb sax ah.')
    if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 10000) throw new AppError(400, 'CAPACITY', 'Tirada kuraastu waa inay u dhexeysaa 1 iyo 10,000.')
    if (!Number.isInteger(input.duration) || input.duration < 15 || input.duration > 1440) throw new AppError(400, 'VALIDATION', 'Muddadu waa inay u dhexeysaa 15 iyo 1440 daqiiqo.')
    const date = new Date(input.startsAt)
    for (const [key, max] of [['titleEn', 120], ['descriptionEn', 2000]] as const) {
      const value = input[key]
      if (value !== undefined && (typeof value !== 'string' || value.length > max)) throw new AppError(400, 'VALIDATION', 'Geli qoraal sax ah.')
    }
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) throw new AppError(400, 'DATE', 'Dooro taariikh mustaqbalka ah.')
    return { ...input, title: text(input.title, 'Magaca'), titleEn: input.titleEn?.trim().slice(0, 120) || '', description: text(input.description, 'Faahfaahin', 2000), descriptionEn: input.descriptionEn?.trim().slice(0, 2000) || '', venue: text(input.venue, 'Goobta', 160), organizer: text(input.organizer, 'Qabanqaabiye'), startsAt: date.toISOString() }
  }
  createEvent(input: EventInput): CampusEvent {
    const v = this.validateEvent(input), id = randomUUID()
    this.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, v.title, v.titleEn, v.description, v.descriptionEn, v.category, v.venue, v.startsAt, v.duration, v.capacity, v.organizer, v.category)
    return this.event(id)
  }
  updateCapacity(id: string, capacity: number) {
    return this.transaction(() => {
      const event = this.event(id)
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000) throw new AppError(400, 'CAPACITY', 'Geli tiro u dhexeysa 1 iyo 10,000.')
      if (capacity < event.confirmed) throw new AppError(409, 'CAPACITY_BELOW_BOOKINGS', 'Kuraasta lagama dhigi karo wax ka yar tirada diiwaangashan.')
      if (!event.registrationOpen) throw new AppError(409, 'CLOSED', 'Diiwaangelinta dhacdadan way xidhantay.')
      this.db.prepare('UPDATE events SET capacity=? WHERE id=?').run(capacity, id)
      this.promote(id)
      return this.event(id)
    })
  }
  register(id: string, input: { name: unknown; email: unknown }, demo = false): Ticket {
    const name = text(input.name, 'Magaca', 100), email = text(input.email, 'Iimayl', 254).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, 'EMAIL', 'Geli iimayl sax ah.')
    if (demo && !email.endsWith('@example.com')) throw new AppError(400, 'DEMO_EMAIL', 'Tijaabadan ku isticmaal iimayl ku dhammaada @example.com.')
    return this.transaction(() => {
      const event = this.event(id)
      if (!event.registrationOpen) throw new AppError(409, 'CLOSED', 'Diiwaangelinta dhacdadan way xidhantay.')
      const existing = this.db.prepare('SELECT * FROM registrations WHERE event_id=? AND email=?').get(id, email) as RegistrationRow | undefined
      if (existing && existing.status !== 'cancelled') throw new AppError(409, 'DUPLICATE', 'Iimaylkan hore ayaa loogu diiwaangeliyey dhacdadan.')
      const status = event.remaining > 0 ? 'confirmed' : 'waitlisted', token = randomUUID(), now = new Date().toISOString()
      // A renewed registration receives a new place in the waitlist and a new bearer token.
      if (existing) this.db.prepare('DELETE FROM registrations WHERE id=?').run(existing.id)
      this.db.prepare('INSERT INTO registrations(token,event_id,name,email,status,created_at) VALUES(?,?,?,?,?,?)').run(token, id, name, email, status, now)
      return this.ticket(token)
    })
  }
  ticket(token: string): Ticket {
    const r = this.db.prepare('SELECT * FROM registrations WHERE token=?').get(token) as RegistrationRow | undefined
    if (!r) throw new AppError(404, 'TICKET_NOT_FOUND', 'Tigidhkan lama helin.')
    const count = this.db.prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND status='waitlisted' AND id<=?").get(r.event_id, r.id) as { n: number }
    return { token: r.token, name: r.name, status: r.status, checkedInAt: r.checked_in_at, createdAt: r.created_at, position: r.status === 'waitlisted' ? Number(count.n) : null, event: this.event(r.event_id) }
  }
  private promote(id: string) {
    const event = this.event(id)
    const rows = this.db.prepare("SELECT id FROM registrations WHERE event_id=? AND status='waitlisted' ORDER BY id LIMIT ?").all(id, event.remaining) as { id: number }[]
    for (const row of rows) this.db.prepare("UPDATE registrations SET status='confirmed' WHERE id=?").run(row.id)
    return rows.length
  }
  cancel(token: string) {
    return this.transaction(() => {
      const ticket = this.ticket(token)
      if (ticket.status === 'cancelled') return { ticket, promoted: 0 }
      if (ticket.checkedInAt) throw new AppError(409, 'CHECKED_IN', 'Tigidh la isticmaalay lama joojin karo.')
      if (!ticket.event.registrationOpen) throw new AppError(409, 'CLOSED', 'Dhacdadu way bilaabantay; tigidhka hadda lama joojin karo.')
      this.db.prepare("UPDATE registrations SET status='cancelled' WHERE token=?").run(token)
      const promoted = this.promote(ticket.event.id)
      return { ticket: this.ticket(token), promoted }
    })
  }
  checkIn(token: string) {
    return this.transaction(() => {
      const ticket = this.ticket(token)
      if (ticket.status !== 'confirmed') throw new AppError(409, 'NOT_CONFIRMED', 'Kaliya tigidh la xaqiijiyey ayaa lagu geli karaa.')
      if (ticket.checkedInAt) throw new AppError(409, 'ALREADY_CHECKED_IN', 'Tigidhkan hore ayaa loo isticmaalay.')
      this.db.prepare('UPDATE registrations SET checked_in_at=? WHERE token=?').run(new Date().toISOString(), token)
      return this.ticket(token)
    })
  }
  attendees(id: string): Attendee[] {
    this.event(id)
    return (this.db.prepare('SELECT * FROM registrations WHERE event_id=? ORDER BY id DESC').all(id) as unknown as RegistrationRow[]).map(r => ({ id: r.id, token: r.token, name: r.name, email: r.email, status: r.status, checkedInAt: r.checked_in_at, createdAt: r.created_at }))
  }
  seed() {
    if ((this.db.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number }).n) return
    const future = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.toISOString() }
    const examples: [string,string,Category,number,number,number,string,string,string][] = [
      ['Naqshad ilaa badeecad','From design to product','technology',7,80,18,'Xarunta Hal-abuurka · Hargeisa','Ku biir aqoon-is-weydaarsi ku saabsan sida fikrad loogu beddelo badeecad dijitaal ah. La shaqee arday kale oo tijaabi hababka naqshadaynta iyo dhismaha.','A hands-on workshop on turning an idea into a digital product. Collaborate with other students and explore design and development.'],
      ['Kulanka xirfadlayaasha','Meet the professionals','career',10,40,40,'Hoolka Kulamada · Hargeisa','Baro diyaarinta wareysiyada iyo dhisidda faylkaaga shaqo. Kuraasta tijaabadan way buuxaan; ku biir liiska sugitaanka si aad u tijaabiso nidaamka.','Explore interview preparation and building your portfolio. This demo event is full; join the waitlist to try the queue.'],
      ['Maalinta hal-abuurka','Creative campus day','creative',14,60,11,'Aqalka Farshaxanka · Hargeisa','Maalin loo qoondeeyey fikrado cusub, naqshad, iyo bandhigyada ardayda. Soo bandhig fikirkaaga, hel jawaab-celin, oo samee xidhiidho cusub.','A day of new ideas, design, and student showcases. Share your ideas, get feedback, and make new connections.'],
      ['Fursadaha ardayga','Student opportunities','career',18,50,21,'Hoolka Waxbarashada · Hargeisa','Ka wada hadal qorshaynta waxbarashada, raadinta tababarro, iyo u diyaargarowga shaqada. Kulanku waxa uu isku daraa wada hadal iyo hawlo kooxeed.','Discuss study planning, finding internships, and preparing for work through conversations and group activities.'],
      ['Dhiska webka casriga ah','Build for the modern web','technology',22,35,9,'Shaybaadhka Dijitaalka · Hargeisa','Aqoon-is-weydaarsi ku saabsan interfaces la heli karo, APIs, iyo isku xidhka xogta. Soo qaado laptop oo diyaar u noqo inaad wax dhisto.','Explore accessible interfaces, APIs, and connecting data. Bring a laptop and be ready to build.'],
      ['Isku xidhka bulshada','Community connections','community',25,100,31,'Beerta Kulanka · Hargeisa','Kulan furan oo ay ardaydu ku wadaagaan fikrado iyo fursado iskaashi. La kulan dad cusub oo wax ka baro hindiseyaasha bulshada.','An open meetup for students to exchange ideas, find collaborators, and learn about community initiatives.']
    ]
    this.transaction(() => {
      for (const [title,titleEn,category,day,capacity,booked,venue,description,descriptionEn] of examples) {
        const id = randomUUID()
        this.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,title,titleEn,description,descriptionEn,category,venue,future(day,14),120,capacity,'Kooxda ardayda',category)
        for (let i=1;i<=booked;i++) this.db.prepare('INSERT INTO registrations(token,event_id,name,email,status,created_at) VALUES(?,?,?,?,?,?)').run(randomUUID(),id,`Arday ${i}`,`student${i}@example.com`,'confirmed',new Date().toISOString())
      }
    })
  }
}
