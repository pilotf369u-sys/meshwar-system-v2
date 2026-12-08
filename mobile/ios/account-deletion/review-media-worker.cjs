'use strict';
// Test-only server-side prototype. Never import into a client or deploy as-is.
// Obtain both the verified admin session and the privileged Storage client on
// a trusted server. The caller never supplies file paths or a bucket name.
async function removeReviewMedia({ enabled, versioningDisabled, requestId, adminToken, getManifest, storage }) {
  if (enabled !== true || versioningDisabled !== true) return { state: 'disabled' };
  if (!Number.isSafeInteger(requestId) || requestId < 1 || typeof adminToken !== 'string' || !adminToken.trim()) {
    return { state: 'invalid' };
  }
  let manifest;
  try { manifest = await getManifest(adminToken, requestId); } catch (_) { return { state: 'failed' }; }
  if (manifest?.ok !== true || manifest.bucket !== 'product-review-images' ||
      !Array.isArray(manifest.paths) || manifest.paths.length > 100) return { state: 'blocked' };
  const pattern = /^reviews\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/;
  if (!manifest.paths.every(x => typeof x === 'string' && pattern.test(x)) ||
      new Set(manifest.paths).size !== manifest.paths.length) return { state: 'blocked' };
  if (!manifest.paths.length) return { state: 'no_files' };
  try {
    const response = await storage.from('product-review-images').remove(manifest.paths);
    if (response?.error || !Array.isArray(response?.data)) return { state: 'uncertain' };
    // No automatic completion or review deletion: DB state and object versions
    // must be verified by the eventual privileged server workflow.
    return { state: 'verification_required', requested: manifest.paths.length };
  } catch (_) { return { state: 'uncertain' }; }
}
module.exports = { removeReviewMedia };
