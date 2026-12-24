// STEP 4: shared bottom-bar tab icons (shell + per-style chunks).
import { House, LayoutGrid, Search, Tag, User } from 'lucide-react';

export const TAB_ICONS = {
  home: House,
  grid: LayoutGrid,
  offers: Tag,
  about: User,
  search: Search,
} as const;
