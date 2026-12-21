import { logo } from '../../../src/ui/illustration'

const sections = [
  ['review', 'Interactive demo'],
  ['standards', 'Standards'],
  ['questions', 'FAQ'],
] as const

export function Wordmark() {
  return (
    <a className="nav__logo" href="#top">
      {logo}Kyoo
    </a>
  )
}

export function Header() {
  return (
    <header className="nav">
      <div className="wrap nav__bar">
        <a className="skip-link" href="#top">
          Skip to content
        </a>
        <Wordmark />
        <button
          className="nav__toggle"
          type="button"
          aria-expanded="false"
          aria-controls="main-menu"
          aria-label="Menu"
        >
          <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
            <path
              d="M2 5h14M2 13h14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <nav className="nav__links" aria-label="Main" id="main-menu">
          {sections.map(([id, name]) => (
            <div key={id} className="nav__item">
              <a className="nav__link" href={`#${id}`}>
                {name}
              </a>
            </div>
          ))}
        </nav>
      </div>
    </header>
  )
}
