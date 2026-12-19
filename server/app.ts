import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import QRCode from 'qrcode'
import { timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { EventStore, AppError, text } from './store.js'

export interface ServerOptions { adminToken: string; demo: boolean; publicUrl?: string; serveClient?: boolean; rateLimits?: boolean }
export function createApp(store: EventStore, options: ServerOptions) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'"], upgradeInsecureRequests: null } } }))
  app.use(express.json({ limit: '12kb' }))
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  if (options.rateLimits !== false) app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, message: { code: 'RATE_LIMIT', message: 'Codsiyo badan. Fadlan sug daqiiqad.' } }))
  const requireAdmin = (req: Request, _res: Response, next: NextFunction) => {
    const supplied = req.get('Authorization')?.replace(/^Bearer /, '') || ''
    const a = Buffer.from(supplied), b = Buffer.from(options.adminToken)
    if (!b.length || a.length !== b.length || !timingSafeEqual(a, b)) return next(new AppError(401, 'UNAUTHORIZED', 'Koodhka maamulka sax ma aha.'))
    next()
  }
  const tokenFrom = (value: unknown) => {
    const input = text(value, 'Koodhka tigidhka', 2048)
    let token = input
    if (input.startsWith('http://') || input.startsWith('https://')) {
      try { token = new URL(input).searchParams.get('ticket') || '' } catch { token = '' }
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) throw new AppError(400, 'TICKET_CODE', 'Geli koodhka saxda ah ama linkiga QR-ga.')
    return token.toLowerCase()
  }
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', name: 'ka-qaybgal' }))
  app.get('/api/config', (_req, res) => res.json({ demo: options.demo, adminConfigured: Boolean(options.adminToken) }))
  app.get('/api/events', (_req, res) => res.json(store.listEvents()))
  app.get('/api/events/:id', (req, res) => res.json(store.event(String(req.params.id))))
  if (options.rateLimits !== false) app.post('/api/events/:id/registrations', rateLimit({ windowMs: 3_600_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { code: 'RATE_LIMIT', message: 'Diiwaangelin badan. Fadlan isku day mar dambe.' } }))
  app.post('/api/events/:id/registrations', (req, res) => {
    const ticket = store.register(String(req.params.id), req.body || {}, options.demo)
    res.status(201).json(ticket)
  })
  app.get('/api/tickets/:token', (req, res) => res.json(store.ticket(tokenFrom(req.params.token))))
  app.post('/api/tickets/:token/cancel', (req, res) => res.json(store.cancel(tokenFrom(req.params.token))))
  app.get('/api/tickets/:token/qr.svg', async (req, res, next) => {
    try {
      const ticket = store.ticket(tokenFrom(req.params.token))
      // Never use an untrusted Host header to choose the destination in a QR code.
      const base = (options.publicUrl || 'http://127.0.0.1:5174').replace(/\/$/, '')
      const svg = await QRCode.toString(`${base}/?ticket=${ticket.token}#tickets`, { type: 'svg', margin: 2, width: 240, errorCorrectionLevel: 'M' })
      res.type('image/svg+xml').send(svg)
    } catch (error) { next(error) }
  })
  app.get('/api/admin/session', requireAdmin, (_req, res) => res.json({ authenticated: true, demo: options.demo }))
  app.get('/api/admin/events/:id/attendees', requireAdmin, (req, res) => res.json(store.attendees(String(req.params.id))))
  app.post('/api/admin/events', requireAdmin, (req, res) => res.status(201).json(store.createEvent(req.body)))
  app.patch('/api/admin/events/:id/capacity', requireAdmin, (req, res) => res.json(store.updateCapacity(String(req.params.id), req.body?.capacity)))
  app.post('/api/admin/check-in', requireAdmin, (req, res) => {
    const token = tokenFrom(req.body?.code)
    if (req.body.eventId && store.ticket(token).event.id !== req.body.eventId) throw new AppError(409, 'WRONG_EVENT', 'Tigidhkani waxa uu ka tirsan yahay dhacdo kale.')
    res.json(store.checkIn(token))
  })
  app.get('/api/admin/events/:id/export.csv', requireAdmin, (req, res) => {
    const safe = (value: string) => '"' + (/^[=+\-@\t\r]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"'
    const rows = store.attendees(String(req.params.id))
    const body = ['Name,Email,Status,Checked in at', ...rows.map(row => [row.name, row.email, row.status, row.checkedInAt || ''].map(safe).join(','))].join('\r\n')
    res.type('text/csv').attachment('ka-qaybgal-attendees.csv').send('\uFEFF' + body)
  })
  app.use('/api', (_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Waddadan lama helin.')))
  if (options.serveClient !== false) {
    const client = resolve('dist')
    if (existsSync(resolve(client, 'index.html'))) {
      app.use(express.static(client, { maxAge: '1h', index: false }))
      app.get('/{*path}', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(resolve(client, 'index.html')))
    }
  }
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) return res.status(error.status).json({ code: error.code, message: error.message })
    if (error instanceof SyntaxError || (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large')) return res.status(400).json({ code: 'VALIDATION', message: 'Xogta la diray sax ma aha.' })
    console.error('Request failed:', error instanceof Error ? error.message : 'Unknown error')
    return res.status(500).json({ code: 'INTERNAL', message: 'Cilad ayaa dhacday. Fadlan isku day mar kale.' })
  })
  return app
}
