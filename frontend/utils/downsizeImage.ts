import { PHOTO_RECIPE_LONG_EDGE } from '@meal-diary/shared';

/**
 * Shrinks a photo to the model's useful size and re-encodes it as JPEG, which also turns HEIC
 * (where the browser can decode it) into something the API accepts. Returns base64 without a data: prefix.
 */
export const downsizeImage = async (file: Blob): Promise<{ image: string; media_type: 'image/jpeg' }> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_RECIPE_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { image: dataUrl.slice(dataUrl.indexOf(',') + 1), media_type: 'image/jpeg' };
};
