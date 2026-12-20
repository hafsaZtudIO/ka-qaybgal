export class AppError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}
export function text(value, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new AppError(400, 'VALIDATION', 'Geli qoraal sax ah.')
  return value.trim()
}
const notFound = () => new AppError(404, 'NOT_FOUND', 'Dhacdadan lama helin.')
const counts = `SELECT e.*,
  (SELECT count(*) FROM registrations WHERE event_id=e.id AND status='confirmed') AS confirmed,
  (SELECT count(*) FROM registrations WHERE event_id=e.id AND status='waitlisted') AS waitlisted,
  (SELECT count(*) FROM registrations WHERE event_id=e.id AND status='confirmed' AND checked_in_at IS NOT NULL) AS checkedIn
  FROM events e`
const serialize = r => ({ id:r.id, title:r.title, titleEn:r.title_en, description:r.description, descriptionEn:r.description_en,
  category:r.category, venue:r.venue, startsAt:r.starts_at, duration:r.duration, capacity:r.capacity,
  organizer:r.organizer, theme:r.theme, confirmed:r.confirmed, waitlisted:r.waitlisted, checkedIn:r.checkedIn,
  remaining:Math.max(0,r.capacity-r.confirmed), registrationOpen:Date.parse(r.starts_at)>Date.now() })
export class D1Store {
  constructor(db) { this.db = db }
  statement(sql, ...values) { return this.db.prepare(sql).bind(...values) }
  async listEvents() { return (await this.statement(counts+' ORDER BY e.starts_at').all()).results.map(serialize) }
  async event(id) {
    const r = await this.statement(counts+' WHERE e.id=?', id).first()
    if (!r) throw notFound()
    return serialize(r)
  }
  async createEvent(input) {
    if (!input || typeof input !== 'object') throw new AppError(400,'VALIDATION','Geli xogta dhacdada.')
    const category = input.category
    if (!['technology','career','creative','community'].includes(category)) throw new AppError(400,'VALIDATION','Dooro qayb sax ah.')
    if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 10000) throw new AppError(400,'CAPACITY','Geli tiro u dhexeysa 1 iyo 10,000.')
    if (!Number.isInteger(input.duration) || input.duration < 15 || input.duration > 1440) throw new AppError(400,'VALIDATION','Geli muddo sax ah.')
    const date = new Date(input.startsAt)
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) throw new AppError(400,'DATE','Dooro taariikh mustaqbalka ah.')
    const optional = (v,max) => v === undefined || v === '' ? '' : text(v,max)
    const id = crypto.randomUUID()
    await this.statement('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',id,text(input.title),optional(input.titleEn,120),text(input.description,2000),optional(input.descriptionEn,2000),category,text(input.venue,160),date.toISOString(),input.duration,input.capacity,text(input.organizer),category).run()
    return this.event(id)
  }
  promotion(id) {
    // One SQL statement chooses FIFO candidates using the current capacity.
    // It runs in the same atomic D1 batch as cancellation/capacity changes.
    return this.statement(`UPDATE registrations SET status='confirmed' WHERE id IN (
      SELECT id FROM registrations WHERE event_id=? AND status='waitlisted' ORDER BY id
      LIMIT MAX(0,(SELECT capacity FROM events WHERE id=?)-(SELECT count(*) FROM registrations WHERE event_id=? AND status='confirmed'))
    )`,id,id,id)
  }
  async register(id, input, demo = true) {
    const name=text(input?.name,100),email=text(input?.email,254).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400,'EMAIL','Geli iimayl sax ah.')
    if (demo && !email.endsWith('@example.com')) throw new AppError(400,'DEMO_EMAIL','Tijaabadan ku isticmaal @example.com.')
    const token=crypto.randomUUID(),now=new Date().toISOString()
    // Capacity selection and insert are a single statement. Parallel requests
    // cannot both read a stale seat count and overbook the event.
    const results=await this.db.batch([
      this.statement(`DELETE FROM registrations WHERE event_id=? AND email=? AND status='cancelled' AND EXISTS(SELECT 1 FROM events WHERE id=? AND starts_at>?)`,id,email,id,now),
      this.statement(`INSERT INTO registrations(token,event_id,name,email,status,created_at)
        SELECT ?,e.id,?,?,CASE WHEN (SELECT count(*) FROM registrations WHERE event_id=e.id AND status='confirmed')<e.capacity THEN 'confirmed' ELSE 'waitlisted' END,?
        FROM events e WHERE e.id=? AND e.starts_at>? AND NOT EXISTS(SELECT 1 FROM registrations WHERE event_id=e.id AND email=?)`,token,name,email,now,id,now,email)
    ])
    if (!results[1].meta.changes) {
      const event=await this.event(id)
      if (!event.registrationOpen) throw new AppError(409,'CLOSED','Diiwaangelintu way xidhantay.')
      throw new AppError(409,'DUPLICATE','Iimaylkan hore ayaa loo diiwaangeliyey.')
    }
    return this.ticket(token)
  }
  async ticket(token) {
    const r=await this.statement('SELECT * FROM registrations WHERE token=?',token).first()
    if (!r) throw new AppError(404,'TICKET_NOT_FOUND','Tigidhkan lama helin.')
    const position=r.status==='waitlisted' ? (await this.statement("SELECT count(*) AS n FROM registrations WHERE event_id=? AND status='waitlisted' AND id<=?",r.event_id,r.id).first()).n : null
    return { token:r.token,name:r.name,status:r.status,checkedInAt:r.checked_in_at,createdAt:r.created_at,position,event:await this.event(r.event_id) }
  }
  async cancel(token) {
    const initial=await this.ticket(token),now=new Date().toISOString()
    if (initial.status==='cancelled') return {ticket:initial,promoted:0}
    const results=await this.db.batch([
      this.statement(`UPDATE registrations SET status='cancelled' WHERE token=? AND checked_in_at IS NULL AND status!='cancelled' AND EXISTS(SELECT 1 FROM events WHERE id=event_id AND starts_at>?)`,token,now),
      this.promotion(initial.event.id)
    ])
    if (!results[0].meta.changes) {
      const current=await this.ticket(token)
      if (current.checkedInAt) throw new AppError(409,'CHECKED_IN','Tigidh la isticmaalay lama joojin karo.')
      if (!current.event.registrationOpen) throw new AppError(409,'CLOSED','Dhacdadu way bilaabantay.')
    }
    return {ticket:await this.ticket(token),promoted:results[1].meta.changes}
  }
  async updateCapacity(id, capacity) {
    if (!Number.isInteger(capacity) || capacity<1 || capacity>10000) throw new AppError(400,'CAPACITY','Geli tiro u dhexeysa 1 iyo 10,000.')
    const results=await this.db.batch([
      this.statement(`UPDATE events SET capacity=? WHERE id=? AND starts_at>? AND ? >= (SELECT count(*) FROM registrations WHERE event_id=events.id AND status='confirmed')`,capacity,id,new Date().toISOString(),capacity),
      this.promotion(id)
    ])
    if (!results[0].meta.changes) {
      const event=await this.event(id)
      if (!event.registrationOpen) throw new AppError(409,'CLOSED','Diiwaangelintu way xidhantay.')
      throw new AppError(409,'CAPACITY_BELOW_BOOKINGS','Kuraastu kama yaraan karaan tirada diiwaangashan.')
    }
    return this.event(id)
  }
  async checkIn(token, eventId) {
    const result=await this.statement(`UPDATE registrations SET checked_in_at=? WHERE token=? AND status='confirmed' AND checked_in_at IS NULL AND (? IS NULL OR event_id=?)`,new Date().toISOString(),token,eventId||null,eventId||null).run()
    if (!result.meta.changes) {
      const ticket=await this.ticket(token)
      if (eventId && ticket.event.id!==eventId) throw new AppError(409,'WRONG_EVENT','Tigidhkani waxa uu ka tirsan yahay dhacdo kale.')
      if (ticket.status!=='confirmed') throw new AppError(409,'NOT_CONFIRMED','Kaliya tigidh la xaqiijiyey ayaa lagu geli karaa.')
      throw new AppError(409,'ALREADY_CHECKED_IN','Tigidhkan hore ayaa loo isticmaalay.')
    }
    return this.ticket(token)
  }
  async attendees(id) {
    await this.event(id)
    return (await this.statement('SELECT * FROM registrations WHERE event_id=? ORDER BY id DESC',id).all()).results.map(r=>({id:r.id,token:r.token,name:r.name,email:r.email,status:r.status,checkedInAt:r.checked_in_at,createdAt:r.created_at}))
  }
}
