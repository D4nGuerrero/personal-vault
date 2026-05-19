import { useVaultStore } from '../../vault/store/useVaultStore';

export function EntryPanel() {
  const entries = useVaultStore((state) => state.entries);

  return (
    <section className="panel">
      <p className="eyebrow">Entries feature</p>
      <h2>Entry editing is isolated from storage and sync concerns.</h2>
      {entries.length === 0 ? (
        <div className="empty-callout">
          <strong>No entries migrated yet.</strong>
          <p>The next step is porting the existing add/edit entry modal into React components.</p>
        </div>
      ) : (
        <ul className="feature-list">
          {entries.map((entry) => (
            <li key={entry.id}>{entry.label}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
