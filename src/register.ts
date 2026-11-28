// Browser entry: importing this registers <doge-signin> as a side effect.
export * from './index.js';
import { defineDogeSigninElement } from './element.js';

if (typeof customElements !== 'undefined' && typeof HTMLElement !== 'undefined') defineDogeSigninElement();
