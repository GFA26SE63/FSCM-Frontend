import { env } from './env';
import { deploymentBranding } from './deploymentEnvironment';

export const branding = deploymentBranding(env.apiBaseUrl, window.location.origin);

export function applyDocumentBranding(): void {
  document.title = branding.title;
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]')
    .forEach(link => {
      link.href = branding.favicon;
      link.type = 'image/png';
    });
}
