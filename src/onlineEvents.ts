import type { CampusEvent } from './types'

export interface OnlineEvent extends Pick<CampusEvent, 'id' | 'title' | 'titleEn' | 'category' | 'theme' | 'venue' | 'organizer' | 'startsAt' | 'duration'> {
  externalUrl: string
  summary: string
  summarySo: string
  verifiedAt: string
}
// Dates and format checked against the organizer's pages on 20 December 2026.
// No local tickets, seat totals, or attendee counts are assigned to these events.
export const onlineEvents: OnlineEvent[] = [
  {
    id:'reactor-27780', title:'Durable Execution for Any Agent on Microsoft Foundry', titleEn:'Durable Execution for Any Agent on Microsoft Foundry',
    startsAt:'2027-01-06T19:00:00Z',duration:60,category:'technology',theme:'technology',venue:'Online · Microsoft Reactor',organizer:'Microsoft Reactor',
    externalUrl:'https://developer.microsoft.com/en-us/reactor/events/27780/',verifiedAt:'2026-12-20',
    summary:'Learn how Dapr and Diagrid help agent workflows recover from interruptions and retain progress.',
    summarySo:'Baro sida Dapr iyo Diagrid uga caawiyaan hawlaha agent-ka inay sii socdaan marka cilad dhacdo.'
  },
  {
    id:'reactor-27813',title:'GitHub Copilot App Hands-On: Skills, Custom Agents, MCP, and Plugins',titleEn:'GitHub Copilot App Hands-On: Skills, Custom Agents, MCP, and Plugins',
    startsAt:'2027-01-20T17:00:00Z',duration:90,category:'technology',theme:'technology',venue:'Online · Microsoft Reactor',organizer:'Microsoft Reactor',
    externalUrl:'https://developer.microsoft.com/en-us/reactor/events/27813/',verifiedAt:'2026-12-20',
    summary:'Explore repository guidance, reusable skills, custom agents, and tools for development workflows.',
    summarySo:'Wax ka baro tilmaamaha mashruuca, xirfadaha dib loo adeegsan karo, iyo qalabka horumarinta software-ka.'
  }
]
