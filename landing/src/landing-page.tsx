import { templates } from '../../src/forms/templates'
import { Header } from './components/navigation'
import { Hero } from './sections/hero'
import { Questions } from './sections/questions'
import { Review } from './sections/review'
import { Standards } from './sections/standards'

export function LandingPage() {
  return (
    <>
      <Header />
      <main id="top">
        <Hero />
        <Review />
        <Standards templates={templates} />
      </main>
      <Questions />
    </>
  )
}
