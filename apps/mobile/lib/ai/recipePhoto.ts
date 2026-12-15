import { PHOTO_RECIPE_LONG_EDGE } from '@meal-diary/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';

export interface RecipePhoto {
  uri: string;
  /** Base64 JPEG, no data: prefix. */
  image: string;
  media_type: 'image/jpeg';
}

/**
 * Takes or picks one photo, shrinks it to the model's useful size and re-encodes it as JPEG
 * (which also turns HEIC into something the API accepts). Null when cancelled or the camera is refused.
 */
export const pickRecipePhoto = async (source: 'camera' | 'library'): Promise<RecipePhoto | null> => {
  if (source === 'camera' && !(await requestCameraPermissionsAsync()).granted) return null;
  const launch = source === 'camera' ? launchCameraAsync : launchImageLibraryAsync;
  const result = await launch({ mediaTypes: ['images'], quality: 1 });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;

  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > PHOTO_RECIPE_LONG_EDGE) {
    context.resize(asset.width >= asset.height ? { width: PHOTO_RECIPE_LONG_EDGE } : { height: PHOTO_RECIPE_LONG_EDGE });
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ base64: true, compress: 0.85, format: SaveFormat.JPEG });
  if (!saved.base64) return null;
  return { uri: saved.uri, image: saved.base64, media_type: 'image/jpeg' };
};
