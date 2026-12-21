import { demoRequest, DemoError } from './browserDemo'
export const browserDemoEnabled = import.meta.env.MODE === 'browser-demo' || import.meta.env.VITE_BROWSER_DEMO === 'true'
export class ApiError extends Error {
  code: string
  constructor(message: string, code = 'NETWORK') { super(message); this.code = code }
}
export async function api<T>(path: string, options: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  if (browserDemoEnabled) { try { return await demoRequest<T>(path, options) } catch (e) { if (e instanceof DemoError) throw new ApiError(e.message,e.code); throw e } }
  let response: Response
  try { response = await fetch('/api' + path, { method: options.method || 'GET', headers: { ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}) }, ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) }) }
  catch { throw new ApiError('Server-ka lama gaadhi karo. Fadlan isku day mar kale.') }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(data?.message || 'Codsigu ma dhammaan. Isku day mar kale.', data?.code || 'NETWORK')
  return data as T
}
const english: Record<string, string> = { VALIDATION: 'Please check the supplied details.', EMAIL: 'Enter a valid email address.', DEMO_EMAIL: 'Use a fictional @example.com email address in this public demo.', DUPLICATE: 'This email is already registered for the event.', CLOSED: 'Registration is closed.', CAPACITY: 'Capacity must be between 1 and 10,000.', CAPACITY_BELOW_BOOKINGS: 'Capacity cannot be lower than confirmed attendance.', DATE: 'Choose a future date and time.', UNAUTHORIZED: 'The organizer code is incorrect or expired.', NOT_FOUND: 'Event not found.', TICKET_NOT_FOUND: 'Ticket not found.', NOT_CONFIRMED: 'Only confirmed tickets can check in.', ALREADY_CHECKED_IN: 'This ticket has already checked in.', CHECKED_IN: 'A checked-in ticket cannot be cancelled.', TICKET_CODE: 'Enter a valid ticket code or QR link.', WRONG_EVENT: 'This ticket belongs to another event.', RATE_LIMIT: 'Too many requests. Please wait and try again.', NETWORK: 'The server could not be reached. Please try again.' }
export function errorMessage(error: unknown, lang: 'so' | 'en') { return error instanceof ApiError ? (lang === 'en' ? english[error.code] || error.message : error.message) : lang === 'so' ? 'Cilad ayaa dhacday. Isku day mar kale.' : 'Something went wrong. Please try again.' }
export function readTicketTokens(): string[] { try { const data: unknown = JSON.parse(localStorage.getItem('kaqaybgal-tickets') || '[]'); return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v)) : [] } catch { return [] } }
export function saveTicketToken(token: string) { localStorage.setItem('kaqaybgal-tickets', JSON.stringify([...new Set([token, ...readTicketTokens()])])) }

export async function exportCsvBlob(path: string, token: string): Promise<Blob> {
  if (browserDemoEnabled) return new Blob([await api<string>(path,{token})],{type:'text/csv;charset=utf-8'})
  const response=await fetch('/api'+path,{headers:{Authorization:'Bearer '+token}})
  if(!response.ok) throw new Error('Export failed')
  return response.blob()
}
