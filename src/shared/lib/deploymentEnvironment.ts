const productionApiHost = 'app-fscm-api-production-g0hmgne5cvetgzby.southeastasia-01.azurewebsites.net';
const testApiHost = 'app-fmcg-api-dev-e4f6bdg2h2bfehbq.southeastasia-01.azurewebsites.net';
const productionFrontendHost = 'fscm-frontend-production.vercel.app';

export function isProductionDeployment(apiBaseUrl: string, pageOrigin: string): boolean {
  const page = new URL(pageOrigin);
  const api = new URL(apiBaseUrl || '/', page);
  return api.hostname === productionApiHost
    || (api.hostname !== testApiHost && page.hostname === productionFrontendHost);
}

export function deploymentBranding(apiBaseUrl: string, pageOrigin: string) {
  return isProductionDeployment(apiBaseUrl, pageOrigin)
    ? { logo: '/fscm-logo.png', favicon: '/favicon.png', title: 'Cổng quản trị FSCM' }
    : { logo: '/branding/fscm-test.png', favicon: '/branding/favicon-test.png', title: 'Cổng quản trị FSCM TEST' };
}
