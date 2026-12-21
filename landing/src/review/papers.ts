// Non-personal header fields from Kyoo's 30-paper development exercise.
export const sessions = ['2022/2023', '2023/2024', '2024/2025']
export const semesters = ['First', 'Second']
export const papersPerTerm = 5
export const expected = sessions.length * semesters.length * papersPerTerm
export const session = sessions[0]
export const semester = semesters[0]
export const period = `${semester} semester · ${session}`

export const papers = [
  {
    code: 'BF411',
    name: 'Treasury Management',
    date: '2023-02-11',
    issue: 'Duplicate',
    original: { code: 'BF415', name: 'Insurance', session, date: '2023-02-13' },
    reason:
      'Duplicate content. The paper is for Insurance (BF415). Expected Treasury Management (BF411).',
  },
  {
    code: 'BF413',
    name: 'Public Sector Finance',
    date: '2023-02-12',
    issue: 'Wrong session',
    original: {
      code: 'BF413',
      name: 'Public Sector Finance',
      session: '2021/2022',
      date: '2022-02-12',
    },
    reason: 'This paper is from 2021/2022. Provide the 2022/2023 paper for Public Sector Finance.',
  },
]

export type ExamPaper = (typeof papers)[number]
