export function isProductionDeployment(appEnvironment: string): boolean {
  return appEnvironment.trim().toLowerCase() === 'production';
}

export function deploymentBranding(appEnvironment: string) {
  return isProductionDeployment(appEnvironment)
    ? { logo: '/fscm-logo.png', favicon: '/favicon.png', title: 'Cổng quản trị FSCM' }
    : { logo: '/branding/fscm-test.png', favicon: '/branding/favicon-test.png', title: 'Cổng quản trị FSCM TEST' };
}
