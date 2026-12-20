import Resolver from '@forge/resolver'
import { workspace } from './server/workspace'

export { upgrade } from './server/database'

const methods = { ...workspace }
export type Methods = typeof methods
const resolver = new Resolver()
for (const [name, fn] of Object.entries(methods)) resolver.define(name, fn)
export const handler = resolver.getDefinitions()
