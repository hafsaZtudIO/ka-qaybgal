import { createContext, useContext, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Check, CheckCheck, Clock3, Code2, GraduationCap, LoaderCircle, Users, X, Zap } from 'lucide-react'
import type { CampusEvent, Category, Ticket } from './types'
export type Lang = 'so' | 'en'
export const LanguageContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({ lang: 'so', setLang: () => {} })
export function useCopy() { const { lang, setLang } = useContext(LanguageContext); return { lang, setLang, t: (so: string, en: string) => lang === 'so' ? so : en } }
export const categories: Category[] = ['technology', 'career', 'creative', 'community']
export const categoryNames: Record<Category, [string, string]> = { technology: ['Tiknoolajiyad', 'Technology'], career: ['Xirfad & shaqo', 'Career'], creative: ['Hal-abuur', 'Creative'], community: ['Bulsho', 'Community'] }
export const categoryIcons = { technology: Code2, career: GraduationCap, creative: Zap, community: Users }
export function useEventTitle() { const { lang } = useCopy(); return (event: Pick<CampusEvent, 'title' | 'titleEn'>) => lang === 'en' && event.titleEn ? event.titleEn : event.title }
export function dateParts(value: string, lang: Lang) {
  const d = new Date(value), months = lang === 'so' ? ['Jan','Feb','Maar','Abriil','May','Juun','Luul','Ago','Seb','Okt','Nof','Dis'] : ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return { day: String(d.getDate()).padStart(2, '0'), month: months[d.getMonth()], full: `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`, time: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }) }
}
export function Spinner() { return <LoaderCircle size={18} className="spin" aria-hidden="true" /> }
export function Status({ ticket }: { ticket: Pick<Ticket, 'status' | 'checkedInAt'> }) {
  const { t } = useCopy()
  return <span className={`status ${ticket.checkedInAt ? 'checked' : ticket.status}`}>{ticket.checkedInAt ? <><CheckCheck size={14} />{t('Waa la isticmaalay','Checked in')}</> : ticket.status === 'confirmed' ? <><Check size={14} />{t('La xaqiijiyey','Confirmed')}</> : ticket.status === 'waitlisted' ? <><Clock3 size={14} />{t('Liiska sugitaanka','Waitlisted')}</> : t('La joojiyey','Cancelled')}</span>
}
export function Modal({ title, children, close, wide = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useCopy()
  useEffect(() => { const el = ref.current; el?.showModal(); document.body.classList.add('modal-open'); return () => { el?.close(); document.body.classList.remove('modal-open') } }, [])
  return <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} aria-label={title} onCancel={close} onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close() } }}><div className="modal-head"><span>{title}</span><button className="icon-button" type="button" onClick={close} aria-label={t('Xidh','Close')}><X size={20} /></button></div>{children}</dialog>
}
export function EventPoster({ event, hero = false }: { event: Pick<CampusEvent, 'category' | 'theme' | 'venue' | 'organizer'>; hero?: boolean }) {
  const Icon = categoryIcons[event.category], { lang, t } = useCopy()
  return <div className={`event-poster ${event.theme} ${hero ? 'hero-poster' : ''}`} aria-hidden="true"><div className="poster-top"><span>KA QAYBGAL / {categoryNames[event.category][lang === 'so' ? 0 : 1].toUpperCase()}</span><Icon size={hero ? 28 : 22} /></div><div className="poster-shapes"><span /><span /><span /></div><div className="poster-type">{event.category === 'technology' ? <>{t('DHIS.','BUILD.')}<br />{t('WAX CUSUB.','SOMETHING.')}</> : event.category === 'career' ? <>{t('TALLAABADA','YOUR NEXT')}<br />{t('XIGTA.','CHAPTER.')}</> : event.category === 'creative' ? <>{t('FIKRAD','BIG')}<br />{t('WEYN.','IDEAS.')}</> : <>{t('DAD.','PEOPLE.')}<br />{t('FURSADO.','POSSIBILITIES.')}</>}</div><div className="poster-bottom"><span>{event.category === 'technology' ? '{ / }' : event.category === 'career' ? '+ + +' : event.category === 'creative' ? '○ ◒ ○' : '● ○ ●'}</span><span>{event.venue}<br />{event.organizer}</span></div></div>
}
