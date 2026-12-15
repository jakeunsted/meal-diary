import type { Request, Response } from 'express';
import { trackEvent, getDistinctId } from '../../utils/posthog.ts';
import * as UserService from '../../services/user.service.ts';
import * as EmailChangeService from '../../services/emailChange.service.ts';
import * as DataExportService from '../../services/dataExport.service.ts';
import { handleEntitlementError } from '../../middleware/entitlement.middleware.ts';
import { routeParamInt } from '../../utils/routeParam.ts';
import { INTERNAL_SERVER_ERROR_MESSAGE, isInfrastructureError } from '../../utils/clientError.ts';

// Create a new user
export const createUser = async (req: Request, res: Response) => {
  try {
    const { username, email, password, first_name, last_name, family_group_code, terms_accepted } = req.body;

    try {
      const { user, familyGroupId } = await UserService.createUser({
        username,
        email,
        password,
        first_name,
        last_name,
        family_group_code,
        terms_accepted
      });

      // Track user registration
      await trackEvent(user.id.toString(), 'user_registered', {
        has_family_group_code: !!family_group_code,
        family_group_id: familyGroupId,
      });

      return res.status(201).json(user);
    } catch (serviceError) {
      if (handleEntitlementError(serviceError, res)) {
        const distinctId = getDistinctId(req);
        await trackEvent(distinctId, 'user_registration_failed', {
          reason: 'member_limit',
        });
        return;
      }

      if (isInfrastructureError(serviceError)) {
        res.status(500).json({ message: INTERNAL_SERVER_ERROR_MESSAGE });
        return;
      }

      const errorMessage = serviceError instanceof Error ? serviceError.message : 'Failed to create user';
      
      // Determine failure reason and status code
      let reason = 'server_error';
      let statusCode = 500;

      if (errorMessage.includes('required')) {
        reason = 'missing_fields';
        statusCode = 400;
      } else if (errorMessage.includes('Family group not found')) {
        reason = 'family_group_not_found';
        statusCode = 404;
      } else if (errorMessage.includes('already exists')) {
        reason = 'user_exists';
        statusCode = 409;
      }

      const distinctId = getDistinctId(req);
      await trackEvent(distinctId, 'user_registration_failed', {
        reason,
      });

      return res.status(statusCode).json({ message: errorMessage });
    }
  } catch (error) {
    console.error('Error creating user:', error);
    const distinctId = getDistinctId(req);
    await trackEvent(distinctId, 'user_registration_failed', {
      reason: 'server_error',
    });
    return res.status(500).json({ message: 'Failed to create user' });
  }
};

// Get user by ID
export const getUserById = async (req: Request, res: Response) => {
  try {
    const userId = routeParamInt(req.params.id);

    try {
      const user = await UserService.getUserById(userId);
      return res.status(200).json(user);
    } catch (serviceError) {
      const errorMessage = serviceError instanceof Error ? serviceError.message : 'User not found';
      if (errorMessage.includes('not found')) {
        return res.status(404).json({ message: errorMessage });
      }
      throw serviceError;
    }
  } catch (error) {
    console.error('Error fetching user:', error);
    return res.status(500).json({ message: 'Failed to fetch user' });
  }
};

// Update user
export const updateUser = async (req: Request, res: Response) => {
  try {
    const userId = routeParamInt(req.params.id);
    const { username, email, first_name, last_name, avatar_url } = req.body;

    try {
      const updatedUser = await UserService.updateUser(userId, {
        username,
        email,
        first_name,
        last_name,
        avatar_url
      });

      return res.status(200).json(updatedUser);
    } catch (serviceError) {
      const errorMessage = serviceError instanceof Error ? serviceError.message : 'Failed to update user';
      
      if (errorMessage.includes('not found')) {
        return res.status(404).json({ message: errorMessage });
      }
      
      if (errorMessage.includes('already taken') || errorMessage.includes('already in use')) {
        return res.status(409).json({ message: errorMessage });
      }

      throw serviceError;
    }
  } catch (error) {
    console.error('Error updating user:', error);
    return res.status(500).json({ message: 'Failed to update user' });
  }
};

// Delete the authenticated user's own account (App Store / Play / GDPR erasure)
export const deleteOwnAccount = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as { dataValues: { id: number } }).dataValues.id;
    const { password, confirmation } = req.body ?? {};

    try {
      await UserService.deleteUserAccount(userId, { password, confirmation });
      return res.status(200).json({
        message: 'Your account and personal data have been deleted',
        deletedAt: new Date().toISOString(),
      });
    } catch (serviceError) {
      const errorMessage = serviceError instanceof Error ? serviceError.message : 'Failed to delete account';

      if (errorMessage.includes('not found')) {
        return res.status(404).json({ message: errorMessage });
      }
      if (errorMessage.includes('incorrect')) {
        return res.status(403).json({ message: errorMessage });
      }
      if (errorMessage.includes('confirm')) {
        return res.status(400).json({ message: errorMessage });
      }
      if (errorMessage.includes('other members')) {
        return res.status(409).json({ message: errorMessage });
      }

      throw serviceError;
    }
  } catch (error) {
    console.error('Error deleting account:', error);
    return res.status(500).json({ message: 'Failed to delete account' });
  }
};

// Export all data linked to the authenticated user (GDPR Art. 15 / 20)
export const exportOwnData = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as { dataValues: { id: number } }).dataValues.id;

    const data = await DataExportService.exportUserData(userId);

    const filename = `meal-diary-export-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(JSON.stringify(data, null, 2));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to export data';
    if (message.includes('not found')) {
      return res.status(404).json({ message });
    }
    console.error('Error exporting user data:', error);
    return res.status(500).json({ message: 'Failed to export data' });
  }
};

const emailChangeStatus = (message: string): number => {
  if (message.includes('not found')) return 404;
  if (message.includes('already in use')) return 409;
  if (message.includes('Failed to send')) return 502;
  return 400;
};

const ownUserId = (req: Request): number => {
  return (req.user as { dataValues: { id: number } }).dataValues.id;
};

export const requestOwnEmailChange = async (req: Request, res: Response) => {
  try {
    const email = req.body?.email;
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ message: 'A valid email address is required' });
    }

    await EmailChangeService.requestEmailChange(ownUserId(req), email);
    return res.status(200).json({ message: 'Confirmation code sent' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update email';
    const status = emailChangeStatus(message);
    if (status === 400 || status === 404 || status === 409 || status === 502) {
      return res.status(status).json({ message });
    }
    console.error('Error requesting email change:', error);
    return res.status(500).json({ message: 'Failed to update email' });
  }
};

export const confirmOwnEmailChange = async (req: Request, res: Response) => {
  try {
    const code = req.body?.code;
    if (typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ message: 'Confirmation code is invalid or has expired' });
    }

    const user = await EmailChangeService.confirmEmailChange(ownUserId(req), code.trim());
    return res.status(200).json(user);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update email';
    const status = emailChangeStatus(message);
    if (status === 400 || status === 404 || status === 409 || status === 502) {
      return res.status(status).json({ message });
    }
    console.error('Error confirming email change:', error);
    return res.status(500).json({ message: 'Failed to update email' });
  }
};

// Allow or stop smart features (AI) for the authenticated user
export const setOwnAiConsent = async (req: Request, res: Response) => {
  const { allowed } = req.body ?? {};
  if (typeof allowed !== 'boolean') {
    return res.status(400).json({ message: 'allowed must be true or false' });
  }

  try {
    const aiConsentAt = await UserService.setAiConsent(ownUserId(req), allowed);
    return res.status(200).json({ ai_consent_at: aiConsentAt });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update smart features';
    if (message.includes('not found')) {
      return res.status(404).json({ message });
    }
    console.error('Error updating AI consent:', error);
    return res.status(500).json({ message: 'Failed to update smart features' });
  }
};
