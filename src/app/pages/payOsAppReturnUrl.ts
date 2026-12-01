import { isProductionDeployment } from '../../shared/lib/deploymentEnvironment';

/** Only fixed app schemes are allowed. Callback parameters never choose an app
 * or establish payment settlement; the app refreshes its own backend on resume. */
export function payOsAppReturnUrl(search: string, apiBaseUrl: string, pageOrigin: string): string {
  const production = isProductionDeployment(apiBaseUrl, pageOrigin);
  return `${production ? 'fscm' : 'fscm-test'}://payos/return${search}`;
}
