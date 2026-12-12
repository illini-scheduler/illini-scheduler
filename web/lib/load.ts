import { dataUrl } from "./format";

const files = new Map<string, Promise<unknown>>();

/**
 * One of the site's data files (docs/API.md), by its path under data/, fetched once per page however many parts of
 * the page ask. A non-OK answer throws "<path>: HTTP <status>", and a failed request is forgotten so the next call
 * tries again. A caller that can do without the file adds its own `.catch`.
 */
export function loadData<T>(path: string): Promise<T> {
  let p = files.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(dataUrl(path)).then((r) => {
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r.json() as Promise<T>;
    });
    files.set(path, p);
    p.catch(() => files.delete(path));
  }
  return p;
}
