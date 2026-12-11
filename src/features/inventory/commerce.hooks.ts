import { useEffect, useState } from 'react';
import { ApiError } from '../../app/api/httpClient';
export function commerceMessage(error: unknown) {
  if (error instanceof ApiError) return error.translationKey;
  const code = error instanceof Error ? error.message : 'commerceStorage';
  return ['addressInvalid', 'addressConfirmation', 'postalInvalid'].includes(code) ? `addresses:${code}` : `commerce:${code}`;
}

export function useCommerceData<T>(reader: () => T) {
  const read = () => {
    try {
      return { data: reader(), error: '' };
    } catch (error) {
      return { data: null, error: commerceMessage(error) };
    }
  };
  const [snapshot, setSnapshot] = useState<{ data: T | null; error: string }>(read);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const refresh = () => setSnapshot(read());
    window.addEventListener('commerceChanged', refresh);
    return () => window.removeEventListener('commerceChanged', refresh);
  });
  function run(action: () => void, notify = true): boolean {
    try {
      action();
      setSnapshot(read());
      if (notify) {
        setMessage('commerce:saved');
        window.dispatchEvent(new Event('commerceChanged'));
      }
      return true;
    } catch (error) {
      setMessage(commerceMessage(error));
      return false;
    }
  }
  return { ...snapshot, message, run, reload: () => setSnapshot(read()), clear: () => setMessage('') };
}
