# CI/CD controls

## Frontend continuous integration

`.github/workflows/ci.yml` pins its GitHub Actions and runs `npm ci --no-audit --no-fund`, Vitest, ESLint, and the TypeScript/production build for pull requests to permanent branches and pushes to the configured permanent and `feature_*`/`fix_*` branches. It installs Chromium and runs `npm run test:e2e:build` against the production preview. This Playwright test executes the real built React application, checks JavaScript errors, verifies referenced assets, and directly visits and refreshes `/`, `/clients`, and `/appointments`. Failure traces are retained as a short-lived CI artifact. A release candidate must pass every required check; skipped jobs are not successful tests and must be justified by their declared conditions.

The production build must contain the real React root document and all referenced JavaScript/CSS files. The CI smoke test verifies startup and route fallback, but does not authenticate or validate business writes. Run the existing broader Playwright scenarios with isolated synthetic data and credentials when their private test runtime is available. Never point E2E writes at a developer database or a live customer account. Report unrun account, authorization, and business-module scenarios explicitly.

## Backend compatibility and deployment

The backend repository owns Oracle TEST deployment through its protected `test` branch and GitHub Environment. Backend deployment must preserve the independently released frontend artifact and verify the real index, referenced assets, and SPA fallback after switching. A backend health endpoint alone is insufficient. A frontend change must not restart or replace backend services or data volumes.

The current frontend GitHub repository has protected `develop` and `main` branches, but no `test` or `release` branch. The existing Oracle TEST frontend is a separately retained static artifact without a reproducible source SHA. Do not create or promote frontend environment branches or replace that artifact until its source and build configuration are recovered and validated.

## Branch protections observed on 2026-12-02

GitHub API inspection confirmed that frontend `develop` and `main` require pull requests and strict CI, enforce rules for administrators, disallow force pushes and deletions, and require zero independent approvals. Backend permanent branches have the same protection model with their additional destination-specific test suites. Frontend `test` and `release` do not currently exist, so no protection setting can be attached to those absent refs.

Recheck settings after repository-rule changes. Required checks must match the workflow job name. Keep branch bypass actors empty; never loosen protection to get a merge through.

## Current incident status

Backend PR #16 introduced release-link preservation and real React HTTP smoke checks; it was promoted by PR #17 to backend TEST SHA `d9d012997812e028c0420efec2b858eaac063be4`. Its automatic deployment stopped before mutation because the installed TEST receiver has not yet been upgraded to accept its new preflight command. Oracle TEST's existing frontend build remains retained but its Nginx root currently returns 404. No production or frontend artifact was modified. Do not claim browser functionality is restored until the validated backend receiver deploy passes and the application is exercised in Firefox/Playwright.
