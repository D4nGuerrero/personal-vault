import { getLocalCachePlan } from '../../storage/indexedDbCache';
import { getDriveSyncPlan } from '../services/driveClient';
import { useDriveSyncStore } from '../store/useDriveSyncStore';

export function SyncPanel() {
  const drivePlan = getDriveSyncPlan();
  const cachePlan = getLocalCachePlan();
  const status = useDriveSyncStore((state) => state.status);
  const error = useDriveSyncStore((state) => state.error);
  const fileName = useDriveSyncStore((state) => state.fileName);
  const fileId = useDriveSyncStore((state) => state.fileId);
  const lastSyncedAt = useDriveSyncStore((state) => state.lastSyncedAt);

  return (
    <section className="panel">
      <p className="eyebrow">Storage strategy</p>
      <h2>Google Drive is live as the remote JSON store, and IndexedDB keeps a browser-local cache.</h2>
      <div className="stats-row">
        <div className="stat-card">
          <strong>Drive</strong>
          <span>{drivePlan}</span>
        </div>
        <div className="stat-card">
          <strong>Cache</strong>
          <span>{cachePlan}</span>
        </div>
      </div>

      <div className="sync-panel-shell">
        <div className="sync-summary-card">
          <strong>{status}</strong>
          <span>
            {fileName ? `Remote file: ${fileName}` : 'Remote file: not created yet'}
            {fileId ? ` (${fileId})` : ''}
          </span>
          {lastSyncedAt ? <span>Last sync: {new Date(lastSyncedAt).toLocaleString()}</span> : null}
          {error ? <p className="sync-error">{error}</p> : null}
        </div>
      </div>
    </section>
  );
}
