import { Category } from './finance.model';

export interface CategoryOption {
  id: number;
  /** Indented by depth, e.g. "— Rent" below "Housing". */
  label: string;
  kind: Category['kind'];
}

/** Parents followed by their children, for category selects. */
export function categoryOptions(categories: Category[]): CategoryOption[] {
  const options: CategoryOption[] = [];
  const visited = new Set<number>();
  const addWithChildren = (parentId: number | null, depth: number) => {
    for (const category of categories.filter((c) => c.parentId === parentId)) {
      if (visited.has(category.id)) continue;
      visited.add(category.id);
      options.push({
        id: category.id,
        label: '— '.repeat(depth) + category.name,
        kind: category.kind,
      });
      addWithChildren(category.id, depth + 1);
    }
  };
  addWithChildren(null, 0);
  return options;
}
