const productionApiHost = 'app-fscm-api-production-g0hmgne5cvetgzby.southeastasia-01.azurewebsites.net';
const testApiHost = 'app-fmcg-api-dev-e4f6bdg2h2bfehbq.southeastasia-01.azurewebsites.net';
const productionFrontendHost = 'fscm-frontend-production.vercel.app';

/** Only fixed app schemes are allowed. Callback parameters never choose an app
 * or establish payment settlement; the app refreshes its own backend on resume. */
export function payOsAppReturnUrl(search: string, apiBaseUrl: string, pageOrigin: string): string {
  const page = new URL(pageOrigin);
  const api = new URL(apiBaseUrl || '/', page);
  const production = api.hostname === productionApiHost
    || (api.hostname !== testApiHost && page.hostname === productionFrontendHost);
  return `${production ? 'fscm' : 'fscm-test'}://payos/return${search}`;
}
