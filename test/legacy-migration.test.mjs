import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateLegacyRecords } from '../public/src/legacy-migration.mjs';

const plan = [['Mon', 'Upper', '', [['Press', 3, '10', 'Cue'], ['Row', 3, '12', 'Cue']]]];
test('preserves original records and binds them to stable exercise identities', () => {
  const legacy = {'1-0-0': {done: true, weight: '45'}, '2-0-1': {reps: '12'}};
  const records = migrateLegacyRecords(legacy, plan);
  assert.deepEqual(records.map(r => r.exerciseId), ['legacy:0:0', 'legacy:0:1']);
  assert.equal(records[0].exerciseSnapshot[0], 'Press');
  records[0].values.weight = '99';
  records[0].exerciseSnapshot[0] = 'Changed';
  assert.equal(legacy['1-0-0'].weight, '45');
  assert.equal(plan[0][3][0][0], 'Press');
});
test('rejects unknown positions instead of silently assigning the wrong exercise', () => {
  assert.throws(() => migrateLegacyRecords({'1-0-9': {done: true}}, plan));
  assert.throws(() => migrateLegacyRecords({'bad': {}}, plan));
});
