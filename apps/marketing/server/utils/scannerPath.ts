// Paths only vulnerability scanners ask for: dotfiles (.env, .git, .svn…), server-side
// script extensions, and WordPress/Joomla probes. No real Nuxt route matches these.
// Same list as frontend/server/utils/scannerPath.ts (tests live there); keep them in step.
// ponytail: static list, extend when a new probe pattern shows up in Railway logs.
const SCANNER_PATH =
  /(^|\/)\.(?!well-known\/)|\.(php\d?|aspx?|jsp|cgi|env|bak|old|save|swp|sql|ini|log|ya?ml|db)$|~$|(^|\/)(wp-[^/]*|cgi-bin|phpmyadmin|xmlrpc)(\/|$)/i;

export function isScannerPath(path: string): boolean {
  return SCANNER_PATH.test(path.split('?')[0] ?? '');
}
