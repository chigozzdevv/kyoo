export const creditColumns = [
  'Programme',
  'Track',
  'Course code',
  'Course title',
  'Credits',
  'Semester factor',
  'Conversion basis',
  'Category',
  'Degree credits',
  'Scope',
] as const
export const creditAreas = [
  'Computing',
  'Computer science',
  'AI and computing',
  'Cybersecurity',
  'Mathematics',
  'Basic science',
  'Mathematics and basic science',
  'Engineering',
  'General education',
  'Other',
] as const
export type Area = (typeof creditAreas)[number]
export type CreditCourse = {
  code: string
  name: string
  credits: number
  factor: number
  basis: string
  category: string
  hours: number
  counted: number
  location: string
}
export type Track = {
  name: string
  courses: CreditCourse[]
  required: number
  total: number
  complete: boolean
  eligible: number
}
export type CreditMap = { category: string; minimum: number; tracks: Track[] }
export const creditGuidance =
  'Use a full row for each course in each graduation path. Repeat the programme code, track, required degree total in original credits, conversion authority and semester-hour factor on every row. Set Scope to Full for a complete map. Use one category or split a course as Category=credits | Category=credits. Allocate all credits exactly once.'
