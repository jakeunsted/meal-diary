import { isScannerPath } from '../utils/scannerPath';

// Answer bot probes with a bare 404 before Nuxt SSR runs: no render, no Vue Router error log.
export default defineEventHandler((event) => {
  if (isScannerPath(event.path)) {
    setResponseStatus(event, 404);
    return '';
  }
});
