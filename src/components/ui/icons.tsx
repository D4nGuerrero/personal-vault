import { Folder } from 'lucide-react';
import type { VaultCategory } from '../../features/vault/types';
import { CATEGORY_ICONS, iconKeyFor } from './iconMap';

interface CategoryIconProps {
  category?: VaultCategory;
  size?: number;
}

export function CategoryIcon({ category, size = 18 }: CategoryIconProps) {
  if (!category) return <Folder aria-hidden size={size} strokeWidth={1.75} />;
  if (category.visual.type === 'image') {
    return <img alt="" className="category-img" height={size} src={category.visual.value} width={size} />;
  }
  const key = iconKeyFor(category.visual.value);
  if (key) {
    const Icon = CATEGORY_ICONS[key];
    return <Icon aria-hidden size={size} strokeWidth={1.75} />;
  }
  return (
    <span aria-hidden className="category-emoji" style={{ fontSize: size * 0.9 }}>
      {category.visual.value}
    </span>
  );
}
