import Resolver from '@forge/resolver'
import { programmes } from './server/directory'
import { sourceMethods } from './server/sources'
import { workspace } from './server/workspace'

export { garbage, upgrade } from './server/database'

const methods = { ...workspace, ...sourceMethods, ...programmes }
export type Methods = typeof methods
const resolver = new Resolver()
for (const [name, fn] of Object.entries(methods)) resolver.define(name, fn)
export const handler = resolver.getDefinitions()
