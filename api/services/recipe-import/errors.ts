export class InvalidRecipeImportUrlError extends Error {
  constructor(message = 'Invalid recipe URL') {
    super(message);
    this.name = 'InvalidRecipeImportUrlError';
  }
}

export class RecipeImportParseError extends Error {
  constructor(message = 'Failed to parse recipe from URL') {
    super(message);
    this.name = 'RecipeImportParseError';
  }
}

export class UnsupportedRecipeImportSiteError extends RecipeImportParseError {
  constructor(message = "This site isn't supported") {
    super(message);
    this.name = 'UnsupportedRecipeImportSiteError';
  }
}

/** 422 from the social draft route; `code` is a SocialRecipeErrorCode. */
export class SocialRecipeDraftError extends Error {
  constructor(public readonly code: 'not_a_social_post' | 'social_post_unavailable' | 'social_caption_missing') {
    super(code);
    this.name = 'SocialRecipeDraftError';
  }
}

/** 400 from the photo draft route; `code` is a PhotoRecipeErrorCode. */
export class PhotoRecipeDraftError extends Error {
  constructor(public readonly code: 'photo_invalid' | 'photo_too_large') {
    super(code);
    this.name = 'PhotoRecipeDraftError';
  }
}
