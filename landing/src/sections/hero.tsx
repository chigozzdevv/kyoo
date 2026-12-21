const wordmarks = [
  { name: 'Atlassian', width: 198 },
  { name: 'Jira', width: 77 },
  { name: 'Confluence', width: 180 },
]

export function Hero() {
  return (
    <section
      className="hero hero--photo"
      data-box="none"
      data-tone="dark"
      data-calm="left"
      data-enter=""
      aria-labelledby="hero-h"
    >
      <picture className="hero__bg">
        <source
          media="(max-width: 639px) and (orientation: portrait)"
          srcSet="./campus-portrait.jpg"
        />
        <img src="./campus.jpg" width="1672" height="941" alt="" />
      </picture>
      <div className="wrap">
        <div className="hero-text">
          <div className="hero__text">
            <h1 id="hero-h">
              Spot the gaps <em>before review day.</em>
            </h1>
            <p className="hero__lead">
              Kyoo helps Academic Planning teams check accreditation evidence in Confluence and
              request corrections in Jira.
            </p>
            <div className="btn-row">
              <a className="btn btn--primary" href="/install">
                Install Kyoo
              </a>
              <a className="standards-link" href="#standards">
                View standards
              </a>
            </div>
            <ul className="hero-integrations" aria-label="Works with">
              {wordmarks.map(({ name, width }) => (
                <li key={name}>
                  <img
                    src={`./wordmarks/${name.toLowerCase()}.svg`}
                    width={width}
                    height="32"
                    alt={name}
                  />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
