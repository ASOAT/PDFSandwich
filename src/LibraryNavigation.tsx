import { useMemo, useState, type ReactNode } from 'react';
import {
  ChevronRight, ChevronsDownUp, ChevronsUpDown, Folder, FolderOpen,
  FolderPlus, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Search, X,
} from 'lucide-react';
import type { Collection } from './types';

type Row = { collection: Collection; depth: number };
type Catalog = { collections: Collection[]; documents: { collections: string[] }[] };

// The complete index also serves dialogs and filters. Collapsing a branch only
// affects the visible rows, never the documents that belong to a collection.
function createIndex(catalog: Catalog | null) {
  const collections = catalog?.collections ?? [];
  const byId = new Map(collections.map(c => [c.id, c]));
  const children = new Map<string | null, Collection[]>();
  for (const c of collections) {
    const parent = c.parentId && byId.has(c.parentId) ? c.parentId : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(c);
  }
  const order = new Intl.Collator('zh-CN', { numeric: true });
  for (const group of children.values()) group.sort((a, b) => order.compare(a.name, b.name));

  const flat: Row[] = [];
  const seen = new Set<string>();
  const pending = (children.get(null) ?? []).map(collection => ({ collection, depth: 0 })).reverse();
  while (pending.length) {
    const row = pending.pop()!;
    if (seen.has(row.collection.id)) continue;
    seen.add(row.collection.id);
    flat.push(row);
    const next = children.get(row.collection.id) ?? [];
    for (let i = next.length - 1; i >= 0; i--) pending.push({ collection: next[i], depth: row.depth + 1 });
  }

  function addAncestors(ids: Set<string>, id: string | null) {
    while (id && !ids.has(id)) {
      ids.add(id);
      id = byId.get(id)?.parentId ?? null;
    }
    return ids;
  }
  const counts = new Map<string, number>();
  for (const document of catalog?.documents ?? []) {
    const memberships = new Set<string>();
    for (const id of document.collections) addAncestors(memberships, id);
    for (const id of memberships) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  function descendants(id: string) {
    const ids = new Set([id]);
    for (const parent of ids) for (const child of children.get(parent) ?? []) ids.add(child.id);
    return ids;
  }
  const branches = flat.filter(row => children.has(row.collection.id)).map(row => row.collection.id);
  return { flat, children, branches, counts, descendants, addAncestors };
}

function readCollapsed(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(value)) return new Set<string>(value.filter(id => typeof id === 'string'));
  } catch { /* A damaged preference must not block access to the library. */ }
  return new Set<string>();
}

export function useCollections(catalog: Catalog | null, scope: string) {
  const index = useMemo(() => createIndex(catalog), [catalog]);
  const key = 'library-folders:' + scope;
  const [state, setState] = useState(() => ({ key, collapsed: readCollapsed(key) }));
  const collapsed = state.key === key ? state.collapsed : readCollapsed(key);
  function update(next: Set<string>) {
    const current = new Set(index.branches.filter(id => next.has(id)));
    setState({ key, collapsed: current });
    try { localStorage.setItem(key, JSON.stringify([...current])); } catch { /* Session only. */ }
  }
  function reveal(parent: string | null) {
    const next = new Set(collapsed);
    for (const id of index.addAncestors(new Set(), parent)) next.delete(id);
    update(next);
  }
  return { ...index, collapsed, update, reveal };
}

type TreeProps = {
  tree: ReturnType<typeof useCollections>;
  selected: string;
  onSelect: (id: string) => void;
  onAdd?: (parent: string | null) => void;
  onEdit?: (c: Collection) => void;
};

export function CollectionTree({ tree, selected, onSelect, onEdit, onAdd }: TreeProps) {
  const { flat, counts, branches, collapsed, children, update } = tree;
  const folded = branches.every(id => collapsed.has(id));
  const bulkLabel = folded ? '全部展开' : '全部折叠';
  const ancestors = tree.addAncestors(new Set(), selected);
  let hiddenBelow = Infinity;
  return <>
    <div className="library-nav-heading">
      <span>分类</span>
      {branches.length > 0 && <button title={bulkLabel} aria-label={bulkLabel}
        onClick={() => update(new Set(folded ? [] : branches))}>
        {folded ? <ChevronsUpDown size={16}/> : <ChevronsDownUp size={16}/>}
      </button>}
      {onAdd && <button title="新建分类" aria-label="新建分类"
        onClick={() => onAdd(selected || null)}><FolderPlus size={16}/></button>}
    </div>
    <div className="collection-list" role="group" aria-label="文献分类">
      {flat.map(({ collection: c, depth }) => {
        if (depth > hiddenBelow) return null;
        const branch = children.has(c.id);
        const closed = branch && collapsed.has(c.id);
        hiddenBelow = closed ? depth : Infinity;
        const active = selected === c.id;
        const containsActive = closed && !active && ancestors.has(c.id);
        const label = (closed ? '展开 ' : '折叠 ') + c.name;
        return <div key={c.id} className={'collection-row' + (active ? ' active' : '')}
          style={{ paddingInlineStart: Math.min(depth, 6) * 13 }}>
          {branch ? <button className="collection-toggle" title={label} aria-label={label}
            aria-expanded={!closed} onClick={() => {
              const next = new Set(collapsed);
              if (closed) next.delete(c.id); else next.add(c.id);
              update(next);
            }}><ChevronRight size={14}/></button> : <span className="collection-spacer"/>}
          <button className="collection-name" title={c.name} aria-current={active || undefined}
            onClick={() => onSelect(c.id)}>
            {branch && !closed ? <FolderOpen size={16}/> : <Folder size={16}/>}
            <span>{c.name}</span>
            {containsActive && <i title="当前分类在此文件夹内"/>}
            <small>{counts.get(c.id) ?? 0}</small>
          </button>
          {onAdd && onEdit && <div className="collection-actions">
            <button className="collection-add" title={'在 ' + c.name + ' 下新建子分类'}
              aria-label={'在 ' + c.name + ' 下新建子分类'} onClick={() => onAdd(c.id)}>
              <FolderPlus size={15}/>
            </button>
            <button className="collection-edit" title={'编辑分类 ' + c.name}
              aria-label={'编辑分类 ' + c.name} onClick={() => onEdit(c)}>
              <MoreHorizontal size={16}/>
            </button>
          </div>}
        </div>;
      })}
      {!flat.length && <p className="library-small-empty">暂无分类</p>}
    </div>
  </>;
}

export function useLibrarySidebar(source: 'local' | 'zotero') {
  const key = 'library-sidebar:' + source;
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === 'hidden');
  const label = hidden ? '展开文库侧栏' : '收起文库侧栏';
  const toggle = <button className="icon-button library-sidebar-toggle" aria-controls="library-sidebar"
    aria-expanded={!hidden} aria-label={label} title={label} onClick={() => {
      setHidden(!hidden);
      localStorage.setItem(key, hidden ? 'visible' : 'hidden');
    }}>{hidden ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button>;
  return { hidden, toggle };
}

export function LibraryHeader({ toggle, title, count, children }: {
  toggle: ReactNode; title: string; count: number; children: ReactNode;
}) {
  return <header className="library-heading">
    <div className="library-title">{toggle}<h1 title={title}>{title}</h1><small>{count} 份</small></div>
    <div className="library-search-row">{children}</div>
  </header>;
}

export function LibrarySearch({ label, query, onChange }: {
  label: string; query: string; onChange: (text: string) => void;
}) {
  return <div className="library-search">
    <Search size={16}/>
    <input aria-label={label} placeholder="搜索标题、作者、标签…" value={query}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Escape') onChange(''); }}/>
    {query ? <button aria-label="清除搜索" onClick={() => onChange('')}><X size={14}/></button> : <kbd>Ctrl F</kbd>}
  </div>;
}
