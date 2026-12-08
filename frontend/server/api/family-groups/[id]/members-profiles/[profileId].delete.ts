import { apiFetch } from '~/server/utils/fetch';

export default defineEventHandler(async (event) => {
  const familyGroupId = getRouterParam(event, 'id');
  const profileId = getRouterParam(event, 'profileId');
  try {
    await apiFetch(
      `/family-groups/${familyGroupId}/members-profiles/${profileId}`,
      { method: 'DELETE' },
      event
    );
    setResponseStatus(event, 204);
    return null;
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.message || 'Failed to delete family profile',
      data: { message: error.message, code: error.code, errors: error.errors },
    });
  }
});
