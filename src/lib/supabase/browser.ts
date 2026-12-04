import { createClient } from '@supabase/supabase-js';
import { publicEnv } from '../env/public';

const localOperation = 'mvp-reconciliation-local';
const developmentFetch: typeof fetch = (input, init) => {
  const target = input instanceof Request ? input.url : String(input);
  const operationUrl = `${publicEnv.supabaseUrl.replace(/\/+$/, '')}/functions/v1/${localOperation}`;
  if (target === operationUrl && typeof location !== 'undefined' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
    return fetch(new URL(`/api/${localOperation}`, location.origin),
      { ...init, credentials: 'same-origin', redirect: 'error' });
  }
  return fetch(input, init);
};

const supabaseBrowser = createClient(
  publicEnv.supabaseUrl,
  publicEnv.supabaseAnonKey,
  {
    ...(import.meta.env.DEV ? { global: { fetch: developmentFetch } } : {}),
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export default supabaseBrowser;
