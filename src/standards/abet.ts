import type { Discipline } from '../shared/directory'
import type { Edition, Rule } from '../shared/standards'

type Criteria = Pick<
  Rule,
  'id' | 'title' | 'clause' | 'method' | 'definition' | 'proof' | 'checks'
> &
  Partial<Rule>
const base = 'https://www.abet.org/accreditation/accreditation-criteria/'
function interpreted(c: Criteria): Rule {
  return {
    source: 'criteria',
    applies: c.disciplines
      ? c.disciplines.join(' or ') + ' · confirm the official award title and equivalent titles.'
      : 'All baccalaureate programmes under this commission.',
    exception: '',
    mapping: c.clause,
    delivery: 'form',
    ...c,
  }
}
function requirement(
  id: string,
  title: string,
  clause: string,
  definition: string,
  proof: string,
  checks: string[],
  method: Rule['method'] = 'document',
  opts: Partial<Rule> = {},
) {
  return interpreted({ id, title, clause, definition, proof, checks, method, ...opts })
}
const general = (eng: boolean) => [
  requirement(
    'register',
    'Award and campus',
    'Background',
    'Reconcile the exact degree, every location, delivery mode, option and change since the prior review against official records.',
    'Catalogue and programme authorisation',
    [
      'Official award and locations',
      'Tracks, modes and changes',
      'Responsible office and prior actions',
    ],
  ),
  requirement(
    'students',
    'Student progression',
    'General criterion 1',
    'Trace advising, transfer decisions, credit recognition, student progress and the release of degrees.',
    'Progression, admissions and graduation audit',
    [
      'Admissions and transfer rules',
      'Student advising and monitoring',
      'Verified graduation requirements',
      'Separately governed transcript process',
    ],
  ),
  requirement(
    'objectives',
    'Educational objectives',
    'General criterion 2',
    'Link published objectives to the mission and constituents. Look for evidence of periodic review with those groups.',
    'Published objectives and consultation minutes',
    ['Programme constituencies', 'Public objectives and mission', 'Review dates and decisions'],
  ),
  requirement(
    'outcomes',
    'Student outcomes',
    'General criterion 3',
    eng
      ? 'Map all seven engineering outcomes and any additional programme outcomes to assessment evidence.'
      : 'Map the five general computing outcomes and each applicable discipline outcome to public commitments and assessments.',
    'Published outcomes and assessment instruments',
    ['All general and programme outcomes', 'Assessment locations', 'Version and applicable cohort'],
    'outcomes',
  ),
  requirement(
    'improvement',
    'Continuous improvement',
    'General criterion 4',
    'Trace outcome measurements through evaluation and actions. Separate the documented decision from any claim about its effect.',
    'Outcome assessment log and intervention evidence',
    [
      'Assessment method and frequency',
      'Initial measurement and interpretation',
      'Documented intervention or decision',
      'Follow-up result or an explicit outstanding measurement',
    ],
    'improvement',
  ),
  requirement(
    'curriculum',
    'Curriculum and course sequence',
    'General criterion 5',
    'Review the entire path to graduation for every track, course prerequisites and breadth beyond technical study.',
    'Degree plan and course inventory',
    [
      'All requirements and options',
      'Sequence and prerequisites',
      'Outcomes and educational objectives',
      'Technical, professional and broader education',
    ],
    'curriculum',
  ),
  requirement(
    'faculty',
    'Faculty coverage and qualifications',
    'General criterion 6',
    'Verify programme staffing, subject coverage, currency, availability, workload and responsibility for improvement.',
    'Faculty roster, workload and résumés',
    [
      'Qualifications and coverage',
      'Full and part-time workloads',
      'Academic authority and development',
    ],
  ),
  requirement(
    'facilities',
    'Facilities and resources',
    'General criterion 7',
    'Check learning facilities, computing, equipment, library resources, student guidance and upkeep.',
    'Laboratory, equipment and support inventory',
    ['Sites and equipment', 'Maintenance and renewal', 'Student guidance and access'],
  ),
  requirement(
    'support',
    'Institutional support',
    'General criterion 8',
    'Check continuity of leadership, resources, staff development and student support in a respectful learning environment.',
    'Resource plans and approvals',
    [
      'Institutional leadership',
      'Resources and staff continuity',
      'Department climate and support',
    ],
  ),
  requirement(
    'discipline',
    'Programme-specific criteria',
    'Programme criteria · award title',
    'Identify every applicable programme criterion under the exact award title, including overlapping disciplines. Cite the section and disposition for each.',
    'Title review and discipline compliance matrix',
    [
      'Verified criteria for every title and option',
      'Addressed every discipline clause',
      'No duplicate coverage claimed',
    ],
  ),
  requirement(
    'approval',
    'Institutional certification',
    'Certification of accuracy',
    'Verify the authorised officer, process and applicable disclosure requirements for the chosen cycle.',
    'Authorisation and review record',
    ['Officer authority', 'Applicable AI disclosure reviewed', 'Institutional review documented'],
    'notice',
  ),
]
function credits(
  id: string,
  title: string,
  clause: string,
  category: string,
  minimum: number,
  checks: string[] = [],
  disciplines?: Discipline[],
) {
  return requirement(
    id,
    title,
    clause,
    'Verify at least ' +
      minimum +
      ' equivalent semester credit hours in ' +
      category.toLowerCase() +
      '. Use the complete degree map and document the conversion.',
    'Whole curriculum credit map',
    [
      'All tracks and graduation totals',
      'Conversion authority and category eligibility',
      ...checks,
    ],
    'credits',
    { policy: { category, minimum }, disciplines },
  )
}
const cs: Discipline[] = ['Computer science']
const cyber: Discipline[] = ['Cybersecurity']
const ai: Discipline[] = ['AI and machine learning']
const computing = [
  credits('computing-hours', 'General computing credits', 'CAC 5', 'Computing', 30, [
    'Technical breadth and depth',
    'Security, privacy and social impact',
    'Mathematics and science',
  ]),
  requirement(
    'project',
    'Integrative project',
    'CAC 5.4',
    'Check application of prior advanced learning to a substantial computing experience and professional practice.',
    'Project evaluation and prerequisite map',
    ['Prior advanced work', 'Professional practice'],
  ),
  credits(
    'cs-hours',
    'Computer science credits',
    'CS 5.1',
    'Computer science',
    40,
    [
      'Algorithms, theory, languages and software',
      'Architecture, data, networks and systems',
      'Abstraction and project integration',
    ],
    cs,
  ),
  credits(
    'cs-math',
    'Mathematics and statistics',
    'CS 5.2',
    'Mathematics',
    15,
    ['Discrete mathematics, probability and statistics', 'At least introductory calculus rigour'],
    cs,
  ),
  requirement(
    'cs-science',
    'Scientific method',
    'CS 5.3',
    'Verify scientific investigation in a subject outside computing.',
    'Laboratory or research course outline',
    ['Non-computing area', 'Application of the scientific method'],
    'document',
    { disciplines: cs },
  ),
  requirement(
    'cs-outcome',
    'Computer science foundations',
    'CS 3.6',
    'Trace application of theory and software development to computing solutions.',
    'Assessment rubric and student work',
    ['Theory', 'Software development'],
    'outcomes',
    { disciplines: cs },
  ),
  requirement(
    'cs-faculty',
    'Computer science faculty',
    'CS 6',
    'Identify full-time computer science faculty holding a relevant doctorate in computer science.',
    'Full-time qualifications register',
    ['Doctoral discipline', 'Employment status'],
    'document',
    { disciplines: cs },
  ),
  credits(
    'cyber-hours',
    'Cybersecurity credits',
    'CY 5.1',
    'Cybersecurity',
    45,
    ['Cross-cutting concepts', 'All eight foundational areas and advanced depth'],
    cyber,
  ),
  credits(
    'cyber-math',
    'Mathematics for cybersecurity',
    'CY 5.2',
    'Mathematics',
    6,
    ['Discrete mathematics and statistics'],
    cyber,
  ),
  requirement(
    'cyber-outcome',
    'Security under operational risk',
    'CY 3.6',
    'Check how graduates keep systems operating while addressing security threats.',
    'Security exercise and assessment',
    ['Operational continuity', 'Security practice under threat'],
    'outcomes',
    { disciplines: cyber },
  ),
]
export const changeGroup = 'cac-ai-2027'
const impact = { disciplines: ai, impact: changeGroup }
const updated = [
  requirement(
    'ai-design',
    'Assessing AI solutions',
    'AI 3.6',
    'Check that graduates can apply AI methods to a complex problem and design, implement and evaluate the solution.',
    'Final project rubric',
    ['AI methods for complex problems', 'Design, implementation and evaluation assessed'],
    'outcomes',
    impact,
  ),
  requirement(
    'ai-ops',
    'AI systems and operations',
    'AI 5.1.1.6',
    'Verify curriculum coverage of systems architecture, infrastructure, operational practice and workflows.',
    'AI systems syllabus',
    ['System architecture and infrastructure', 'AI operations and workflows'],
    'curriculum',
    impact,
  ),
  {
    ...credits('ai-hours', 'Computing credits', 'AI 5.1', 'AI and computing', 42, [], ai),
    ...impact,
  },
  {
    ...credits(
      'ai-math',
      'Mathematics and statistics',
      'AI 5.2',
      'Mathematics',
      9,
      ['Inference, modelling, linear algebra, probability and optimisation'],
      ai,
    ),
    ...impact,
  },
  requirement(
    'ai-safe',
    'Responsible AI',
    'AI 5.1.1.7',
    'Identify how security, ethics and responsible practice are taught in AI coursework.',
    'Responsible AI course outline',
    ['Security, ethics and responsibility'],
    'curriculum',
    impact,
  ),
  requirement(
    'ai-practice',
    'Applied AI',
    'AI 5.1.3',
    'Find at least one application domain that uses AI and identify the task students complete.',
    'Applied AI project brief',
    ['Confirmed application domain and student task'],
    'document',
    impact,
  ),
  requirement(
    'ai-depth',
    'AI foundations and depth',
    'AI 5.1.1.1–5 and 5.1.2',
    'Trace foundations, algorithms, data, learning and development into advanced work.',
    'Course progression and syllabus map',
    [
      'Reasoning, search and representation',
      'Programming, data structures and algorithms',
      'Data and knowledge engineering',
      'Machine learning including deep learning',
      'AI development',
      'Advanced depth',
    ],
    'curriculum',
    { disciplines: ai },
  ),
]
const mechanical: Discipline[] = ['Mechanical engineering']
const engineering = [
  credits(
    'math-science',
    'Mathematics and basic science',
    'EAC 5.1',
    'Mathematics and basic science',
    30,
    ['Experimental experience', 'Any pre-entry credits documented'],
  ),
  credits('engineering-hours', 'Engineering topics', 'EAC 5.2', 'Engineering', 45, [
    'Computing, engineering science and design',
    'Modern engineering tools',
  ]),
  requirement(
    'design',
    'Culminating engineering design',
    'EAC 5.4',
    'Verify that the final design experience draws on prior study, applicable standards and several real constraints.',
    'Design project brief and assessment',
    ['Required project', 'Standards and multiple constraints', 'Prior learning'],
  ),
  requirement(
    'mechanical',
    'Thermal and mechanical systems',
    'Mechanical programme criteria 1',
    'Trace science, engineering and mathematics into modelling, analysis, design and realisation. Review both thermal and mechanical systems, including depth in at least one.',
    'Programme curriculum and design evidence',
    [
      'Multivariate calculus and differential equations',
      'Physical systems and processes',
      'Both domains and specialist depth',
    ],
    'curriculum',
    { disciplines: mechanical },
  ),
  requirement(
    'me-faculty',
    'Professional course faculty',
    'Mechanical programme criteria 2',
    'Verify current specialist competence among instructors responsible for upper-level professional courses.',
    'Staff development and teaching assignments',
    ['Specialist currency', 'Upper-level assignments'],
    'document',
    { disciplines: mechanical },
  ),
]
function abet(track: 'CAC' | 'EAC', year: 2026 | 2027): Edition {
  const eng = track === 'EAC'
  const label = eng ? 'Engineering' : 'Computing'
  const cycle = year + '–' + String(year + 1).slice(2)
  const id = 'abet-' + track.toLowerCase() + '-' + year
  const criteria =
    'criteria-for-accrediting-' + label.toLowerCase() + '-programs-' + year + '-' + (year + 1) + '/'
  return {
    id,
    code: 'ABET',
    issuer: 'ABET',
    commission: label + ' Accreditation Commission',
    jurisdiction: 'International',
    level: 'Undergraduate',
    subject: 'Programme',
    cycle,
    edition: cycle,
    rev: 1,
    status: 'approved',
    track,
    series: 'abet-' + track,
    prior: year === 2027 && !eng ? 'abet-cac-2026' : undefined,
    template: year === 2027 ? id : undefined,
    channel:
      'The dean or authorised delegate submits the reviewed PDFs through ABET. Agree the separate transcript process with the evaluation team.',
    sources: [
      {
        id: 'criteria',
        name: 'Criteria for Accrediting ' + label + ' Programs',
        edition: cycle,
        url: base + criteria,
        published: year - 1 + '-12-01',
        retrieved: '2026-12-20',
      },
      ...(year === 2027
        ? [
            {
              id: 'questionnaire',
              name: track + ' Self-Study Questionnaire',
              edition: cycle,
              published: '2026-09',
              retrieved: '2026-12-20',
              sha: eng
                ? 'f679d3ff5101194d53b727e5dccdb3bcf06085faaff266761db8f036a9e05ff6'
                : '9fbce9693d80a39b88ac01e15189597ddf95eefdcc46abe3a94e8e2402b3024f',
              url:
                'https://www.abet.org/wp-content/uploads/2026/09/' +
                (eng ? 'E002_EAC' : 'C002B_CAC') +
                '-Self-Study-Questionnaire_2027-2028.docx',
            },
          ]
        : []),
    ],
    rules: [
      ...general(eng),
      ...(eng ? engineering : [...computing, ...(year === 2027 ? updated : [])]),
    ].map((r) =>
      ['register', 'approval'].includes(r.id) && year === 2027
        ? { ...r, source: 'questionnaire' }
        : r,
    ),
    notes:
      'Confirm the official programme title and all applicable discipline criteria. Every award needs a programme-specific review before filing.',
  }
}
export const abetEditions = [abet('CAC', 2027), abet('EAC', 2027), abet('CAC', 2026)]
