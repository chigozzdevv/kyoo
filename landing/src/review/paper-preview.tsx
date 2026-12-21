import { CircleAlert } from 'lucide-react'
import { ComparisonTable } from '../../../src/ui/evidenceTables'
import { paper as documentIcon } from '../../../src/ui/illustration'
import { type ExamPaper, period, semester, session } from './papers'

export function PaperPreview({ paper }: { paper: ExamPaper }) {
  const file = paper.original
  return (
    <div className="qa-comparison qa-stack">
      <h3 className="review-title">{paper.name}</h3>
      <div className="qa-preview qa-file-tile">
        {documentIcon}
        <span className="qa-name">
          <span className="qa-em">
            {paper.code} {session.replace('/', '–')} First.pdf
          </span>
          <span className="qa-micro">Teamwork Graph · v1 · Page 1 · header</span>
        </span>
      </div>
      <ComparisonTable
        item={{ course: { ...paper, session, semester }, period }}
        expected={paper.name}
        candidate={{
          result: 'wrong',
          location: 'Page 1 · header',
          points: [
            `Course code · ${file.code}`,
            `Title · ${file.name}`,
            `Session · ${file.session}`,
            `Semester · ${semester}`,
            `Exam date · ${file.date}`,
          ],
        }}
      />
      <p className="qa-note qa-issue">
        <CircleAlert aria-hidden="true" />
        <span>{paper.reason}</span>
      </p>
    </div>
  )
}
