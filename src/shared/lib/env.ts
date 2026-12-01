/** Runtime configuration read from Vite env vars (see .env.example). */
export const env = {
  appEnvironment: import.meta.env.VITE_APP_ENV ?? 'staging',
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, ''),
  google: {
    clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  },
  vietmap: {
    mapsKey: (import.meta.env.VITE_VIETMAP_MAPS_API_KEY ?? '').trim(),
  },
} as const;
