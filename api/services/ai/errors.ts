import type { AiErrorCode } from '@meal-diary/shared';
import type { Response } from 'express';

const STATUS: Record<AiErrorCode, number> = {
  ai_consent_required: 403,
  ai_refused: 422,
  ai_invalid_output: 502,
  ai_unavailable: 503,
};

export class AiError extends Error {
  readonly status: number;

  constructor(readonly code: AiErrorCode) {
    super(code);
    this.name = 'AiError';
    this.status = STATUS[code];
  }
}

/** Sends `{ code }` with the right status. Returns false for any other error. */
export const handleAiError = (error: unknown, res: Response): boolean => {
  if (!(error instanceof AiError)) {
    return false;
  }
  res.status(error.status).json({ code: error.code });
  return true;
};
