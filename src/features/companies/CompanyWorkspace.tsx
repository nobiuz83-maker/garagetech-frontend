import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Alert, Box, Button, Card, CardContent, CircularProgress, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getErrorKey } from '../../app/i18n/errors';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
import { useCompanyContext } from './useCompanyContext';

export default function CompanyWorkspace() {
  const { t } = useTranslation(['company', 'api', 'validation']);
  const companyContext = useCompanyContext();
  const [displayName, setDisplayName] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [operationError, setOperationError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [companyNameDraft, setCompanyNameDraft] = useState<{ companyId: string; displayName: string } | null>(null);
  const selectedCompanyName = companyContext.activeCompany?.id === companyNameDraft?.companyId
    ? companyNameDraft.displayName
    : companyContext.activeCompany?.displayName ?? '';

  useEffect(() => {
    if (fieldError) focusFirstInvalidField();
  }, [fieldError]);

  async function createFirstCompany(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const normalizedDisplayName = displayName.trim();
    if (!normalizedDisplayName) {
      setFieldError('validation:required');
      return;
    }

    setIsCreating(true);
    setFieldError('');
    setOperationError('');
    try {
      await companyContext.createCompany({ displayName: normalizedDisplayName });
    } catch (error) {
      setOperationError(getErrorKey(error, 'company:operationFailed'));
    } finally {
      setIsCreating(false);
    }
  }

  async function selectCompany(companyId: string): Promise<void> {
    setOperationError('');
    try {
      await companyContext.selectCompany(companyId);
    } catch (error) {
      setOperationError(getErrorKey(error, 'company:operationFailed'));
    }
  }

  async function saveSelectedCompany(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const normalizedDisplayName = selectedCompanyName.trim();
    if (!companyContext.activeCompany || !normalizedDisplayName) {
      setOperationError('validation:required');
      return;
    }

    setIsSavingCompany(true);
    setOperationError('');
    try {
      await companyContext.updateCompany(companyContext.activeCompany.id, normalizedDisplayName);
      setCompanyNameDraft({ companyId: companyContext.activeCompany.id, displayName: normalizedDisplayName });
    } catch (error) {
      setOperationError(getErrorKey(error, 'company:operationFailed'));
    } finally {
      setIsSavingCompany(false);
    }
  }

  async function archiveSelectedCompany(): Promise<void> {
    if (!companyContext.activeCompany) return;

    setIsSavingCompany(true);
    setOperationError('');
    try {
      await companyContext.archiveCompany(companyContext.activeCompany.id);
    } catch (error) {
      setOperationError(getErrorKey(error, 'company:operationFailed'));
    } finally {
      setIsSavingCompany(false);
    }
  }

  async function restoreArchivedCompany(companyId: string): Promise<void> {
    setIsSavingCompany(true);
    setOperationError('');
    try {
      await companyContext.restoreCompany(companyId);
    } catch (error) {
      setOperationError(getErrorKey(error, 'company:operationFailed'));
    } finally {
      setIsSavingCompany(false);
    }
  }

  const canManageSelectedCompany = companyContext.activePermissions.includes('identity.companies.manage');

  return (
    <Box sx={{ maxWidth: 680, mx: 'auto', mt: { xs: 2, md: 5 } }}>
      <Card>
        <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
          <Stack spacing={2.5}>
            <Typography variant="h5" component="h1">{t('company:welcomeTitle')}</Typography>
            <Typography color="text.secondary">{t('company:welcomeDescription')}</Typography>

            {companyContext.status === 'loading' && <CircularProgress aria-label={t('api:loading')} />}
            {companyContext.status === 'unavailable' && (
              <Alert severity="error" action={<Button color="inherit" onClick={() => void companyContext.retry()}>{t('api:reload')}</Button>}>
                {t('company:serviceUnavailable')}
              </Alert>
            )}
            {operationError && <Alert severity="error">{t(operationError)}</Alert>}

            {companyContext.companies.length > 0 && (
              <TextField
                select
                label={t('company:selectCompany')}
                value={companyContext.activeCompany?.id ?? ''}
                onChange={(event) => void selectCompany(event.target.value)}
                disabled={companyContext.status === 'loading' || companyContext.status === 'unavailable'}
              >
                <MenuItem value="" disabled>{t('company:selectCompany')}</MenuItem>
                {companyContext.companies.map((company) => (
                  <MenuItem key={company.id} value={company.id} disabled={company.status !== 'active'}>
                    {company.displayName}{company.status === 'archived' ? ` (${t('company:archived')})` : ''}
                  </MenuItem>
                ))}
              </TextField>
            )}

            {companyContext.activeCompany && (
              <Box component="form" noValidate onSubmit={(event) => void saveSelectedCompany(event)}>
                <Stack spacing={2}>
                  <Typography variant="h6">{t('company:companyDetails')}</Typography>
                  <TextField
                    label={t('company:companyName')}
                    value={selectedCompanyName}
                    onChange={(event) => setCompanyNameDraft({
                      companyId: companyContext.activeCompany.id,
                      displayName: event.target.value,
                    })}
                    disabled={!canManageSelectedCompany || isSavingCompany}
                    autoComplete="organization"
                  />
                  <Stack direction="row" spacing={1}>
                    <Button type="submit" variant="outlined" disabled={!canManageSelectedCompany || isSavingCompany}>
                      {t('company:saveChanges')}
                    </Button>
                    <Button color="warning" onClick={() => void archiveSelectedCompany()} disabled={!canManageSelectedCompany || isSavingCompany}>
                      {t('company:archiveCompany')}
                    </Button>
                  </Stack>
                </Stack>
              </Box>
            )}

            {companyContext.companies.filter((company) => company.status === 'archived').map((company) => (
              <Stack key={company.id} direction="row" spacing={2} sx={{ alignItems: 'center' }}>
                <Typography>{company.displayName} ({t('company:archived')})</Typography>
                <Button onClick={() => void restoreArchivedCompany(company.id)} disabled={isSavingCompany}>
                  {t('company:restoreCompany')}
                </Button>
              </Stack>
            ))}

            {companyContext.companies.length === 0 && companyContext.status === 'ready' && (
              <Typography>{t('company:noCompanies')}</Typography>
            )}

            <Box component="form" noValidate onSubmit={(event) => void createFirstCompany(event)}>
              <Stack spacing={2}>
                <TextField
                  label={t('company:companyName')}
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    if (event.target.value.trim()) setFieldError('');
                  }}
                  required
                  error={Boolean(fieldError)}
                  helperText={fieldError ? t(fieldError) : undefined}
                  disabled={isCreating || companyContext.status === 'loading' || companyContext.status === 'unavailable'}
                  autoComplete="organization"
                />
                <Button type="submit" variant="contained" disabled={isCreating || companyContext.status !== 'ready'}>
                  {isCreating ? t('api:loading') : t('company:createCompany')}
                </Button>
              </Stack>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
