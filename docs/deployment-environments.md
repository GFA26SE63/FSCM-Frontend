# Frontend environment

Set VITE_APP_ENV in each Vercel project's Environment Variables:

| Project | VITE_APP_ENV |
| --- | --- |
| fscm-frontend (test) | staging |
| fscm-frontend-production | production |

Apply the value to the Production deployment environment of each project, since
each project has its own production branch. Configure Preview separately when used.
Redeploy after changing the variable: Vite embeds it at build time.

This controls the login/sidebar logo, favicon, initial document title and PayOS
Android resume scheme. It does not select a backend, Git branch or database.
Keep VITE_API_BASE_URL configured independently.

Missing values default to staging; only production (case-insensitive) selects
the official branding and fscm://payos callback. Staging uses test branding and
fscm-test://payos. Local .env should use VITE_APP_ENV=staging.
