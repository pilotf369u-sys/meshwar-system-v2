import assert from 'node:assert/strict';
import { makeAssociation } from './aasa.mjs';

assert.deepEqual(makeAssociation('A1B2C3D4E5', 'com.example.kinto'), {
  applinks: { apps: [], details: [{ appID: 'A1B2C3D4E5.com.example.kinto', paths: ['/store.html'] }] }
});
for (const [prefix, bundle] of [
  ['', 'com.example.kinto'], ['A1B2C3D4E', 'com.example.kinto'],
  ['a1b2c3d4e5', 'com.example.kinto'], ['A1B2C3D4E5', 'bad bundle'],
  ['A1B2C3D4E5', 'com.example.kinto/evil'], ['A1B2C3D4E5', 'com..kinto'],
  ['A1B2C3D4E5', 'single']
]) assert.throws(() => makeAssociation(prefix, bundle));
console.log('AASA generation checks passed');
