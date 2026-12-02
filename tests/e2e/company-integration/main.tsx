import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import i18n from '../../../src/app/i18n';
import { login, logout } from '../../../src/app/api/httpClient';

// Test-only entry point. It is included solely by the isolated integration build.
i18n.addResourceBundle('fr-CA', 'integration', { title: 'Validation synthétique du socle', email: 'Courriel', password: 'Mot de passe', login: 'Se connecter', logout: 'Se déconnecter', company: 'Entreprise UUID', read: 'Vérifier les accès', status: 'Résultat', service: 'Microservice' });
i18n.addResourceBundle('en-CA', 'integration', { title: 'Synthetic foundation validation', email: 'Email', password: 'Password', login: 'Sign in', logout: 'Sign out', company: 'Company UUID', read: 'Check access', status: 'Result', service: 'Microservice' });

export function IntegrationApplication() {
  const { t } = useTranslation('integration');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [service, setService] = useState('inventory');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);

  async function authenticate() {
    setBusy(true);
    try { await login(email, password); setPassword(''); setResult('204'); }
    catch { setResult('AUTHENTICATION_FAILED'); }
    finally { setBusy(false); }
  }
  async function inspectAccess() {
    setBusy(true);
    try {
      const response = await fetch(`/api/integration/${service}/access`, { credentials: 'include', headers: { Accept: 'application/json', 'X-Company-ID': companyId } });
      const payload: unknown = await response.json();
      setResult(JSON.stringify({ status: response.status, payload }));
    } catch { setResult('NETWORK_ERROR'); }
    finally { setBusy(false); }
  }
  async function endSession() {
    setBusy(true);
    try { await logout(); setResult('LOGGED_OUT'); }
    catch { setResult('LOGOUT_FAILED'); }
    finally { setBusy(false); }
  }
  return <main>
    <h1>{t('title')}</h1>
    <label>{t('email')}<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
    <label>{t('password')}<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
    <button onClick={() => void authenticate()} disabled={busy}>{t('login')}</button>
    <button onClick={() => void endSession()} disabled={busy}>{t('logout')}</button>
    <label>{t('company')}<input value={companyId} onChange={(event) => setCompanyId(event.target.value)} /></label>
    <label>{t('service')}<select value={service} onChange={(event) => setService(event.target.value)}>{['inventory', 'interventions', 'billing', 'accounting'].map((serviceName) => <option key={serviceName}>{serviceName}</option>)}</select></label>
    <button onClick={() => void inspectAccess()} disabled={busy}>{t('read')}</button>
    <pre aria-label={t('status')}>{result}</pre>
  </main>;
}

createRoot(document.getElementById('root')!).render(<IntegrationApplication />);
