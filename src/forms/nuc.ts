import { nuc } from '../standards/nuc'
import {
  type Box,
  byFormula as calc,
  col,
  attachment as file,
  type Grid,
  narrative as note,
  type Props,
  type Question,
  q,
  type Sheet,
  select,
  type Template,
  table,
} from './schema'

const sheets: Sheet[] = []
function add(page: number, clause: string, title: string, fields: Question[], region?: Box) {
  sheets.push({
    id: 'n' + page,
    page,
    clause,
    title,
    fields,
    region,
    landscape: [15, 39, 40, 41, 42, 43, 45, 46, 48, 49, 50, 52, 53, 54].includes(page),
  })
}
const b = (x: number, y: number, w: number, h = 16): Box => [x, y, w, h]
const grid = (
  x: number[],
  y: number[],
  serial?: Grid['serial'],
  indices?: (number | number[])[],
): Grid => ({
  x,
  y,
  serial,
  indices,
})
const lines = (start: number, height: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => Math.round((start + height * i) * 10) / 10)
const count = (name: string, na = false) => col(name, 'count', na)
const amount = (name: string, na = false) => col(name, 'money', na)
const number = (name: string, na = false) => col(name, 'number', na)
const year = (name = 'Year', na = false) => col(name, 'year', na)
const yn = ['Yes', 'No']
const notRequired: Props = { na: true }
const below = (top: number, end = 709, x = 108): Props => ({ box: b(x, top, 540 - x, end - top) })
const integerLevels = ['100', '200', '300', '400', '500', '600']
const threeYears = { count: 3, column: 0 }
const university = q('university', 'University name')
const programme = q('programme', 'Programme title', 'text', {
  help: 'Use the exact award and title on the approved programme record.',
})
const date = q('completed', 'Date completed', 'date', {
  help: 'Use the confirmed form completion date.',
})
const enrollment = (full: boolean) => {
  const mode = full ? 'Full-time' : 'Part-time'
  return table(
    full ? 'fullTime' : 'partTime',
    mode + ' enrolment',
    [
      col('Academic year', 'session'),
      ...integerLevels.map((l) => count(l + ' level', true)),
      calc('Total', 'sum', [1, 2, 3, 4, 5, 6], 'Students across all applicable levels'),
    ],
    {
      help: 'Use the last three returns for this programme. Enter 0 for an empty cohort and N/A for a level that does not apply.',
      periods: threeYears,
      max: 3,
      na: true,
      by: [0],
      depends: ['programme'],
      totals: [1, 2, 3, 4, 5, 6, 7],
      grid: grid(
        [72, 132, 322, 361, 400, 440, 479, 518, 558],
        lines(full ? 224 : 149.4, 15.45, 3),
        undefined,
        [0, -1, 1, 2, 3, 4, 5, 6],
      ),
    },
  )
}
const graduates = (full: boolean) =>
  table(
    full ? 'graduateFt' : 'graduatePt',
    (full ? 'Full-time' : 'Part-time') + ' graduate output',
    [
      col('Academic year', 'session'),
      ...['First', 'Upper second', 'Lower second', 'Third', 'Pass'].map((l) => count(l, true)),
      count('Assessed'),
      calc('Graduates', 'sum', [1, 2, 3, 4, 5], 'Classified awards plus passes'),
      calc(
        'Pass rate',
        'percentage',
        [7, 6],
        'Graduates divided by the number assessed, as a percentage',
      ),
    ],
    {
      help: 'Cover three academic years. Count unclassified degrees in Pass. Cite the assessed cohort for the percentage.',
      periods: threeYears,
      max: 3,
      na: true,
      by: [0],
      depends: ['programme'],
      totals: [1, 2, 3, 4, 5, 6, 7],
      grid: grid(
        [72, 132, 321, 369, 408, 447, 486, 525, 580],
        lines(full ? 217 : 172.4, 15.45, 3),
        undefined,
        [0, -1, 1, 2, 3, 4, 5, 8],
      ),
    },
  )

add(
  2,
  'NUC/SSF/UG',
  'Cover',
  [
    { ...university, box: b(92, 277, 428, 31) },
    { ...date, box: b(226, 680, 268, 19) },
  ],
  [51, 54, 508, 658],
)
add(
  5,
  'A · 1.0–1.1',
  'University details',
  [
    { ...university, box: b(322, 173, 207, 17) },
    q('address', 'University address', 'text', { box: b(108, 192, 422, 39) }),
    q('telephone', 'University telephone', 'text', { box: b(174, 236, 356) }),
    q('founded', 'Date founded', 'date', { box: b(192, 255, 335) }),
    q('proprietor', 'Proprietor’s name and address', 'text', { box: b(108, 301, 421, 38) }),
    q('proprietorOffice', 'Proprietor’s office telephone', 'text', { box: b(234, 343, 291) }),
    q('proprietorHome', 'Proprietor’s home telephone', 'text', { box: b(257, 362, 277), na: true }),
    q('byLaw', 'Established by federal or state law?', 'choice', {
      choices: yn,
      box: b(108, 464, 422, 35),
    }),
    file('enactment', 'Copy of the law or edict', {
      when: ['byLaw', 'Yes'],
      box: b(108, 546, 422, 54),
    }),
    note(
      'lawSteps',
      'Steps towards legal establishment',
      'Explain the actions taken by the proprietor.',
      { when: ['byLaw', 'No'], box: b(108, 647, 421, 77) },
    ),
  ],
  [46, 69, 526, 658],
)
add(6, 'A · 1.0, 2.1', 'Vice-chancellor and governance', [
  q('viceChancellor', 'Vice-chancellor and qualifications', 'text', { box: b(108, 99, 422, 58) }),
  q('vcOffice', 'Vice-chancellor’s office telephone', 'text', { box: b(234, 164, 291) }),
  q('vcHome', 'Vice-chancellor’s home telephone', 'text', { box: b(151, 186, 377), na: true }),
  note(
    'governance',
    'Ownership and control',
    'Describe ownership, governance bodies, their membership and responsibilities.',
    below(379),
  ),
])
add(7, 'A · 2.2', 'Organisation and administration', [
  note(
    'organisation',
    'Administrative structure',
    'Identify the units and their administrative links to this programme.',
    below(198),
  ),
  file('organogram', 'University organisation chart'),
])
add(8, 'A · 3.0', 'University philosophy and objectives', [
  note(
    'philosophy',
    'Philosophy and objectives',
    'Use the approved institutional statement.',
    below(136),
  ),
])
add(9, 'A · 4.0', 'Utilities', [
  note(
    'utilities',
    'Utility services',
    'Summarise available water, electricity and other utility services.',
    below(135, 160),
  ),
  q('municipal', 'Municipal water and electricity', 'text', below(180, 204)),
  q('grid', 'Connected to the national grid?', 'choice', { choices: yn, ...below(225, 249) }),
  q('generates', 'Generates electricity?', 'choice', { choices: yn, ...below(270, 294) }),
  q('powerCost', 'Annual generation cost in naira', 'money', {
    when: ['generates', 'Yes'],
    ...below(314, 338),
  }),
  q('generator', 'Standby generator and hours of use per day', 'text', below(382, 406)),
  q('otherPower', 'Other generation methods and output', 'text', below(449, 474)),
  q('water', 'Water sources', 'text', below(516, 540)),
  note(
    'municipalPlan',
    'Arrangements to obtain municipal supply',
    'Describe the steps taken where the university supplies its own water or power.',
    { na: true, ...below(588) },
  ),
])
add(10, 'A · 5.1', 'Curriculum design', [
  note(
    'design',
    'Basis, process and compliance',
    'Cover the national education policy, minimum standards and level of CCMAS compliance.',
    below(276),
  ),
])
add(11, 'A · 5.2', 'Updating curricula', [
  note(
    'curriculumReview',
    'Review procedures',
    'Describe staff involvement, professional or advisory input and updating arrangements. Include the five session calendars.',
    { source: ['calendar'], ...below(253) },
  ),
])
add(12, 'A · 6.1–6.6', 'Central library', [
  q('librarian', 'Head of the central library', 'text', { box: b(437, 228, 101) }),
  q('librarianRole', 'Designation', 'text', { box: b(218, 250, 317) }),
  q('librarianGrade', 'Salary grade', 'text', { box: b(258, 273, 276) }),
  q('libraryArea', 'Usable area in m²', 'number', { box: b(251, 296, 282) }),
  q('libraryStudents', 'Students served', 'count', { box: b(265, 321, 268) }),
  q('seats', 'Seating capacity', 'count', { box: b(202, 343, 330) }),
  q('libraryHours', 'Opening and closing hours', 'text', { box: b(309, 366, 222) }),
  q('staffLending', 'Lending policy for academic staff', 'text', { box: b(250, 411, 280) }),
  q('studentLending', 'Lending policy for students', 'text', { box: b(220, 433, 309) }),
])
add(13, 'A · 6.7', 'Library acquisition and organisation', [
  note(
    'acquisition',
    'Acquisition policy and organisation',
    'Explain how the library is organised to support use and administration.',
    below(166),
  ),
  file('libraryChart', 'Library organisation chart'),
])
add(14, 'A · 6.8', 'Professional library services', [
  note(
    'services',
    'Library services',
    'Explain access for staff, new students and existing students, including interlibrary access.',
    below(216),
  ),
])
const materials = [
  'Staff salaries and allowances',
  'Books',
  'Periodicals',
  'Professional journals',
  'Audiovisual aids',
  'Miscellaneous',
]
const programmeItems = [
  'Books',
  'Periodicals',
  'Professional journals',
  'Audiovisual aids',
  'Other materials',
  'Miscellaneous',
]
const libraryColumns = [
  col('Academic year', 'session'),
  'Expenditure category',
  amount('Provision'),
  amount('Spent'),
  count('Units', true),
  calc('Spent %', 'percentage', [3, 2], 'Expenditure divided by provision × 100'),
]
const libraryProps = {
  periods: { ...threeYears, each: 6 },
  max: 18,
  by: [0, 1],
  totals: [2, 3, 4],
  continuation: true,
}
const libraryFields = [
  table(
    'allocation',
    'Library allocation',
    [col('Academic year', 'session'), amount('Total allocation')],
    { by: [0], max: 3, periods: threeYears, continuation: true },
  ),
  table('librarySpend', 'All library expenditure', libraryColumns, {
    ...libraryProps,
    labels: materials,
    help: 'Report each category in each of the last three years. Count programme materials within these amounts only once.',
  }),
  table('programmeSpend', 'Programme share of library expenditure', libraryColumns, {
    ...libraryProps,
    labels: programmeItems,
    help: 'Break out the amounts for materials directly related to this programme.',
  }),
]
add(15, 'A · Table 1', 'Library budget and expenditure', libraryFields)
add(16, 'A · Table 1 (continued)', 'Library budget · third year', libraryFields)
add(17, 'A · 6.9–6.10', 'Residential policies', [
  note(
    'staffHousing',
    'Housing for teaching and administrative staff',
    'Describe the residential policy for staff.',
    { box: b(317, 233, 221, 30) },
  ),
  note('studentHousing', 'Student housing', 'Describe the policy for students.', below(289)),
])
add(18, 'A · Table 2', 'Accommodation', [
  ...['Staff', 'Students'].map((label, i) =>
    table(
      i ? 'studentRent' : 'staffRent',
      label + ' living arrangements',
      [
        count('On campus'),
        count('Off campus'),
        count('Department on campus'),
        amount(i ? 'Boarding per session' : 'Monthly rent', true),
      ],
      { max: 1, grid: grid([64, 185, 297, 448, 540], i ? [506, 696] : [213, 403]) },
    ),
  ),
])
add(19, 'A · 6.11–6.12', 'Recreation and health', [
  note(
    'recreation',
    'Sports and recreation',
    'List regularly available facilities on and off campus.',
    below(150, 391),
  ),
  note('health', 'Health care', 'Describe provision for students and employees.', below(492)),
])
add(20, 'A · 7.1', 'Employment and welfare', [
  note(
    'staffPolicy',
    'Staff policies and working conditions',
    'Cover recruitment, promotion, retention, termination, welfare and their effect on recruitment and training in this programme.',
    below(254),
  ),
  file('conditions', 'Written conditions of service', notRequired),
])
add(21, 'A · 7.2', 'Staff development', [
  note(
    'development',
    'Development opportunities',
    'Describe eligibility for specialist and general training, including access across departments.',
    below(264, 407),
  ),
  table(
    'developmentBudget',
    'Budget and participation',
    [
      col('Academic year', 'session'),
      amount('Budget'),
      count('Teaching staff'),
      count('Support staff'),
      'Kinds of training',
    ],
    { periods: threeYears, by: [0], max: 3, continuation: true },
  ),
])
add(22, 'A · 8.1', 'Admissions and retention', [
  note(
    'admission',
    'Admission and retention policy',
    'Include entry requirements, selection, advanced standing and exemptions.',
    below(266),
  ),
])
add(23, 'A · 8.2', 'Probation and withdrawal', [
  note(
    'probation',
    'Probation, withdrawal and expulsion',
    'Describe the current policies and identify the applicable handbook.',
    { source: ['ug-2'], ...below(150) },
  ),
  file('handbook', 'Student handbook on probation and withdrawal', { na: true, source: ['ug-2'] }),
])
add(24, 'A · 8.3', 'Grading and graduation', [
  note(
    'grading',
    'Grading system and graduation requirements',
    'Describe academic evaluation and how final examination repeats are handled.',
    below(159),
  ),
])
add(25, 'A · Table 3(a)', 'Student enrolment', [enrollment(true)], [51, 64, 529, 627])
add(26, 'A · Table 3(b)', 'Part-time enrolment', [enrollment(false)])
add(27, 'A · Table 3(c)', 'Full-time graduate output', [graduates(true)])
add(28, 'A · Table 3(d)', 'Part-time graduate output', [graduates(false)])
add(29, 'A · 8.4', 'Graduation requirements across modes', [
  note(
    'harmonisation',
    'Part-time and full-time alignment',
    'Explain the academic and administrative arrangements for common graduation requirements.',
    { na: true, ...below(150) },
  ),
])
add(30, 'A · 8.5', 'Guidance and counselling', [
  note(
    'counselling',
    'Counselling and student welfare',
    'Identify the provision and its documented influence on careers and student well-being in this programme.',
    below(190),
  ),
])

add(
  32,
  'B · 1.0–2.0',
  'Programme details',
  [
    { ...programme, box: b(108, 235, 429, 39) },
    q('faculty', 'Faculty, school or college', 'text', { box: b(108, 316, 429, 22) }),
    q('department', 'Department', 'text', { box: b(233, 349, 303, 19) }),
    q('established', 'Date the department was established', 'date', {
      help: 'Check the act of establishment. A first intake date may describe a different event.',
      box: b(325, 377, 211, 18),
    }),
    q('dean', 'Dean or provost and qualifications', 'text', { box: b(108, 431, 429, 52) }),
    q('head', 'Head of department and qualifications', 'text', { box: b(108, 519, 435, 46) }),
    q('reviewType', 'Type of accreditation', 'choice', {
      choices: ['Initial accreditation', 'Re-accreditation'],
      ticks: [b(278, 653, 36, 17), b(278, 676, 36, 17)],
    }),
  ],
  [56, 61, 511, 646],
)
add(33, 'B · 3.0–4.0', 'Earlier visit and history', [
  q('priorVisit', 'Prior NUC pre-accreditation visit?', 'choice', {
    choices: yn,
    ticks: [b(247, 181, 27, 23), b(318, 181, 27, 23)],
  }),
  file('priorDecision', 'Commission decision and recommendations', { when: ['priorVisit', 'Yes'] }),
  note('history', 'Programme history', 'Describe how the programme developed.', below(343)),
])
add(34, 'B · 5.1–5.4', 'Programme administration', [
  file('departmentChart', 'Programme organogram'),
  ...[
    [
      'participation',
      'Participation in administration',
      'Explain how staff contribute to administration and decisions.',
    ],
    ['training', 'Staff development', 'Describe the policy and how the department applies it.'],
    ['promotion', 'Promotion', 'Describe staff promotion arrangements.'],
    ['grievances', 'Grievances', 'Explain the handling of academic grievances.'],
    ['advising', 'Advising', 'Explain how students obtain academic advice.'],
    [
      'assessment',
      'Examinations',
      'Cover question setting, conduct, evaluation, internal and external moderation and release of results.',
    ],
    [
      'atmosphere',
      'Academic standards',
      'Describe policy and practice supporting the academic environment.',
    ],
  ].map(([id, title, help]) => note(id, title, help, { continuation: true })),
])
add(
  35,
  'B · 6.0–6.3',
  'Academic content',
  [
    file('prospectus', 'Complete current prospectus', { source: ['curriculum'] }),
    { ...programme, box: b(255, 137, 289, 20) },
    note('objectives', 'Programme philosophy and objectives', 'Use the approved prospectus.', {
      box: b(108, 204, 429, 266),
      source: ['curriculum'],
    }),
    note('entry', 'Programme admission requirements', 'Include all applicable entry routes.', {
      box: b(108, 494, 429, 217),
      source: ['curriculum'],
    }),
  ],
  [55, 55, 510, 676],
)
add(
  36,
  'B · 6.4–6.5',
  'Programme structure',
  [
    note(
      'structure',
      'Programme structure',
      'Describe period of study, industrial training, visits, projects and graduation requirements.',
      { box: b(108, 147, 429, 261), source: ['curriculum'] },
    ),
    note(
      'syllabus',
      'Course structure and CCMAS compliance',
      'Account for each course, its specifications and syllabus. State the level of compliance.',
      { box: b(108, 493, 429, 230), source: ['curriculum'] },
    ),
  ],
  [55, 66, 509, 669],
)
add(
  37,
  'B · Table 6a, 6.6',
  'Course outline and projects',
  [
    table('courses', 'Course outline', ['Code', 'Course title', number('Credits'), 'Status'], {
      by: [0],
      source: ['curriculum'],
      totals: [2],
      help: 'Include every taught course in the approved current curriculum.',
      grid: grid([72, 106, 188, 375, 457, 553], lines(138, 17.7, 3), 'printed'),
    }),
    table(
      'projects',
      'Degree projects',
      ['Student', 'Registration number', 'Project title', year()],
      {
        na: true,
        by: [1, 3],
        source: ['ug-8'],
        help: 'Include the last three years where projects were undertaken.',
        grid: grid([114, 150, 233, 334, 464, 553], lines(317.5, 14.26, 27), 'new'),
      },
    ),
  ],
  [50, 51, 525, 670],
)
function appraisal(id: string, title: string, labels: string[], x: number[], y: number[]) {
  return table(id, title, ['Indicator', select('Rating', ['A', 'B', 'C', 'D', 'E'])], {
    labels,
    by: [0],
    help: 'Rate each indicator from A (excellent) to E (poor).',
    grid: grid(x, y, undefined, [1, 1, 1, 1, 1]),
  })
}
add(38, 'B · Table 6b', 'Examination standards', [
  appraisal(
    'examRatings',
    'Examination appraisal',
    [
      'Syllabus coverage',
      'Quality of student answers',
      'Practical work, continuous assessment and projects',
      'Readiness for the expected level of work',
      'External moderation',
    ],
    [451, 476, 498, 520, 542, 564],
    [161, 192, 222, 252, 283, 313],
  ),
])
const groupings = select('Grouping', ['General studies', 'Core', 'Elective'])
const hours = [number('Lecture'), number('Tutorial'), number('Practical')]
add(39, 'B · Table 6c', 'Student workload', [
  table(
    'workload',
    'Student contact hours by semester',
    [
      'Semester',
      groupings,
      'Course code',
      'Level',
      'Course title',
      col('Prerequisite', 'text', true),
      ...hours,
      calc('Weekly load', 'sum', [6, 7, 8], 'Lecture, tutorial and practical hours per week'),
    ],
    {
      continuation: true,
      by: [0, 2, 3],
      depends: ['courses'],
      grid: grid([248, 311, 410, 495, 552, 612, 670, 733], [188, 263, 353, 443], undefined, [
        [2, 3, 0],
        4,
        5,
        6,
        7,
        8,
        9,
      ]),
      source: ['timetable'],
    },
  ),
])
const designations = [
  'Professor',
  'Reader or associate professor',
  'Senior or chief lecturer',
  'Lecturer I or principal lecturer',
  'Lecturer II',
  'Assistant lecturer',
  'Graduate assistant',
]
add(40, 'B · Table 7a', 'Teaching staff turnover', [
  table(
    'turnover',
    'Academic payroll and departures',
    [
      'Rank',
      count('On payroll'),
      col('Salary scale and step', 'text', true),
      count('Departures'),
      col('Reasons', 'text', true),
    ],
    {
      labels: designations,
      by: [0],
      totals: [1, 3],
      help: 'Count resignations and dismissals in the preceding five years.',
      grid: grid(
        [270, 373, 458, 592, 724],
        [200, 230, 261, 306, 329, 352, 382, 413],
        undefined,
        [1, 2, 3, 4],
      ),
    },
  ),
])
add(
  41,
  'B · Table 7b',
  'Teaching staff',
  [
    table(
      'teaching',
      'Teaching staff list',
      [
        'Name',
        'Gender',
        'Rank',
        select('Tenure', ['FT', 'PT', 'Adjunct']),
        col('Parent department or university', 'text', true),
        'Qualifications',
        'Specialisation',
        year('Year employed'),
      ],
      {
        source: ['staff'],
        help: 'Use the department-approved list for this period. Record the parent unit for adjuncts and visitors.',
        grid: grid(
          [66, 96, 143, 201, 243, 274, 307, 368, 460, 564, 666, 774],
          lines(249.6, 15.44, 10),
          'printed',
          [0, 1, 2, 3, 3, 3, 4, 5, 6, 7],
        ),
      },
    ),
  ],
  [35, 21, 754, 490],
)
add(42, 'B · Table 7c', 'Teaching staff profiles', [
  table(
    'teachingData',
    'Personal data and teaching load',
    [
      'Name',
      'Rank and salary scale',
      col('First appointment', 'date'),
      select('Status', ['FT', 'PT']),
      'Qualifications, dates and specialisation',
      col('Professional membership', 'text', true),
      count('Publications'),
      'Dated experience, posts and employers',
      'Courses taught',
      number('Lecture hours'),
      number('Laboratory or clinical hours'),
      col('Other responsibilities', 'text', true),
      calc(
        'Lecture equivalents',
        'load',
        [9, 10],
        'One lecture hour for three laboratory or clinical hours',
      ),
    ],
    {
      depends: ['teaching', 'courses'],
      source: ['staff'],
      continuation: true,
      grid: grid(
        [98, 126, 185, 291, 326, 440, 562, 610, 695, 773],
        [260, 312, 364, 416, 468],
        'printed',
        [0, [1, 2], 3, [4, 5, 6], 7, 8, 12, 11],
      ),
    },
  ),
])
const training = (id: string, title: string, start: number, n: number) =>
  table(
    id,
    title,
    [
      'Name',
      'Gender',
      col('Academic programme', 'text', true),
      col('Seminar or conference', 'text', true),
      col('Workshop', 'text', true),
      'Year and duration',
    ],
    {
      help: 'Cover the previous three years. Use one row for each activity.',
      na: true,
      source: ['ug-17'],
      grid: grid(
        [81, 112, id === 'academicTraining' ? 202 : 225, 287, 358, 496, 619, 746],
        lines(start, 15.44, n),
        'printed',
      ),
    },
  )
add(43, 'B · Table 7d', 'Teaching staff development', [
  training('academicTraining', 'Development activities', 194.5, 9),
])
add(44, 'B · Staff tables 8a and 8b', 'Technical and administrative staff', [
  table(
    'technical',
    'Technical staff',
    [
      'Name',
      'Gender',
      'Workspace',
      'Rank or designation',
      col('First appointment', 'date'),
      'Qualifications and dates',
      col('Professional membership', 'text', true),
      'Duties and teaching',
    ],
    {
      na: true,
      source: ['ug-15'],
      continuation: true,
      grid: grid([63, 98, 182, 239, 310, 421, 522, 593], [237, 268, 283, 298], 'printed', [
        0,
        1,
        2,
        [3, 4],
        [5, 6],
        7,
      ]),
    },
  ),
  table(
    'administrative',
    'Administrative staff',
    [
      'Name',
      'Gender',
      'Rank and salary scale',
      col('First appointment', 'date'),
      'Qualifications and dates',
      'Post-qualification experience',
      col('Remarks', 'text', true),
    ],
    {
      na: true,
      source: ['ug-15'],
      continuation: true,
      grid: grid([44, 80, 164, 221, 326, 408, 506, 568], [535, 566, 596, 626], 'printed', [
        0,
        1,
        [2, 3],
        4,
        5,
        6,
      ]),
    },
  ),
])
add(45, 'B · Table 7d (non-teaching)', 'Non-teaching staff development', [
  training('technicalTraining', 'Technical staff', 224.3, 5),
  training('adminTraining', 'Administrative staff', 363.4, 5),
])
add(46, 'B · Table 7e', 'Staff workload', [
  table(
    'staffWorkload',
    'Staff contact hours by semester',
    [
      'Semester',
      'Staff',
      groupings,
      'Course code',
      'Level',
      count('Students'),
      'Course title',
      col('Prerequisite', 'text', true),
      ...hours,
      calc('Weekly hours', 'sum', [8, 9, 10], 'Lecture, tutorial and practical hours per week'),
    ],
    {
      depends: ['teaching', 'courses'],
      by: [0, 1, 3, 4],
      grid: grid(
        [63, 137, 234, 297, 396, 477, 531, 585, 650, 738],
        [202, 232, 262, 293],
        undefined,
        [[2, 0], [3, 4], 5, 6, 7, 8, 9, 10, 11],
      ),
      source: ['timetable'],
      continuation: true,
    },
  ),
])
add(47, 'B · 7f', 'Staff appraisal', [
  appraisal(
    'staffRatings',
    'Academic staff',
    [
      'Numbers',
      'Qualifications and experience',
      'Lecturer effectiveness',
      'Professional achievements',
      'External moderation',
    ],
    [465, 490, 512, 534, 556, 578],
    [176, 206, 252, 282, 312, 343],
  ),
  table(
    'staffRatio',
    'Average students per staff member',
    [
      count('Students'),
      count('Staff'),
      calc('Ratio', 'divide', [0, 1], 'Students per member of staff'),
    ],
    { continuation: true, max: 1 },
  ),
])

const facilities = [
  'Lecture rooms',
  'Lecture theatres',
  'Assembly or exam halls',
  'Laboratories',
  'Workshops',
  'Studios',
  'Library',
  'Office accommodation',
  'Other',
]
add(48, 'B · Facilities table 8a', 'Buildings and expansion', [
  table(
    'facilities',
    'Facilities and planned expansion',
    [
      'Facility',
      count('Available'),
      number('Average area', true),
      count('Capacity per room', true),
      count('Shared'),
      count('Additional'),
      year('Start', true),
      year('Finish', true),
      calc('After expansion', 'sum', [1, 5], 'Available plus additional facilities'),
    ],
    {
      labels: facilities,
      by: [0],
      grid: grid(
        [182, 243, 316, 398, 475, 528, 592, 659, 756],
        lines(308, 22.9, 9),
        undefined,
        [1, 2, 3, 4, 5, 6, 7, 8],
      ),
    },
  ),
  q('otherFacilities', 'Other facility types', 'text', { continuation: true, na: true }),
])
add(49, 'B · 8.1, facilities table 8b', 'Laboratories and equipment', [
  note(
    'laboratories',
    'Teaching spaces and ownership',
    'Explain ownership and sharing of laboratories, studios, clinics, workshops and other resource rooms.',
    { na: true, continuation: true },
  ),
  table(
    'equipment',
    'Equipment in usable condition',
    [
      'Teaching space',
      'Item',
      col('Manufacturer serial number', 'text', true),
      count('Usable units'),
      col('Remark', 'text', true),
    ],
    { na: true, grid: grid([65, 99, 225, 352, 525, 648, 704], [192, 300, 409], 'printed') },
  ),
  q('externalLabs', 'Uses laboratories at another institution?', 'choice', {
    choices: yn,
    continuation: true,
  }),
  file('agreements', 'Signed laboratory agreements', { when: ['externalLabs', 'Yes'] }),
])
add(50, 'B · 8.2, Table 8c', 'Office accommodation', [
  note(
    'officePolicy',
    'Provision for staff',
    'Describe the size, furnishings and sharing of staff offices.',
    { continuation: true },
  ),
  table(
    'offices',
    'Staff offices',
    [
      'Staff',
      'Room number',
      'Dimensions',
      'Furniture',
      count('Sharing'),
      col('Remark', 'text', true),
    ],
    {
      grid: grid(
        [73, 105, 217, 313, 407, 496, 641, 750],
        [208, 224, 239, 255, 270, 301, 317, 332, 348, 363, 378, 394, 409, 425, 440, 456],
        'printed',
      ),
    },
  ),
])
add(51, 'B · 8.4', 'Appraisal of facilities', [
  appraisal(
    'facilityRatings',
    'Quality and quantity for current and projected enrolment',
    ['Classrooms', 'Offices', 'Skill development spaces', 'Furniture', 'Equipment'],
    [465, 490, 512, 534, 556, 578],
    [192, 207, 223, 238, 254, 269],
  ),
])
const holding = (id: string, name: string, start: number) =>
  table(id, name, ['Title', 'Author', 'Currency', count('Quantity')], {
    totals: [3],
    help: 'Include central and departmental holdings. Record currency as indicated in the inventory.',
    grid: grid([62, 106, 301, 441, 580, 720], lines(start, 15.45, 3), 'printed'),
  })
add(52, 'B · Tables 9a and 9b', 'Library resources', [
  { ...programme, box: b(217, 134, 497, 27) },
  holding('books', 'Books', 179.5),
  holding('journals', 'Journals', 272),
  table(
    'digital',
    'Electronic resources',
    ['Database', 'Service provider', number('Mbps'), 'Coverage'],
    {
      grid: grid([62, 106, 301, 441, 580, 720], lines(410, 15.44, 3), 'printed'),
      help: 'Keep subscription evidence available for the visit.',
    },
  ),
])
const recurrent = [
  'University allocation',
  'Consultancy',
  'Public support',
  'Seminar fees',
  'Tuition',
  'Other',
]
const costs = [
  'Salaries',
  'Staff development',
  'Library',
  'Laboratory equipment',
  'Studio equipment',
  'Furniture',
  'Maintenance',
  'Supplies',
  'Vehicle maintenance',
  'Utilities',
  'Research',
  'Other',
]
const spending = (id: string, title: string, labels: string[], count: number) =>
  table(
    id,
    title,
    [
      col('Academic year', 'session'),
      'Category',
      amount('Provision'),
      amount('Expenditure'),
      col('Other details', 'text', true),
    ],
    {
      periods: { ...threeYears, count, each: labels.length },
      by: [0, 1],
      labels,
      max: count * labels.length,
      totals: [2, 3],
      continuation: true,
      help: 'Use the preceding ' + count + ' years and identify any other costs.',
    },
  )
add(53, 'B · Table 10a', 'Recurrent finances', [
  table(
    'income',
    'Sources of funds',
    [
      col('Academic year', 'session'),
      'Source',
      amount('Amount'),
      col('Other details', 'text', true),
    ],
    {
      periods: { ...threeYears, each: 6 },
      max: 18,
      by: [0, 1],
      labels: recurrent,
      totals: [2],
      continuation: true,
    },
  ),
  spending('expenses', 'Recurrent expenditure', costs, 3),
])
add(54, 'B · Table 10b', 'Capital expenditure', [
  spending(
    'capital',
    'Capital funds',
    ['Classrooms and theatres', 'Labs, workshops and studios', 'Machinery and equipment', 'Other'],
    4,
  ),
])
add(55, 'B · 10.1–11.2', 'Assets, liabilities and research', [
  note(
    'assets',
    'Assets',
    'Detail internally generated revenue, investments, properties and allocated buildings.',
    { continuation: true },
  ),
  note('liabilities', 'Liabilities', 'State current financial obligations.', {
    na: true,
    continuation: true,
  }),
  note('appraisal', 'Operating funds', 'Evaluate the adequacy of funding for recurrent expenses.', {
    continuation: true,
  }),
  table(
    'perStudent',
    'Annual expenditure per student',
    [
      col('Academic year', 'session'),
      amount('Annual spend'),
      count('Students'),
      calc('Per student', 'divide', [1, 2], 'Annual expenditure divided by students'),
    ],
    { by: [0], depends: ['expenses'], continuation: true },
  ),
  file('policy', 'Institutional research policy'),
  table('committee', 'Research implementation committee', ['Name', 'Rank'], { continuation: true }),
  table(
    'collaborations',
    'Multidisciplinary research and community service',
    [
      'Research title',
      'Partners',
      select('Scope', ['Local', 'International']),
      'Impact on host community',
      year(),
      col('Remark', 'text', true),
    ],
    {
      help: 'Include at least one research or educational project serving the community.',
      grid: grid([36, 69, 147, 278, 385, 468, 516, 587], [671, 686, 702, 717], 'printed'),
      source: ['ug-19'],
    },
  ),
])
add(56, 'B · 11.3–11.5', 'Grants, linkages and publications', [
  table(
    'grants',
    'Research funding and grants',
    [
      'Project',
      select('Sponsorship', ['Internal', 'External']),
      'Funding source',
      amount('Cost'),
      year(),
      col('Remark', 'text', true),
    ],
    {
      na: true,
      totals: [3],
      grid: grid([36, 73, 186, 277, 367, 476, 518, 576], [174, 189, 205, 220], 'printed'),
    },
  ),
  table(
    'linkages',
    'Cooperation in the past three years',
    ['Title', 'Partner', year('Started'), col('Remark', 'text', true)],
    {
      grid: grid([51, 87, 210, 384, 504, 570], [370, 385, 401, 416], 'printed'),
      source: ['ug-19'],
    },
  ),
  table(
    'publications',
    'Academic publications in the past three years',
    ['Title', 'Journal type', 'Rating', col('Remark', 'text', true)],
    { grid: grid([58, 95, 210, 358, 476, 547], [535, 551, 566, 582], 'printed') },
  ),
])
add(57, 'B · 11.6', 'Community engagement', [
  table(
    'community',
    'Community projects in the past three years',
    ['Project', 'Impact', year('Started'), col('Remark', 'text', true)],
    { grid: grid([58, 95, 260, 390, 512, 587], lines(174, 30.38, 10), 'printed') },
  ),
])
add(58, 'B · Employer rating, Table 10', 'Employer ratings', [
  table(
    'employers',
    'Graduate ratings',
    [
      year('Graduation'),
      'Graduate',
      'Employer or university',
      'Appointment',
      'Employer’s assessment',
    ],
    {
      na: true,
      periods: { ...threeYears, each: 10 },
      by: [0, 1],
      depends: ['programme'],
      help: 'Record at least ten graduates for each of the three preceding years. A documented exception is needed if this cannot apply.',
      grid: grid(
        [72, 108, 184, 256, 333, 415, 500, 576],
        lines(312, 30.4, 7),
        'printed',
        [0, 1, -1, 2, 3, 4],
      ),
    },
  ),
])
// Coordinates are PDF points from the upper left, between the printed Rank and Date rows.
export const certification = { page: 59, left: 124, top: 148, right: 574, bottom: 186 } as const
add(
  certification.page,
  'B · Certification',
  'Certification',
  [
    q('signatory', 'Name of officer completing the form', 'text', { box: b(72, 91, 504, 26) }),
    q('rank', 'Rank', 'text', { box: b(112, 128, 462, 19) }),
    { ...date, box: b(110, 187, 212, 20) },
  ],
  [45, 40, 547, 211],
)

const original = nuc.sources.find((s) => s.id === 'ssf')
if (!original?.sha || !original.url) throw new Error('Missing undergraduate form authority')
export const ssf: Template = {
  id: nuc.id,
  revision: 1,
  code: 'NUC/SSF/UG',
  title: 'Self-Study Form',
  issuer: nuc.issuer,
  sheets,
  official: { url: original.url, sha: original.sha, type: 'pdf', pages: 60 },
}
