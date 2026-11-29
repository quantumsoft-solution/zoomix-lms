'use server';
import { defineAction } from '@/server/core/action';
import { assignInstructorSchema, groupDraftSchema, groupTransitionSchema } from '@/lib/validators/groups';
import { assignInstructor, createGroup, previewGroup, transitionGroup } from '@/server/services/groups';

const previewGroupActionImpl = defineAction({ module: 'groups', action: 'create', input: groupDraftSchema }, (ctx, i) => previewGroup(ctx, i));
const createGroupActionImpl = defineAction({ module: 'groups', action: 'create', input: groupDraftSchema }, (ctx, i) => createGroup(ctx, i));
const assignInstructorActionImpl = defineAction({ module: 'groups', action: 'assign', input: assignInstructorSchema }, (ctx, i) => assignInstructor(ctx, i));
const transitionGroupActionImpl = defineAction({ module: 'groups', action: 'update', input: groupTransitionSchema }, (ctx, i) => transitionGroup(ctx, i));

// Next.js requires exported Server Actions to be declared async functions.
export async function previewGroupAction(input: Parameters<typeof previewGroupActionImpl>[0]) {
  return previewGroupActionImpl(input);
}
export async function createGroupAction(input: Parameters<typeof createGroupActionImpl>[0]) {
  return createGroupActionImpl(input);
}
export async function assignInstructorAction(input: Parameters<typeof assignInstructorActionImpl>[0]) {
  return assignInstructorActionImpl(input);
}
export async function transitionGroupAction(input: Parameters<typeof transitionGroupActionImpl>[0]) {
  return transitionGroupActionImpl(input);
}
