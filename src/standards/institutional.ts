import type { Edition, Rule } from '../shared/standards'

type Component = [
  clause: string,
  title: string,
  proof: string,
  interpretation: string,
  breakdown?: true,
]

function institutional([clause, title, proof, definition, breakdown]: Component): Rule {
  return {
    id: clause.replaceAll('.', '-').toLowerCase(),
    title,
    definition,
    proof,
    source: 'standard',
    clause,
    applies:
      'Whole institution or authorised campus, including every relevant unit, location and mode of delivery.',
    exception: '',
    method: breakdown ? 'breakdown' : 'document',
    checks: [
      'Every applicable part of this clause',
      'Coverage across units and periods',
      ...(breakdown
        ? [
            'Required breakdowns for each location and population',
            'Cohort definitions, results and limitations',
          ]
        : []),
      'Documented decisions and follow-through',
    ],
    mapping: clause,
    delivery: 'index',
  }
}

const components: Component[] = [
  [
    '1.A',
    'Mission alignment',
    'Approved mission and operational plan',
    'Compare resource choices and educational priorities with the published mission.',
  ],
  [
    '1.B',
    'Public benefit',
    'Community partnerships and impact review',
    'Check how the institution meets obligations to its communities.',
  ],
  [
    '1.C',
    'Diverse communities',
    'Learning and engagement records',
    'Examine how the institution prepares people to work across backgrounds and perspectives.',
  ],
  [
    '2.A',
    'Institutional integrity',
    'Code of practice and case oversight',
    'Trace oversight of ethical practice across academic, personnel and financial functions.',
  ],
  [
    '2.B',
    'Accurate public information',
    'Public catalogue and disclosure checks',
    'Reconcile published claims with institutional policies and actual results.',
  ],
  [
    '2.C',
    'Governing board',
    'Board charter, minutes and conflict declarations',
    'Verify independent oversight and the protection of the institution’s interests.',
  ],
  [
    '2.D',
    'Academic freedom and expression',
    'Policies and implementation records',
    'Check protections for open inquiry and expression.',
  ],
  [
    '2.E',
    'Responsible scholarship',
    'Research and academic integrity record',
    'Inspect ethical controls over the pursuit, use and sharing of knowledge.',
  ],
  [
    '3.A',
    'Educational quality',
    'Programme and credential audits',
    'Compare academic expectations and learning quality across levels, locations and delivery modes.',
    true,
  ],
  [
    '3.B',
    'Intellectual inquiry',
    'Learning goals and assessed work',
    'Verify opportunities for inquiry, independent thought and transferable skills.',
  ],
  [
    '3.C',
    'Faculty and staff capacity',
    'Staffing analysis and qualifications',
    'Reconcile faculty qualifications, support capacity and review processes to teaching needs.',
    true,
  ],
  [
    '3.D',
    'Learning and teaching support',
    'Support use, access and resources',
    'Check whether learners and instructors have appropriate services and infrastructure.',
    true,
  ],
  [
    '3.E',
    'Student learning assessment',
    'Learning assessment results and action plans',
    'Trace the use of assessment findings to improve student learning.',
    true,
  ],
  [
    '3.F',
    'Programme evaluation',
    'Programme review schedule and completed actions',
    'Confirm that recurring reviews produce and track improvement actions.',
  ],
  [
    '3.G',
    'Student success',
    'Retention, completion and progression results',
    'Inspect relevant measures by campus and student population. Trace how results informed changes.',
    true,
  ],
  [
    '4.A',
    'Effective administration',
    'Governance records and decision ownership',
    'Map responsibility and collaboration in governance and administration.',
  ],
  [
    '4.B',
    'Sustainable resources',
    'Audited resources and projections',
    'Review capacity to sustain operations and meet future commitments.',
  ],
  [
    '4.C',
    'Planning for improvement',
    'Strategic plan, analyses and monitoring',
    'Trace evidence through planning, allocation and evaluation of results.',
  ],
]
export const hlc: Edition = {
  id: 'hlc-2025',
  code: 'HLC',
  issuer: 'Higher Learning Commission',
  jurisdiction: 'United States',
  commission: '',
  level: 'All',
  subject: 'Institution',
  edition: 'September 2025',
  cycle: '',
  rev: 1,
  status: 'approved',
  series: 'hlc',
  effective: '2025-09-01',
  cohort: 'Revised criteria effective 1 September 2025. Check the evaluation pathway and notice.',
  sources: [
    {
      id: 'standard',
      name: 'Criteria for Accreditation',
      edition: 'CRRT.B.10.010 · June 2024 revision',
      published: '2024-06',
      retrieved: '2026-12-20',
      url: 'https://www.hlcommission.org/accreditation/policies/criteria/',
    },
  ],
  channel:
    'Link the Assurance Argument to the Evidence File in Canopy. Follow the confirmed HLC timeline.',
  rules: components.map(institutional),
}
const mission: Component = [
  'I',
  'Mission and goals',
  'Charter and mission review',
  'Relate institutional purpose and goals to learning, planning and resource decisions.',
]
const governance: Component = [
  'VII',
  'Governance and leadership',
  'Charter, delegations and board decisions',
  'Evaluate accountability and the effectiveness of board, leadership and administration.',
]
const ethics: Component = [
  'II',
  'Ethics and integrity',
  'Disclosures, policies and oversight',
  'Review institutional conduct, truthful representation and protection of the academic community.',
]
const learning: Component = [
  'III',
  'Learning design and delivery',
  'Curricula, staffing and delivery audits',
  'Compare rigor, coherence and staff qualifications across all credentials, locations and modes.',
  true,
]
const assessment: Component = [
  'V',
  'Assessment of effectiveness',
  'Results and improvement records',
  'Show how assessment of learning informs improvements and tracks their effects.',
  true,
]
const support: Component = [
  'IV',
  'Student experience and support',
  'Recruitment, support and progression data',
  'Connect admissions and support services to disaggregated retention, persistence and completion results.',
  true,
]
const planning: Component = [
  'VI',
  'Planning and resources',
  'Strategic plans, budgets and evaluation',
  'Reconcile planning, resource allocation and results with mission and improvement priorities.',
]
function middleStates(current: boolean): Edition {
  const cycle = current ? '15' : '14'
  const components: Component[] = current
    ? [
        [
          '1',
          'Mission and governance',
          'Mission, governing instruments and board minutes',
          mission[3] + ' ' + governance[3],
        ],
        ['2', ethics[1], ethics[2], ethics[3] + ' Check whether the learning environment is safe.'],
        [
          '3',
          'Learning design, delivery and assessment',
          'Programme audits, outcomes and evaluation',
          learning[3] + ' ' + assessment[3],
          true,
        ],
        ['4', support[1], support[2], support[3], true],
        ['5', planning[1], planning[2], planning[3]],
      ]
    : [mission, ethics, learning, support, assessment, planning, governance]
  const edition = cycle + 'th edition'
  return {
    id: 'msche-' + cycle,
    code: 'MSCHE',
    issuer: 'Middle States Commission on Higher Education',
    jurisdiction: 'United States and international',
    commission: '',
    level: 'All',
    subject: 'Institution',
    cycle: '',
    edition,
    rev: 1,
    status: 'approved',
    prior: current ? 'msche-14' : undefined,
    series: 'msche',
    cohort: current
      ? 'Self-Study Institute from fall 2026, with evaluation visits from 2029–30.'
      : 'Self-Study Institute before fall 2026, including evaluation visits in 2026–27 through 2028–29.',
    effective: current ? '2026-07-01' : undefined,
    sources: [
      {
        id: 'standard',
        name: 'Standards for Accreditation and Requirements of Affiliation',
        edition,
        published: current ? '2026-07-01' : '2023-06-29',
        retrieved: '2026-12-20',
        url:
          'https://www.msche.org/standards/' + (current ? 'standards-15/' : 'fourteenth-edition/'),
      },
    ],
    channel:
      'Follow the institution’s MSCHE self-study design and confirmed evaluation instructions.',
    rules: [
      {
        ...institutional([
          'affiliation',
          'Requirements of affiliation',
          'Current affiliation compliance matrix',
          'Trace every applicable affiliation requirement to evidence and identify any outstanding condition.',
        ]),
        clause: 'Requirements of affiliation',
      },
      ...components.map((a) => ({ ...institutional(a), clause: 'Standard ' + a[0] })),
    ],
  }
}
export const institutionalEditions = [hlc, middleStates(true), middleStates(false)]
