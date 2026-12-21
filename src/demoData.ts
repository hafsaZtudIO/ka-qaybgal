import type { Category } from './types.js'

const examples: [string, string, string, Category, number, number, number, string][] = [
  ['demo-design', 'Naqshad ilaa badeecad', 'From design to product', 'technology', 7, 80, 18, 'Hoolka Hal-abuurka'],
  ['demo-career', 'Kulanka xirfadlayaasha', 'Meet the professionals', 'career', 10, 40, 40, 'Hoolka Kulamada'],
  ['demo-creative', 'Maalinta hal-abuurka', 'Creative campus day', 'creative', 14, 60, 11, 'Aqalka Farshaxanka'],
  ['demo-students', 'Fursadaha ardayga', 'Student opportunities', 'career', 18, 50, 21, 'Hoolka Waxbarashada'],
  ['demo-web', 'Dhiska webka casriga ah', 'Build for the modern web', 'technology', 22, 35, 9, 'Shaybaadhka Dijitaalka'],
  ['demo-community', 'Isku xidhka bulshada', 'Community connections', 'community', 25, 100, 31, 'Beerta Kulanka']
]

export function createDemoData(now = new Date()) {
  const events = examples.map(([id, title, titleEn, category, days, capacity, booked, venue]) => {
    const date = new Date(now)
    date.setUTCDate(date.getUTCDate() + days)
    date.setUTCHours(11, 0, 0, 0)
    return {
      id, title, title_en: titleEn,
      description: 'Dhacdo tijaabo ah oo lagu barto diiwaangelinta, tigidhada QR, iyo maamulka ka qaybgalayaasha. Dhacdadan iyo goobtuba waa mala-awaal.',
      description_en: 'A fictional event for trying registration, QR tickets, and attendee management. This event and venue are sample data.',
      category, venue: venue + ' · Goob tijaabo ah', starts_at: date.toISOString(),
      duration: 120, capacity, organizer: 'Kooxda tijaabada', theme: category, booked
    }
  })
  const registrations = events.flatMap(event => Array.from({ length: event.booked }, (_, i) => ({
    token: crypto.randomUUID(), event_id: event.id, name: `Arday ${i + 1}`,
    email: `student${i + 1}@example.com`, status: 'confirmed', created_at: now.toISOString()
  })))
  return { events, registrations }
}
