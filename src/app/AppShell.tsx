import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { useSyncStore } from '../features/sync/useSyncStore';

export function AppShell() {
  const start = useSyncStore((state) => state.start);

  useEffect(() => {
    // Loads the local cache, finishes a Dropbox redirect if there is one, and
    // pulls newer data when already signed in. It never starts a sign-in.
    void start();
  }, [start]);

  return (
    <main className="app-frame">
      <div className="app-content-shell">
        <Outlet />
      </div>
    </main>
  );
}
