/** App title, used for the page title and the browser tab. */
export const APP_TITLE = 'Teal Agentic Operations';

/**
 * Theme for a first-time visitor: 'system' follows the OS; 'light' or 'dark' sets the
 * app's designed default. The theme toggle still lets each viewer override it.
 */
export const DEFAULT_THEME: 'system' | 'light' | 'dark' = 'light';

/** Path to the app icon in /public (favicon and the app's `icon` manifest field). Metadata URLs don't get the basePath. */
export const LOGO_SRC = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/icon.svg`;
