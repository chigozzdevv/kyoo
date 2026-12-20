import Resolver from '@forge/resolver'
import { agendaMethods } from './server/agenda'
import { answerMethods } from './server/answers'
import { programmes } from './server/directory'
import { docketMethods } from './server/docket'
import { impactMethods } from './server/impact'
import { importMethods } from './server/imports'
import { investigations } from './server/investigation'
import { migrationMethods } from './server/migrate'
import { notificationMethods } from './server/notifications'
import { packetMethods } from './server/packets'
import { afterFilingMethods } from './server/postFiling'
import { releaseMethods } from './server/release'
import { replies } from './server/replies'
import { requestMethods } from './server/requests'
import { reviewMethods } from './server/reviews'
import { sharedCalendarMethods } from './server/sharedCalendar'
import { sourceMethods } from './server/sources'
import { standardMethods } from './server/standards'
import { taskMethods } from './server/tasks'
import { templateMethods } from './server/templateSources'
import { workspace } from './server/workspace'

export { garbage, upgrade } from './server/database'
export { checkPage, scheduledChecks, sourceChanged } from './server/jobs'

const methods = {
  ...workspace,
  ...notificationMethods,
  ...agendaMethods,
  ...docketMethods,
  ...afterFilingMethods,
  ...releaseMethods,
  ...packetMethods,
  ...answerMethods,
  ...importMethods,
  ...impactMethods,
  ...migrationMethods,
  ...standardMethods,
  ...templateMethods,
  ...requestMethods,
  ...replies,
  ...taskMethods,
  ...investigations,
  ...reviewMethods,
  ...sourceMethods,
  ...sharedCalendarMethods,
  ...programmes,
}
export type Methods = typeof methods
const resolver = new Resolver()
for (const [name, fn] of Object.entries(methods)) resolver.define(name, fn)
export const handler = resolver.getDefinitions()
