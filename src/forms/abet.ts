import { abetEditions } from '../standards/abet'
import {
  byFormula as calc,
  col,
  attachment as file,
  narrative,
  type Question,
  q,
  type Sheet,
  select,
  type Template,
  table,
} from './schema'

const count = (title: string, na = false) => col(title, 'count', na)
const number = (title: string, na = false) => col(title, 'number', na)
const optional = (title: string) => col(title, 'text', true)
const percent = (title: string) => col(title, 'percent')
const role = select('Appointment', ['FT', 'PT'])
const programme = q('programme', 'Programme name', 'text', {
  source: ['register'],
  help: 'Match the official English name on the request for evaluation, publications and transcripts.',
})
const institution = q('university', 'Institution', 'text', { source: ['register'] })
const description = (
  id: string,
  title: string,
  help: string,
  source: string,
  na = false,
  depends?: string[],
) => narrative(id, title, help, { source: [source], na, depends })
const academicYear = col('Academic year', 'session')

function questionnaire(eng: boolean): Template {
  const edition = abetEditions.find((e) => e.id === 'abet-' + (eng ? 'eac' : 'cac') + '-2027')
  const source = edition?.sources.find((s) => s.id === 'questionnaire')
  if (!edition || !source?.url || !source.sha) throw new Error('Missing questionnaire authority')
  const sheets: Sheet[] = []
  function section(
    id: string,
    page: number,
    title: string,
    clause: string,
    cac: [number, number],
    eac: [number, number],
    fields: Question[],
    landscape = false,
  ) {
    sheets.push({ id, page, title, clause, paragraphs: eng ? eac : cac, fields, landscape })
  }
  const register = (id: string, title: string, help: string, na = false) =>
    description(id, title, help, 'register', na)
  const students = (id: string, title: string, help: string, na = false) =>
    description(id, title, help, 'students', na)
  const curriculum = (id: string, title: string, help: string, na = false) =>
    description(id, title, help, 'curriculum', na)
  const faculty = (id: string, title: string, help: string) =>
    description(id, title, help, 'faculty')
  const facilities = (id: string, title: string, help: string) =>
    description(id, title, help, 'facilities')
  const support = (id: string, title: string, help: string) =>
    description(id, title, help, 'support')
  section(
    'cover',
    6,
    'Cover',
    'Self-Study Report',
    [95, 124],
    [98, 127],
    [
      programme,
      institution,
      q('location', 'Campus or location', 'text', { source: ['register'] }),
      q('reportDate', 'Report date', 'date', { source: ['approval'] }),
    ],
  )
  section(
    'background',
    7,
    'Background information',
    'Background A–G',
    [125, 148],
    [128, 150],
    [
      table(
        'contact',
        'Primary contact',
        ['Name', 'Postal address', 'Telephone', ...(eng ? [optional('Fax')] : []), 'Email'],
        { max: 1, source: ['register'] },
      ),
      q('began', 'First year of delivery', 'year', { source: ['register'] }),
      q('initial', 'Initial accreditation?', 'choice', {
        choices: ['Yes', 'No'],
        source: ['register'],
      }),
      q('priorReview', 'Last general review', 'date', {
        when: ['initial', 'No'],
        source: ['register'],
      }),
      register(
        'history',
        'Programme history',
        'Summarise the major changes since implementation or the last general review.',
      ),
      register('options', 'Options and concentrations', 'Identify each path to graduation.', true),
      register(
        'delivery',
        'Delivery modes',
        'Include all schedules, instructional modes and remote offerings.',
      ),
      register('locations', 'Locations', 'Identify all teaching sites and partnerships.'),
      register(
        'publication',
        'Public disclosures',
        'List publication locations and public addresses for objectives and outcomes. Addresses are printed as text.',
      ),
      {
        ...register(
          'priorAction',
          'Earlier findings and actions',
          'Reference the last Final Statement and effective dates of any corrective actions.',
        ),
        when: ['initial', 'No'],
      },
    ],
  )
  section(
    'students',
    eng ? 9 : 8,
    'Students',
    'Criterion 1',
    [151, 188],
    [151, 178],
    [
      students(
        'admissions',
        'Admissions',
        'Explain entry requirements and how applications are decided.',
      ),
      students(
        'progress',
        'Progress and evaluation',
        'Describe how academic progress, prerequisites and exceptions are checked and documented.',
      ),
      students(
        'transfer',
        'Transfers',
        'Address transfer admissions, recognition of credit and required articulation arrangements.',
      ),
      students(
        'advice',
        'Academic and career advising',
        'Identify advisers, their responsibilities and frequency of support.',
      ),
      students(
        'recognition',
        'Credit for other work',
        'Describe alternative forms of credit and the approval process.',
        true,
      ),
      q('award', 'Degree awarded', 'text', { source: ['register', 'students'] }),
      students(
        'graduation',
        'Graduation',
        'Explain how completion, permitted deviations and degree audits are documented.',
      ),
      students(
        'transcriptProcedure',
        'Records of completion',
        'Describe designations and the agreed process for transcripts and audits. Exclude individual records from this report.',
      ),
      file('policies', 'Applicable written student policies', { source: ['students'], na: true }),
    ],
  )
  section(
    'objectives',
    eng ? 11 : 10,
    'Programme educational objectives',
    'Criterion 2',
    [189, 213],
    [179, 197],
    [
      description(
        'mission',
        'Institutional mission',
        'Use the current published mission.',
        'objectives',
      ),
      table('objectives', 'Educational objectives', ['ID', 'Objective', 'Public location'], {
        by: [0],
        source: ['objectives'],
      }),
      description(
        'alignment',
        'Alignment with the mission',
        'Explain the relationship between each objective and the mission.',
        'objectives',
        false,
        ['objectives', 'mission'],
      ),
      table(
        'constituencies',
        'Constituencies',
        ['Group', 'Need', 'How the objectives address it'],
        { source: ['objectives'], depends: ['objectives'] },
      ),
      description(
        'periodicReview',
        'Periodic review',
        'Explain the recurring process, participation of each group and how decisions are recorded.',
        'objectives',
      ),
    ],
  )
  section(
    'outcomes',
    eng ? 12 : 11,
    'Student outcomes',
    'Criterion 3',
    [214, 227],
    [198, 204],
    [
      table(
        'outcomes',
        'Student outcomes',
        ['Local ID', 'Outcome', 'ABET mapping', 'Assessment source and cohort'],
        {
          by: [0],
          source: ['outcomes'],
          help:
            'Map all ' +
            (eng ? 'seven' : 'five') +
            ' general outcomes, including any local equivalents. Add discipline and other outcomes. Separate several outcome numbers with commas.',
        },
      ),
      description(
        'publicOutcomes',
        'Publication',
        'Identify the exact public sources of student outcomes.',
        'outcomes',
      ),
      ...(eng
        ? [
            description(
              'linkObjectives',
              'Relationship to programme objectives',
              'Describe how these outcomes prepare graduates to achieve each objective.',
              'outcomes',
              false,
              ['objectives', 'outcomes'],
            ),
          ]
        : []),
    ],
  )
  section(
    'improvement',
    eng ? 13 : 12,
    'Continuous improvement',
    'Criterion 4',
    [228, 250],
    [205, 226],
    [
      table(
        'evaluation',
        'Outcome assessment',
        [
          'Outcome ID',
          'Population',
          'Measures and method',
          'Frequency',
          'Target',
          'Results and analysis',
          'Where records are maintained',
        ],
        {
          depends: ['outcomes'],
          source: ['improvement'],
          help: eng
            ? 'Include the required factors and contexts of outcomes 2 and 4.'
            : 'Separate results for the programme under review and identify where the assessment process is documented.',
        },
      ),
      table(
        'measures',
        'Measurements and actions',
        [
          'Outcome ID',
          'Initial period',
          count('Initially attained'),
          count('Initial cohort'),
          percent('Target'),
          'Action or decision',
          'Follow-up period or plan',
          count('Later attained', true),
          count('Later cohort', true),
          calc(
            'Initial rate',
            'percentage',
            [2, 3],
            'Initial count divided by initial cohort × 100',
          ),
          calc('Follow-up rate', 'percentage', [7, 8], 'Later count divided by later cohort × 100'),
          calc(
            'Change in percentage points',
            'difference',
            [10, 9],
            'Follow-up rate minus initial rate',
          ),
        ],
        {
          by: [0, 1],
          depends: ['evaluation'],
          na: true,
          source: ['improvement'],
          help: 'Cite each measurement and the action taken. For an outstanding measurement, enter the plan and use N/A for both later counts.',
        },
      ),
      description(
        'improvement',
        'Use of results',
        'Explain the decision, documented change, follow-up and limitations. A change in the rate alone cannot establish causation. Document future plans with their rationale.',
        'improvement',
        false,
        ['measures', 'evaluation'],
      ),
      description(
        'instruments',
        'Assessment materials',
        'Identify instruments and decision records available for the visiting team.',
        'improvement',
      ),
    ],
  )
  section(
    'curriculum',
    eng ? 15 : 13,
    'Curriculum',
    'Criterion 5',
    [251, 267],
    [227, 247],
    [
      q('terms', 'Teaching calendar', 'choice', {
        choices: ['Semesters', 'Quarters', 'Other'],
        source: ['curriculum'],
      }),
      curriculum(
        'alignmentCurriculum',
        'Objectives and curriculum',
        'Explain the curriculum’s relationship to the educational objectives.',
      ),
      curriculum(
        'prerequisites',
        'Course sequence',
        'Explain prerequisite paths and relationships to the outcomes.',
      ),
      file('sequenceChart', 'Prerequisite chart or worksheet', { source: ['curriculum'] }),
      curriculum(
        'coverage',
        'Coverage of required subject areas',
        'List the courses used for each area and show breadth, depth, credit equivalence and elective options.',
      ),
      ...(eng
        ? [
            curriculum(
              'broadEducation',
              'Broad education',
              'Explain its relationship to the technical curriculum and objectives.',
            ),
            description(
              'design',
              'Culminating engineering design',
              'Explain how earlier learning, engineering standards and multiple constraints are integrated into design.',
              'design',
            ),
            table(
              'designTitles',
              'Major design projects',
              [academicYear, 'Team identifier', 'Project title'],
              {
                by: [0, 1, 2],
                help: 'Cover all projects for the most recent graduating class and any additional retroactive years.',
                source: ['design'],
              },
            ),
          ]
        : [
            description(
              'project',
              'Comprehensive computing experience',
              'Explain how the experience integrates prior advanced learning and professional dispositions.',
              'project',
            ),
          ]),
      curriculum(
        'cooperative',
        'Cooperative education',
        'Describe academic content and evaluation by faculty where credit is awarded.',
        true,
      ),
      curriculum(
        'available',
        'Materials for evaluation',
        'Identify the evidence available before and during the visit.',
      ),
    ],
  )

  const hours = eng
    ? ['Mathematics and basic science', 'Engineering topics', 'Other']
    : ['Mathematics', 'Sciences', 'Computing', 'General education', 'Other']
  const indices = hours.map((_, i) => i + 5)
  const stat = eng ? 'Maximum' : 'Average'
  section(
    'plan',
    eng ? 16 : 14,
    'Curriculum table',
    'Table 5-1',
    [269, 275],
    [248, 257],
    [
      programme,
      table(
        'plan',
        'Curriculum by graduation path',
        [
          'Path',
          'Year and term',
          'Course code',
          'Title',
          select('Status', ['R', 'E', 'SE']),
          ...hours.map((x) => number(x)),
          eng
            ? select('Significant design', ['Yes', 'No'])
            : { ...select('Computing level', ['F', 'A']), na: true },
          'First offering',
          number(stat + ' 1'),
          optional('Second offering'),
          number(stat + ' 2', true),
          optional('Maximum by component or option'),
          calc(
            'Total semester hours',
            'sum',
            indices,
            'Sum of subject allocations in semester hours',
          ),
        ],
        {
          by: [0, 2],
          totals: [...indices, indices.length + 11],
          depends: ['terms'],
          help: 'Use the entire approved map, one path per schedule. Enter each credit once. Use R for required, E for elective or SE for selected elective. Include the two most recent offerings and component maximums.',
          source: eng ? ['math-science', 'engineering-hours'] : ['computing-hours'],
        },
      ),
    ],
    true,
  )
  section(
    'faculty',
    eng ? 17 : 15,
    'Faculty',
    'Criterion 6',
    [276, 301],
    [258, 275],
    [
      faculty(
        'composition',
        'Qualifications and coverage',
        'Assess size, composition, qualifications and experience against all programme and curriculum requirements.',
      ),
      faculty(
        'expectations',
        'Workload expectations',
        'Explain assignments, distribution and expected commitments during the report year.',
      ),
      faculty(
        'facultySize',
        'Capacity and involvement',
        'Assess oversight, interaction with students, advising, continuity, service and industry engagement.',
      ),
      faculty(
        'facultyDevelopment',
        'Professional development',
        'Describe activities for every faculty member.',
      ),
      faculty(
        'facultyRole',
        'Authority and responsibility',
        'Describe faculty decisions on courses, objectives, outcomes, assessment and improvement.',
      ),
    ],
  )
  const activity = eng
    ? []
    : [
        'Professional organisations',
        'Development',
        'Industry work',
        'Contributions',
        'Other activity',
      ].map((name) => ({ ...select(name, ['H', 'M', 'L']), na: true }))
  section(
    'qualifications',
    eng ? 18 : 16,
    'Faculty qualifications',
    'Table 6-1',
    [302, 315],
    [276, 285],
    [
      programme,
      table(
        'qualifications',
        'Qualifications and experience',
        [
          'Name',
          'Highest degree, field and year',
          select('Rank', ['P', 'ASC', 'AST', 'I', 'A', 'O']),
          select('Type', eng ? ['T', 'TT', 'OA'] : ['T', 'TT', 'NTT']),
          role,
          number('Practice years'),
          number('Teaching years'),
          number('Years here'),
          optional('Registration or certification'),
          ...activity,
          optional('Other appointment details'),
        ],
        {
          by: [0],
          source: ['faculty'],
          help:
            'Use the commission’s rank and appointment codes. Specify other appointments.' +
            (eng ? '' : ' Average activity levels over the previous three years.'),
        },
      ),
      ...(eng
        ? []
        : [
            table(
              'competence',
              'Competence and currency',
              ['Name', 'Relevant factors and current contributions'],
              { by: [0], source: ['faculty'], depends: ['qualifications'] },
            ),
          ]),
    ],
    true,
  )
  section(
    'workload',
    eng ? 19 : 18,
    'Faculty workload',
    'Table 6-2',
    [316, 322],
    [286, 294],
    [
      programme,
      table(
        'assignments',
        'Workload summary',
        [
          'Name',
          role,
          eng ? 'Course, title, hours, term and year' : 'Course, hours, term and year',
          ...(eng
            ? []
            : [
                percent('Teaching'),
                percent('Research'),
                percent('Other'),
                percent('Time on programme'),
                optional('Other details'),
              ]),
        ],
        {
          by: [0],
          source: ['faculty'],
          depends: ['qualifications'],
          help: eng
            ? 'Include each faculty member and every class taught.'
            : 'Distribute programme activity over teaching, research and other work. Total each row to 100%.',
        },
      ),
    ],
    true,
  )
  section(
    'facilities',
    eng ? 20 : 19,
    'Facilities',
    'Criterion 7',
    [323, 377],
    [295, 315],
    [
      facilities(
        'offices',
        'Offices',
        'Describe equipment and support for teaching, administration and assistants at each site.',
      ),
      facilities(
        'classrooms',
        'Classrooms',
        'Describe teaching spaces, equipment and how they support learning.',
      ),
      facilities(
        'labs',
        'Laboratories',
        'Include hardware, software, equipment, shared facilities, availability and access hours.',
      ),
      facilities(
        'computing',
        'Computing resources',
        'Account for other resources, storage, networking and access.',
      ),
      facilities(
        'guidance',
        'Guidance',
        'Explain student guidance for safe and effective use of facilities.',
      ),
      facilities(
        'maintenance',
        'Maintenance and upgrades',
        'Describe responsibility, practice and processes for renewal.',
      ),
      facilities(
        'library',
        'Library services',
        'Assess collections, access and service for faculty and students.',
      ),
      ...(eng
        ? []
        : [
            facilities(
              'safety',
              'Overall safety',
              'Show how the programme verifies safe use of facilities and equipment.',
            ),
          ]),
    ],
  )
  section(
    'support',
    eng ? 22 : 21,
    'Institutional support',
    'Criterion 8',
    [378, 404],
    [316, 342],
    [
      support(
        'leadership',
        'Leadership',
        'Assess decision making, quality oversight and continuity.',
      ),
      support(
        'budget',
        'Budget and financial continuity',
        'Describe budget decisions, recurrent resources and temporary funds.',
      ),
      support(
        'teachingSupport',
        'Teaching support',
        'Identify resources, assistants, grading and workshops.',
      ),
      support(
        'infrastructure',
        'Infrastructure and adequacy',
        'Describe provision for upgrades and assess the resources for achieving student outcomes.',
      ),
      support(
        'staffing',
        'Staff and services',
        'Assess the staff, institutional services, training and retention.',
      ),
      support(
        'recruitment',
        'Faculty hiring and retention',
        'Describe how faculty are recruited and retained.',
      ),
      support(
        'development',
        'Development support',
        'Assess planning and resources for training, leave and professional activities.',
      ),
      support(
        'environment',
        'Respectful environment',
        'Describe practices promoting a respectful environment for students, staff, faculty and administrators.',
      ),
    ],
  )
  section(
    'discipline',
    eng ? 23 : 22,
    'Programme criteria',
    'Programme-specific criteria',
    [405, 413],
    [343, 347],
    [
      table(
        'discipline',
        'Applicable programme criteria',
        [
          'Discipline',
          'Clause',
          eng ? 'Requirement' : 'Published criterion',
          'Response and references',
          optional('Courses and contributions'),
        ],
        {
          by: [0, 1],
          source: ['discipline'],
          depends: ['plan'],
          na: true,
          help: eng
            ? 'Cover every applicable discipline. Identify the exact report sections or provide the response here.'
            : 'Include the applicable criterion text authorised for this cycle. Identify contributing courses, coverage and where each requirement is demonstrated.',
        },
      ),
    ],
  )
  if (eng)
    section(
      'appm',
      23,
      'Learning environment',
      'APPM',
      [0, 0],
      [348, 358],
      [
        facilities(
          'safety',
          'Instructional safety',
          'Address hazards, maintenance, training, protective equipment and oversight for all learning environments.',
        ),
      ],
    )
  section(
    'syllabi',
    24,
    'Course syllabi',
    'Appendix A',
    [416, 446],
    [359, 389],
    [
      table(
        'syllabi',
        'Course syllabi',
        [
          'Course code',
          'Contact hours',
          'Instructors or coordinators',
          'Instructional materials',
          'Catalogue description',
          optional('Prerequisites or corequisites'),
          'Learning objectives',
          'Topics',
        ],
        {
          by: [0],
          depends: ['plan', 'discipline'],
          source: ['curriculum'],
          help: 'Provide each mathematics, science and discipline-specific syllabus. Names and credits come from Table 5-1. Fit each syllabus within two pages.',
        },
      ),
    ],
  )
  section(
    'vitae',
    25,
    'Faculty vitae',
    'Appendix B',
    [447, 466],
    [390, 411],
    [
      table(
        'vitae',
        'Faculty vitae',
        [
          'Name',
          'Education, field, institution and year',
          'Academic and professional appointments, dates and status',
          optional('Credentials or licences'),
          'Professional development',
          'Contributions to the discipline',
        ],
        {
          by: [0],
          source: ['faculty'],
          depends: ['qualifications'],
          help: 'Cover each faculty member in Table 6-1. Limit each vita to three pages.',
        },
      ),
    ],
  )
  section(
    'equipment',
    26,
    'Equipment',
    'Appendix C',
    [467, 473],
    [412, 418],
    [
      table(
        'equipment',
        'Major instructional equipment',
        ['Site', 'Equipment', 'Instructional use'],
        { source: ['facilities'] },
      ),
    ],
  )
  section(
    'institution',
    27,
    'Institutional summary',
    'Appendix D',
    [474, 503],
    [419, 448],
    [
      institution,
      q('address', 'Institutional address', 'text', { source: ['register'] }),
      q('chief', 'Chief executive and title', 'text', { source: ['support'] }),
      q('signatory', 'Submitting dean or delegate and title', 'text', { source: ['approval'] }),
      table(
        'accreditors',
        'Current accreditations',
        ['Organisation', 'Initial evaluation', 'Last evaluation'],
        { source: ['support'], na: true },
      ),
      support(
        'control',
        'Type of control',
        'Describe institutional ownership and managerial control.',
      ),
      support(
        'educationalUnit',
        'Educational unit',
        'Describe the reporting chain to the chief executive with names and titles.',
      ),
      table('academicUnits', 'Required teaching units', ['Unit', 'Responsible person', 'Title'], {
        source: ['support'],
      }),
      table('otherUnits', 'Non-academic support units', ['Unit', 'Responsible person', 'Title'], {
        source: ['support'],
      }),
      curriculum(
        'creditUnit',
        'Credit definition',
        'State class and laboratory time per credit, calendar and any departures from the normal credit standard.',
      ),
    ],
  )

  section(
    'enrolment',
    28,
    'Enrolment and degrees',
    'Table D-1',
    [504, 514],
    [449, 458],
    [
      programme,
      table(
        'enrolment',
        'Enrolment and awards',
        [
          academicYear,
          select('Status', ['FT', 'PT']),
          ...[
            'Year 1',
            'Year 2',
            'Year 3',
            'Year 4',
            'Year 5',
            'Graduate students',
            'Associate awards',
            'Bachelor awards',
            'Master awards',
            'Doctorates',
          ].map((name) => count(name, true)),
          calc('Undergraduate total', 'sum', [2, 3, 4, 5, 6], 'Sum of undergraduate year groups'),
        ],
        {
          periods: { column: 0, count: 5, each: 2 },
          max: 10,
          by: [0, 1],
          source: ['students'],
          help: 'Use official fall head counts and awards for the year before the visit and the four preceding years. Include full-time and part-time rows.',
        },
      ),
    ],
    true,
  )
  const categories = [
    'Administration',
    'Tenure-track faculty',
    'Other faculty',
    'Student teaching assistants',
    'Technicians and specialists',
    'Office and clerical',
    'Other',
  ]
  section(
    'personnel',
    29,
    'Personnel',
    'Table D-2',
    [515, 525],
    [459, 468],
    [
      programme,
      q('personnelYear', 'Reporting year', 'session', { source: ['support'] }),
      table(
        'personnel',
        'Personnel by role',
        ['Category', number('FT'), number('PT'), number('FTE'), optional('Other details')],
        {
          labels: categories,
          by: [0],
          totals: [1, 2, 3],
          source: ['support'],
          help: 'Use the fall before the visit. Allocate shared appointments proportionally. Count 20 weekly hours per teaching-assistant FTE.',
        },
      ),
    ],
  )
  section(
    'certification',
    30,
    'Attestation and supporting material',
    'Submission',
    [526, 532],
    [469, 477],
    [
      q('usedAI', 'AI used during preparation?', 'choice', {
        choices: ['Yes', 'No'],
        source: ['approval'],
      }),
      {
        ...description(
          'disclosure',
          'AI acknowledgement',
          'Identify the use of AI and qualified human verification. Confirm accuracy and responsibility.',
          'approval',
        ),
        when: ['usedAI', 'Yes'],
      },
      file('catalogue', 'Current institution catalogue in PDF', { source: ['register'] }),
      file('brochures', 'Programme literature in PDF', { source: ['register'] }),
    ],
  )
  return {
    id: edition.id,
    issuer: edition.issuer,
    revision: 1,
    title: 'Self-Study Report',
    code: eng ? 'E002' : 'C002B',
    official: { url: source.url, sha: source.sha, type: 'docx' },
    sheets,
  }
}
export const cac = questionnaire(false)
export const eac = questionnaire(true)
