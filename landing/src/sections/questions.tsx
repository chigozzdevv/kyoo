import { Plus } from 'lucide-react'
import { campus } from '../../../src/ui/illustration'
import { Wordmark } from '../components/navigation'

const questions = [
  [
    'Where does Kyoo run?',
    'Your team reviews evidence in Confluence. Departments receive requests in Jira and can respond to each missing item separately.',
  ],
  [
    'What happens when a standard changes?',
    'Kyoo flags the checks affected by a new edition. Your review keeps its original edition until a reviewer adopts the change.',
  ],
  [
    'Who approves the evidence?',
    'A reviewer checks each file and approves the exact version to use. Closing a Jira request leaves that decision with the reviewer.',
  ],
  [
    'Can AI help write a self-study?',
    'If you enable AI, it can draft answers with citations. Reviewers can check each source before accepting the text.',
  ],
  [
    'Who files the accreditation forms?',
    'Your designated officer checks the export, signs it and sends it to the accreditation body. They then record the receipt in Kyoo.',
  ],
  [
    'What can a visiting panel see?',
    'Panel members can see only the exhibits your team shares for the visit.',
  ],
]

export function Questions() {
  return (
    <footer className="closing" id="questions">
      <div className="wrap">
        <section className="questions-layout" aria-labelledby="questions-h">
          <div className="faq-intro">
            <h2 id="questions-h">Questions about Kyoo</h2>
            <div className="faq-campus">{campus}</div>
          </div>
          <div className="answers">
            {questions.map(([question, answer], index) => (
              <details key={question} name="questions" open={index === 0}>
                <summary>
                  {question}
                  <Plus size={22} strokeWidth={1.6} aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <div className="footer-bar">
          <Wordmark />
          <nav className="footer-links" aria-label="Footer">
            <a href="/install">Install Kyoo</a>
            <a href="/privacy/">Privacy</a>
            <a href="mailto:kyoo@muwa.io">Support</a>
          </nav>
          <span>© {new Date().getFullYear()} Kyoo</span>
          <span>Product names and logos are trademarks of their owners.</span>
        </div>
      </div>
    </footer>
  )
}
