import { ReviewDemo } from '../review/review-demo'

export function Review() {
  return (
    <section className="section" id="review" aria-labelledby="review-h">
      <div className="wrap">
        <div className="review-intro">
          <h2 id="review-h">30 papers. Two missing.</h2>
          <p className="t-lead">
            One paper was a duplicate. Another came from the wrong session. Open either course to
            see what Kyoo found.
          </p>
        </div>
        <div className="app ui kyoo-product" id="review-demo">
          <ReviewDemo />
        </div>
      </div>
    </section>
  )
}
