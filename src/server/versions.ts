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

// A collection can lag a replacement. Never satisfy a release check from it,
// even if an adjacent candidate on the same page can use the listing.
export function listingIds(files: Ref[], direct: boolean | ReadonlySet<string>) {
  if (direct === true) return new Set<string>()
  const listed = direct ? files.filter((f) => !direct.has(refKey(f))) : files
  // A few remaining candidates cost less than paging through a large library.
  if (direct && listed.length <= 4) return new Set<string>()
  return new Set(listed.map((f) => f.id))
}
