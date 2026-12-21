// Generate only the KINTO applinks entry. Review and merge with any existing
// domain association file before deployment; this command never writes it.
import { pathToFileURL } from 'node:url';

export function makeAssociation(appIdPrefix, bundleId) {
  if (!/^[A-Z0-9]{10}$/.test(appIdPrefix || '')) throw new Error('Invalid Apple app ID prefix');
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundleId || '') || bundleId.length > 200) {
    throw new Error('Invalid bundle identifier');
  }
  return { applinks: { apps: [], details: [{ appID: `${appIdPrefix}.${bundleId}`, paths: ['/store.html'] }] } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node aasa.mjs APP_ID_PREFIX BUNDLE_ID');
    console.log(JSON.stringify(makeAssociation(process.argv[2], process.argv[3]), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
