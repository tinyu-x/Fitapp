// Pure, non-destructive conversion of the V2 positional log format.
// The caller must persist and verify the result before marking migration complete.
export function migrateLegacyRecords(legacy, originalPlan) {
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) throw new Error('Invalid legacy backup');
  const records = [];
  for (const [key, value] of Object.entries(legacy)) {
    const match = /^(\d+)-(\d+)-(\d+)$/.exec(key);
    if (!match || !value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid record: ${key}`);
    const [, weekText, dayText, indexText] = match;
    const week = Number(weekText), day = Number(dayText), index = Number(indexText);
    const exercise = originalPlan[day]?.[3]?.[index];
    if (!Number.isSafeInteger(week) || week < 1 || !exercise) throw new Error(`Unknown exercise: ${key}`);
    records.push({
      id: `legacy:${key}`, week, day, exerciseId: `legacy:${day}:${index}`,
      exerciseSnapshot: structuredClone(exercise), values: structuredClone(value),
      gymId: 'legacy-default', legacyKey: key
    });
  }
  return records;
}
