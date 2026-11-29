'use server';
import { defineAction } from '@/server/core/action';
import { branchSchema, roomSchema, travelSchema } from '@/lib/validators/branches';
import { saveBranch, saveRoom, setTravel } from '@/server/services/branches';

const saveBranchActionImpl = defineAction({ module: 'branches', action: 'update', input: branchSchema }, (ctx, input) => saveBranch(ctx, input));
const saveRoomActionImpl = defineAction({ module: 'branches', action: 'update', input: roomSchema }, (ctx, input) => saveRoom(ctx, input));
const setTravelActionImpl = defineAction({ module: 'branches', action: 'update', input: travelSchema }, (ctx, input) => setTravel(ctx, input));

// Next.js requires exported Server Actions to be declared async functions.
export async function saveBranchAction(input: Parameters<typeof saveBranchActionImpl>[0]) {
  return saveBranchActionImpl(input);
}
export async function saveRoomAction(input: Parameters<typeof saveRoomActionImpl>[0]) {
  return saveRoomActionImpl(input);
}
export async function setTravelAction(input: Parameters<typeof setTravelActionImpl>[0]) {
  return setTravelActionImpl(input);
}
