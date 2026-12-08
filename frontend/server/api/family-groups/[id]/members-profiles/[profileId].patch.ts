import { apiFetch } from '~/server/utils/fetch';

export default defineEventHandler(async (event) => {
  const familyGroupId = getRouterParam(event, 'id');
  const profileId = getRouterParam(event, 'profileId');
  const body = await readBody(event);
  try {
    return await apiFetch(
      `/family-groups/${familyGroupId}/members-profiles/${profileId}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      event
    );
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.message || 'Failed to update family profile',
      data: { message: error.message, code: error.code, errors: error.errors },
    });
  }
});
