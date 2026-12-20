export type Category = 'technology' | 'career' | 'creative' | 'community'
export type RegistrationStatus = 'confirmed' | 'waitlisted' | 'cancelled'
export interface CampusEvent {
  id: string; title: string; titleEn: string; description: string; descriptionEn: string;
  category: Category; venue: string; startsAt: string; duration: number; capacity: number;
  organizer: string; theme: string; confirmed: number; waitlisted: number; checkedIn: number;
  remaining: number; registrationOpen: boolean;
}
export interface Ticket {
  token: string; name: string; status: RegistrationStatus; checkedInAt: string | null;
  createdAt: string; position: number | null; event: CampusEvent;
}
export interface Attendee {
  id: number; token: string; name: string; email: string; status: RegistrationStatus;
  checkedInAt: string | null; createdAt: string;
}
export interface EventInput {
  title: string; titleEn?: string; description: string; descriptionEn?: string;
  category: Category; venue: string; startsAt: string; duration: number;
  capacity: number; organizer: string;
}
export interface AppConfig { demo: boolean; adminConfigured: boolean; authMode?: 'chatgpt' | 'code' }
