import { apiFetch } from '~/server/utils/fetch';

export default defineEventHandler(async (event) => {
  const familyGroupId = getRouterParam(event, 'id');

  try {
    return await apiFetch(
      `/family-groups/${familyGroupId}/members-profiles`,
      { method: 'GET' },
      event
    );
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.message || 'Failed to load family profile',
      data: { message: error.message, code: error.code, errors: error.errors },
    });
  }
});
