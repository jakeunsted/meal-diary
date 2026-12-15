import type { Request, Response } from 'express';
import { handleEntitlementError } from '../../middleware/entitlement.middleware.ts';
import { handleAiError } from '../../services/ai/errors.ts';
import {
  draftFillWeek,
  loadFillWeekContext,
  NotEnoughRecipesError,
  shuffleFillWeek,
} from '../../services/fillWeek.service.ts';
import { readMealDiaryWriteContext } from './mealDiary.controller.ts';

/** Optional list of small positive integers; anything else → undefined (treated as "all" / "none"). */
const intList = (value: unknown, max: number): number[] | undefined =>
  Array.isArray(value)
    ? value.filter((item): item is number => Number.isInteger(item) && item >= 1 && item <= max).slice(0, 50)
    : undefined;

const respond = async (req: Request, res: Response, useAi: boolean) => {
  try {
    const context = readMealDiaryWriteContext(req, res);
    if (!context) return;

    const userId = context.user.dataValues.id;
    const body = req.body ?? {};
    const fillContext = await loadFillWeekContext({
      familyGroupId: context.familyGroupId,
      userId,
      weekStartDate: context.weekStartDate,
      mealSlotIds: intList(body.meal_slot_ids, Number.MAX_SAFE_INTEGER),
    });

    const draft = useAi
      ? await draftFillWeek(fillContext, {
          quickDays: intList(body.quick_days, 7),
          plan: req.entitlements!.plan,
          familyGroupId: context.familyGroupId,
          userId,
        })
      : shuffleFillWeek(fillContext);

    return res.status(200).json(draft);
  } catch (error) {
    if (error instanceof NotEnoughRecipesError) {
      return res.status(422).json({ code: error.code });
    }
    if (handleAiError(error, res) || handleEntitlementError(error, res)) return;
    console.error('Error drafting fill my week:', error instanceof Error ? error.name : 'unknown');
    return res.status(500).json({ message: 'Failed to draft the week' });
  }
};

/** AI draft. Mounted behind requireAi('fill_my_week'), which sets req.entitlements. Writes nothing to the diary. */
export const draftFillWeekForFamilyGroup = (req: Request, res: Response) => respond(req, res, true);

/** "Shuffle in" without AI. Writes nothing to the diary. */
export const shuffleFillWeekForFamilyGroup = (req: Request, res: Response) => respond(req, res, false);
