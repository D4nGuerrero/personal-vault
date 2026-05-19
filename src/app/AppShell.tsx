import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { useDriveSyncStore } from '../features/drive/store/useDriveSyncStore';

export function AppShell() {
  const initialize = useDriveSyncStore((state) => state.initialize);
  const hydrateFromCache = useDriveSyncStore((state) => state.hydrateFromCache);

  useEffect(() => {
    void initialize();
    void hydrateFromCache();
  }, [hydrateFromCache, initialize]);

  return (
    <main className="app-frame">
      <div className="app-content-shell">
        <Outlet />
      </div>
    </main>
  );
}
