import { InjectionToken } from '@angular/core';

/**
 * Base URL for dotCMS assets (/dA, /contentAsset). Empty = same origin: the Express
 * server proxies those paths to dotCMS (see server.ts), so the browser never needs
 * to know where dotCMS lives and the app works the same against any environment.
 */
export const DOTCMS_URL = new InjectionToken<string>('DOTCMS_URL', {
  providedIn: 'root',
  factory: () => '',
});
