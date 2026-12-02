/** How a select shows records that form a tree (see `EntitySelect`). */
export interface TreeOptions<T> {
  /** The record's own name, shown in the list below its parent. */
  name: (item: T) => string
  /** Levels below the top: 0 for a record without a parent. */
  depth: (item: T) => number
}

/** Categories by their path ("Scanners / Accessories"); lists them in tree order already. */
export const CATEGORY_TREE: TreeOptions<{ name: string; path?: string[] }> = {
  name: (c) => c.name,
  depth: (c) => Math.max((c.path?.length ?? 1) - 1, 0),
}
