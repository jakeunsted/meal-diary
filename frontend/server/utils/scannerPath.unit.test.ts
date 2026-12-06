import { describe, expect, it } from 'vitest';
import { isScannerPath } from './scannerPath';

describe('isScannerPath', () => {
  it.each([
    '/.env.production', '/.git/config', '/.svn/wc.db', '/config/.env', '/.env~',
    '/index.php?option=com_acym', '/wp-includes/wlwmanifest.xml', '/aws.env', '/backup.sql',
  ])('blocks %s', (p) => expect(isScannerPath(p)).toBe(true));

  it.each([
    '/', '/diary', '/recipes/123', '/registration/step-2', '/_nuxt/entry.abc123.js',
    '/robots.txt', '/fav.ico', '/silktide/silktide-consent-manager.js',
    '/.well-known/apple-app-site-association', '/api/health', '/login?redirect=/diary',
  ])('allows %s', (p) => expect(isScannerPath(p)).toBe(false));
});
