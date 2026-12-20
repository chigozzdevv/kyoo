import { type RecordInfo, type Ref, refKey } from '../shared/source'

// Multiple review rounds can refer to the same attachment. Do not let a returned
// revision at the end of a list override the newest known version.
export function newestRefs(refs: Ref[]) {
  const result = new Map<string, Ref>()
  for (const ref of refs) {
    const k = refKey(ref)
    if ((result.get(k)?.version || 0) < ref.version) result.set(k, ref)
  }
  return result
}
export function verifyListing(ref: Ref, listing?: RecordInfo) {
  return !!listing && refKey(ref) === refKey(listing.ref) && listing.ref.version >= ref.version
}
