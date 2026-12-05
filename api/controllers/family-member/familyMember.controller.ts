import type { Request, Response } from 'express';
import { User } from '../../db/models/associations.ts';
import {
  FamilyProfileDietarySelfOnlyError,
  FamilyProfileLimitError,
  FamilyProfileLinkedError,
  FamilyProfileNotFoundError,
  FamilyProfileValidationError,
  createFamilyProfile,
  deleteFamilyProfile,
  listFamilyProfiles,
  updateFamilyProfile,
} from '../../services/familyMember.service.ts';
import { routeParamInt } from '../../utils/routeParam.ts';

const handleFamilyProfileError = (error: unknown, res: Response): boolean => {
  if (error instanceof FamilyProfileValidationError) {
    res.status(400).json({ code: error.code, message: error.message, errors: error.errors });
    return true;
  }
  if (error instanceof FamilyProfileLimitError) {
    res.status(400).json({ code: error.code, message: error.message });
    return true;
  }
  if (error instanceof FamilyProfileDietarySelfOnlyError) {
    res.status(403).json({ code: error.code, message: error.message });
    return true;
  }
  if (error instanceof FamilyProfileNotFoundError) {
    res.status(404).json({ message: error.message });
    return true;
  }
  if (error instanceof FamilyProfileLinkedError) {
    res.status(409).json({ code: error.code, message: error.message });
    return true;
  }
  return false;
};

// requireFamilyMember has already validated family_group_id and membership.
const familyGroupIdFromRequest = (req: Request): number =>
  routeParamInt(req.params.family_group_id);

const profileIdFromRequest = (req: Request, res: Response): number | null => {
  const profileId = routeParamInt(req.params.profile_id);
  if (!profileId || Number.isNaN(profileId)) {
    res.status(400).json({ message: 'Invalid profile id' });
    return null;
  }
  return profileId;
};

const requestingUserId = (req: Request): number => (req.user as User).dataValues.id;

export const getFamilyProfiles = async (req: Request, res: Response) => {
  try {
    const profiles = await listFamilyProfiles(familyGroupIdFromRequest(req));
    return res.status(200).json({ profiles });
  } catch (error) {
    console.error('Error getting family profiles:', error);
    return res.status(500).json({ message: 'Failed to get family profiles' });
  }
};

export const postFamilyProfile = async (req: Request, res: Response) => {
  try {
    const profile = await createFamilyProfile(
      familyGroupIdFromRequest(req),
      requestingUserId(req),
      req.body
    );
    return res.status(201).json({ profile });
  } catch (error) {
    if (handleFamilyProfileError(error, res)) {
      return;
    }
    console.error('Error creating family profile:', error);
    return res.status(500).json({ message: 'Failed to create family profile' });
  }
};

export const patchFamilyProfile = async (req: Request, res: Response) => {
  try {
    const profileId = profileIdFromRequest(req, res);
    if (profileId == null) {
      return;
    }
    const profile = await updateFamilyProfile(
      familyGroupIdFromRequest(req),
      requestingUserId(req),
      profileId,
      req.body
    );
    return res.status(200).json({ profile });
  } catch (error) {
    if (handleFamilyProfileError(error, res)) {
      return;
    }
    console.error('Error updating family profile:', error);
    return res.status(500).json({ message: 'Failed to update family profile' });
  }
};

export const deleteFamilyProfileById = async (req: Request, res: Response) => {
  try {
    const profileId = profileIdFromRequest(req, res);
    if (profileId == null) {
      return;
    }
    await deleteFamilyProfile(familyGroupIdFromRequest(req), profileId);
    return res.status(204).end();
  } catch (error) {
    if (handleFamilyProfileError(error, res)) {
      return;
    }
    console.error('Error deleting family profile:', error);
    return res.status(500).json({ message: 'Failed to delete family profile' });
  }
};
