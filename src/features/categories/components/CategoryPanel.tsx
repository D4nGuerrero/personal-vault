import { useVaultStore } from '../../vault/store/useVaultStore';

export function CategoryPanel() {
  const categories = useVaultStore((state) => state.categories);

  return (
    <section className="panel">
      <p className="eyebrow">Categories feature</p>
      <h2>Category module is ready to absorb the old modal flow.</h2>
      <div className="chip-grid">
        {categories.map((category) => (
          <div key={category.id} className="chip-card">
            <span className="chip-visual">
              {category.visual.type === 'icon' ? category.visual.value : '🖼️'}
            </span>
            <div>
              <strong>{category.name}</strong>
              <p>{category.visual.type === 'icon' ? 'Icon category' : 'Image category'}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
