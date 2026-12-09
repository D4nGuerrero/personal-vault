import {
  Camera,
  Car,
  CarFront,
  ClipboardList,
  CreditCard,
  Droplet,
  Dumbbell,
  FileText,
  Folder,
  Gamepad2,
  Globe,
  GraduationCap,
  House,
  KeyRound,
  Landmark,
  Lightbulb,
  Lock,
  Package,
  Plane,
  Shield,
  Smartphone,
  Stethoscope,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** Icons offered in the category picker. Stored as `lucide:<name>`. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  car: Car,
  'car-front': CarFront,
  house: House,
  droplet: Droplet,
  zap: Zap,
  'file-text': FileText,
  'credit-card': CreditCard,
  lock: Lock,
  smartphone: Smartphone,
  stethoscope: Stethoscope,
  landmark: Landmark,
  package: Package,
  'graduation-cap': GraduationCap,
  wifi: Wifi,
  globe: Globe,
  'key-round': KeyRound,
  lightbulb: Lightbulb,
  'clipboard-list': ClipboardList,
  shield: Shield,
  plane: Plane,
  dumbbell: Dumbbell,
  gamepad: Gamepad2,
  camera: Camera,
  folder: Folder,
};

/** Older categories stored an emoji; show the matching line icon instead. */
const EMOJI_TO_ICON: Record<string, string> = {
  '🏎️': 'car-front',
  '🚗': 'car',
  '🚙': 'car-front',
  '🏠': 'house',
  '💧': 'droplet',
  '⚡': 'zap',
  '📄': 'file-text',
  '💳': 'credit-card',
  '🔐': 'lock',
  '📱': 'smartphone',
  '🩺': 'stethoscope',
  '🏦': 'landmark',
  '📦': 'package',
  '🎓': 'graduation-cap',
  '📶': 'wifi',
  '🌐': 'globe',
  '🔑': 'key-round',
  '💡': 'lightbulb',
  '📋': 'clipboard-list',
  '🛡️': 'shield',
  '✈️': 'plane',
  '🏋️': 'dumbbell',
  '🎮': 'gamepad',
  '📷': 'camera',
  '📁': 'folder',
};

export function iconKeyFor(value: string): string | null {
  if (value.startsWith('lucide:')) {
    const key = value.slice('lucide:'.length);
    return CATEGORY_ICONS[key] ? key : null;
  }
  return EMOJI_TO_ICON[value] ?? null;
}

