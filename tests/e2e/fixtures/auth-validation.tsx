import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import '../../../src/app/i18n';
import { ApiError, login, logout, requestApi } from '../../../src/app/api/httpClient';

const currentUserSchema = z.object({ id: z.union([z.number().int(), z.string()]) });

export function AuthValidation() {
  const { t } = useTranslation();
  const [subject, setSubject] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorKey, setErrorKey] = useState('');
  const [busy, setBusy] = useState(true);

  async function loadIdentity(): Promise<void> {
    const user = currentUserSchema.parse(await requestApi('/api/user', 'GET', undefined, 'session-check'));
    setSubject(String(user.id));
  }

  useEffect(() => {
    let active = true;
    void requestApi('/api/user', 'GET', undefined, 'session-check').then((payload) => {
      if (active) setSubject(String(currentUserSchema.parse(payload).id));
    }).catch((error: unknown) => {
      if (active && !(error instanceof ApiError && error.status === 401)) setErrorKey('api:unavailable');
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setErrorKey('');
    try {
      await login(email, password);
      setPassword('');
      await loadIdentity();
    } catch (error: unknown) {
      setErrorKey(error instanceof ApiError ? error.translationKey : 'api:requestFailed');
    } finally {
      setBusy(false);
    }
  }

  async function signOut(): Promise<void> {
    setBusy(true);
    setErrorKey('');
    try {
      await logout();
      setSubject('');
    } catch (error: unknown) {
      setErrorKey(error instanceof ApiError ? error.translationKey : 'api:requestFailed');
    } finally {
      setBusy(false);
    }
  }

  return <main>
    {errorKey && <p role="alert">{t(errorKey)}</p>}
    {subject ? <>
      <output data-testid="authenticated-subject">{subject}</output>
      <button disabled={busy} onClick={() => void signOut()}>{t('api:logout')}</button>
    </> : <form onSubmit={(event) => void signIn(event)}>
      <label>{t('clients:email')}<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>{t('api:password')}<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      <button disabled={busy} type="submit">{t('api:login')}</button>
    </form>}
  </main>;
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('The isolated authentication validation entry point is missing.');
createRoot(rootElement).render(<AuthValidation />);
