# Frontend release safety and rollback

## Before a frontend change is promoted

- Record the active backend SHA and frontend artifact identity independently.
- Confirm the frontend source, build flags and runtime configuration reproduce the current environment artifact.
- Run Vitest, lint, TypeScript/build, build-output checks, and available isolated Playwright scenarios.
- Verify the backend API contract and cookie/origin configuration remain compatible.
- Confirm the existing backend and frontend releases and their rollback targets remain intact.

## After deployment

Verify HTTPS, the true React `index.html`, every referenced JavaScript/CSS asset, SPA navigation and refresh, and the applicable authenticated workflows. Detect uncaught browser errors where a real Playwright/browser run is available. Report unavailable browser coverage explicitly.

If a critical frontend check fails, restore the prior immutable frontend artifact pointer. Do not alter backend service links, environment files, databases, or volumes as part of a frontend rollback. If compatibility requires a coordinated backend/frontend change, roll back both application artifacts to the last verified compatible pair and preserve all data.

Never replace a failing route with a fabricated HTML success response. Keep the failing logs and artifact identities for diagnosis. If a safe compatible pair cannot be verified, stop promotion and ask for human intervention.
