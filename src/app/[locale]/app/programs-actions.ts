'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { briefSchema, levelSchema, prerequisitesSchema, programSchema, sessionPlansSchema } from '@/lib/validators/programs';
import { deleteLevel, saveBrief, saveLevel, savePrerequisites, saveProgram, saveSessionPlans } from '@/server/services/programs';

const saveProgramActionImpl = defineAction({ module: 'programs', action: 'update', input: programSchema }, (ctx, i) => saveProgram(ctx, i));
const saveLevelActionImpl = defineAction({ module: 'programs', action: 'update', input: levelSchema }, (ctx, i) => saveLevel(ctx, i));
const deleteLevelActionImpl = defineAction({ module: 'programs', action: 'delete', input: z.object({ id: z.string().max(40) }) }, (ctx, i) => deleteLevel(ctx, i.id));
const saveSessionPlansActionImpl = defineAction({ module: 'programs', action: 'update', input: sessionPlansSchema }, (ctx, i) => saveSessionPlans(ctx, i));
const savePrerequisitesActionImpl = defineAction({ module: 'programs', action: 'update', input: prerequisitesSchema }, (ctx, i) => savePrerequisites(ctx, i));
const saveBriefActionImpl = defineAction({ module: 'programs', action: 'update', input: briefSchema }, (ctx, i) => saveBrief(ctx, i));

// Next.js requires exported Server Actions to be declared async functions.
export async function saveProgramAction(input: Parameters<typeof saveProgramActionImpl>[0]) {
  return saveProgramActionImpl(input);
}
export async function saveLevelAction(input: Parameters<typeof saveLevelActionImpl>[0]) {
  return saveLevelActionImpl(input);
}
export async function deleteLevelAction(input: Parameters<typeof deleteLevelActionImpl>[0]) {
  return deleteLevelActionImpl(input);
}
export async function saveSessionPlansAction(input: Parameters<typeof saveSessionPlansActionImpl>[0]) {
  return saveSessionPlansActionImpl(input);
}
export async function savePrerequisitesAction(input: Parameters<typeof savePrerequisitesActionImpl>[0]) {
  return savePrerequisitesActionImpl(input);
}
export async function saveBriefAction(input: Parameters<typeof saveBriefActionImpl>[0]) {
  return saveBriefActionImpl(input);
}
