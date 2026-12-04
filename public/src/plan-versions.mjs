// Plan changes are proposals until explicitly approved. Workout records are
// passed separately and are never modified by this module.
const clone = value => structuredClone(value);
// A background sync can replace an unchanged plan with a new object.
export const samePlan = (left, right) => JSON.stringify(left) === JSON.stringify(right);
function validatePlan(plan) {
  if (!Array.isArray(plan) || !plan.length) throw new Error('Plan must contain days');
  const ids = new Set();
  for (const day of plan) {
    if (!Array.isArray(day.exercises)) throw new Error('Invalid day');
    for (const e of day.exercises) {
      if (typeof e.id !== 'string' || !e.id || ids.has(e.id) || typeof e.name !== 'string' || !e.name.trim()) throw new Error('Exercise IDs must be unique and names cannot be empty');
      ids.add(e.id);
    }
  }
}
function completedIds(records, week, gymId) {
  return new Set(records.filter(r => r.week === week && r.gymId === gymId && r.values?.done).map(r => r.exerciseId));
}
function findExercise(plan, id) {
  for (const day of plan) {
    const exercise = day.exercises.find(e => e.id === id);
    if (exercise) return { dayId: day.id, exercise };
  }
}
export function previewPlanChange({versions, gymId, currentWeek, effectiveWeek, plan, records}) {
  if (!Number.isInteger(currentWeek) || !Number.isInteger(effectiveWeek) || effectiveWeek < currentWeek || currentWeek < 1) throw new Error('Changes cannot apply to past weeks');
  validatePlan(plan);
  const existing = planForWeek(versions, gymId, effectiveWeek);
  if (!existing) throw new Error('No existing plan');
  // For the active week, an exercise already completed remains exactly where
  // and how it was. Future versions may change it normally.
  if (effectiveWeek === currentWeek) {
    for (const id of completedIds(records, currentWeek, gymId)) {
      const before = findExercise(existing.plan, id), after = findExercise(plan, id);
      if (before && JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Completed exercises in the current week cannot be changed');
    }
  }
  return { gymId, effectiveWeek, baseVersionId: existing.id, plan: clone(plan) };
}
export function planForWeek(versions, gymId, week) {
  return versions.filter(v => v.gymId === gymId && v.effectiveWeek <= week).sort((a,b) => b.effectiveWeek - a.effectiveWeek || b.sequence - a.sequence)[0];
}
export function approvePlanChange({versions, proposal, currentWeek, records, id}) {
  if (!id || versions.some(v => v.id === id)) throw new Error('A unique version ID is required');
  const checked = previewPlanChange({versions, gymId: proposal.gymId, currentWeek, effectiveWeek: proposal.effectiveWeek, plan: proposal.plan, records});
  if (checked.baseVersionId !== proposal.baseVersionId) throw new Error('Plan changed since preview; review again');
  const sequence = Math.max(0, ...versions.map(v => v.sequence || 0)) + 1;
  return [...versions, {id, ...checked, sequence}];
}
// Undo is a new version, never deletion of history. The same completed-work
// protection and stale-preview checks apply to it as any other proposal.
export function previewUndo({versions, gymId, currentWeek, effectiveWeek, targetVersionId, records}) {
  const target = versions.find(v => v.id === targetVersionId && v.gymId === gymId);
  if (!target) throw new Error('Version not found');
  return previewPlanChange({versions, gymId, currentWeek, effectiveWeek, plan: target.plan, records});
}
