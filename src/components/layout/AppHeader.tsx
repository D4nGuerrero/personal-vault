import {
  CloudCheck,
  CloudDownload,
  CloudOff,
  LoaderCircle,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  TriangleAlert,
  Vault,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useSyncStore, type SyncPhase } from '../../features/sync/useSyncStore';
import { useDismiss } from '../ui/useDismiss';

const STATUS: Record<SyncPhase, { label: string; short: string; icon: LucideIcon }> = {
  unconfigured: { label: 'Sync not set up', short: 'Not set up', icon: TriangleAlert },
  'signed-out': { label: 'Read-only', short: 'Read-only', icon: Lock },
  syncing: { label: 'Syncing…', short: 'Syncing', icon: LoaderCircle },
  synced: { label: 'Synced', short: 'Synced', icon: CloudCheck },
  pulled: { label: 'Newer version pulled', short: 'Updated', icon: CloudDownload },
  offline: { label: 'Offline · read-only', short: 'Offline', icon: CloudOff },
  error: { label: 'Sync problem', short: 'Problem', icon: TriangleAlert },
};

export function SyncStatus() {
  const isSignedIn = useSyncStore((state) => state.isSignedIn);
  const phase = useSyncStore((state) => state.phase);
  const message = useSyncStore((state) => state.message);
  const effective: SyncPhase = isSignedIn || phase === 'unconfigured' ? phase : 'signed-out';
  const { label, short, icon: Icon } = STATUS[effective];

  return (
    <span className={`status-pill status-${effective}`} data-testid="sync-status" title={message}>
      <Icon aria-hidden className={effective === 'syncing' ? 'spin' : undefined} size={14} strokeWidth={2} />
      <span className="status-label-long">{label}</span>
      <span className="status-label-short">{short}</span>
    </span>
  );
}

function AccountMenu() {
  const accountName = useSyncStore((state) => state.accountName);
  const accountEmail = useSyncStore((state) => state.accountEmail);
  const lastSyncedAt = useSyncStore((state) => state.lastSyncedAt);
  const message = useSyncStore((state) => state.message);
  const error = useSyncStore((state) => state.error);
  const phase = useSyncStore((state) => state.phase);
  const checkForUpdates = useSyncStore((state) => state.checkForUpdates);
  const signOut = useSyncStore((state) => state.signOut);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const dismiss = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, dismiss);
  const initial = (accountName ?? 'D').slice(0, 1).toUpperCase();

  return (
    <div className="menu-anchor" ref={ref}>
      <button
        aria-expanded={open}
        aria-label="Account"
        className="avatar-btn"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        {initial}
      </button>
      {open ? (
        <div className="popover account-popover" role="menu">
          <div className="account-head">
            <span className="avatar-btn avatar-static">{initial}</span>
            <div className="account-meta">
              <strong>{accountName ?? 'Dropbox account'}</strong>
              <span>{accountEmail || 'Signed in'}</span>
            </div>
          </div>
          <p className="account-status">{message}</p>
          {error ? <p className="account-error">{error}</p> : null}
          {lastSyncedAt ? (
            <p className="account-sub">Last synced {new Date(lastSyncedAt).toLocaleString()}</p>
          ) : null}
          <div className="popover-divider" />
          <button
            className="menu-item"
            disabled={phase === 'syncing'}
            onClick={() => void checkForUpdates('manual')}
            role="menuitem"
            type="button"
          >
            <RefreshCw aria-hidden size={16} strokeWidth={1.75} />
            Sync now
          </button>
          <button
            className="menu-item"
            onClick={() => {
              setOpen(false);
              void signOut();
            }}
            role="menuitem"
            type="button"
          >
            <LogOut aria-hidden size={16} strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AppHeader() {
  const isSignedIn = useSyncStore((state) => state.isSignedIn);
  const signIn = useSyncStore((state) => state.signIn);

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <a className="brand" href="./">
          <span className="brand-mark">
            <Vault aria-hidden size={18} strokeWidth={2} />
          </span>
          <span className="brand-name">MyVault</span>
        </a>
        <div className="header-actions">
          <SyncStatus />
          {isSignedIn ? (
            <AccountMenu />
          ) : (
            <button className="btn btn-primary btn-sm" onClick={() => void signIn()} type="button">
              <LogIn aria-hidden size={16} strokeWidth={2} />
              <span className="hide-xs">Sign in with Dropbox</span>
              <span className="show-xs">Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
