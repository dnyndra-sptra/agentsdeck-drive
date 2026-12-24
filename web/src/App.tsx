import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './lib/api';
import type { AuthStatus } from './lib/types';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/AppShell';
import { Spinner } from './components/ui';
import { useUi } from './stores/ui';
import { useNav } from './stores/nav';

function ShellWithNav() {
  const init = useNav((s) => s.init);
  useEffect(() => {
    init();
  }, [init]);
  return <AppShell />;
}

export default function App() {
  const qc = useQueryClient();
  const theme = useUi((s) => s.theme);
  const authQ = useQuery({
    queryKey: ['auth'],
    queryFn: () => api<AuthStatus>('/api/auth/status'),
    retry: false,
    staleTime: 0,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#1a1c20' : '#f8f9fa');
  }, [theme]);

  useEffect(() => {
    const onUnauthorized = () => {
      qc.setQueryData<AuthStatus>(['auth'], (old) => ({
        ...(old ?? { hasPassword: true, totpEnabled: false }),
        authenticated: false,
      }));
    };
    window.addEventListener('drive:unauthorized', onUnauthorized);
    return () => window.removeEventListener('drive:unauthorized', onUnauthorized);
  }, [qc]);

  if (authQ.isLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-panel">
        <Spinner size={22} className="text-muted" />
      </div>
    );
  }

  if (!authQ.data?.authenticated) {
    return (
      <AuthScreen
        onSuccess={() => {
          qc.setQueryData<AuthStatus>(['auth'], (old) => ({
            ...(old ?? { hasPassword: true, totpEnabled: false }),
            authenticated: true,
          }));
          useUi.getState().resetTransient();
          void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
        }}
      />
    );
  }

  return <ShellWithNav />;
}
