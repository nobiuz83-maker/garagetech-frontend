let activeCompanyId: string | null = null;
let authenticatedUserId: string | null = null;

export function setCompanySelection(userId: string | null, companyId: string | null): void {
  authenticatedUserId = userId;
  activeCompanyId = companyId;
}

export function getActiveCompanyId(): string | null {
  return activeCompanyId;
}

export function getAuthenticatedUserId(): string | null {
  return authenticatedUserId;
}

export function getCompanyDataScope(): string {
  if (!authenticatedUserId || !activeCompanyId) {
    throw new Error('An authenticated user and selected company are required for company data.');
  }

  return `${authenticatedUserId}.${activeCompanyId}`;
}
