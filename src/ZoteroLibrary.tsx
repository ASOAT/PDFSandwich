import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, BookOpen, FileText, LibraryBig, LoaderCircle, RefreshCw, Unplug } from 'lucide-react';
import type { Collection } from './types';
import { CollectionTree, LibraryHeader, LibrarySearch, useCollections, useLibrarySidebar } from './LibraryNavigation';

type Entry = { key:string; title:string; authors:string; year:string; filename:string; tags:string[]; collections:string[] };
type Snapshot = { library:string; serverId?:string; version?:string; collections:Collection[]; documents:Entry[] };
type Libraries = { serverId?:string; libraries:{id:string;name:string}[] };
const columns = { title: '文献标题', authors: '作者', year: '年份' };
type Column = keyof typeof columns;
const columnKeys = Object.keys(columns) as Column[];

export function ZoteroLibrary({onOpen,onError}:{onOpen:(reference:{library:string;key:string;serverId?:string})=>Promise<void>;onError:(error:string)=>void}) {
  const [libraries,setLibraries]=useState<Libraries>({libraries:[]});
  const [library,setLibrary]=useState('users/0');
  const [data,setData]=useState<Snapshot|null>(null);
  const [collection,setCollection]=useState('');
  const [query,setQuery]=useState('');
  const [refresh,setRefresh]=useState(0);
  const forceRefresh = useRef(false);
  const current = useRef<Snapshot | null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [opening,setOpening]=useState('');
  const [sort, setSort] = useState<{ key: Column; ascending: boolean } | null>(null);
  const sidebar = useLibrarySidebar('zotero');
  const scope = ['zotero', data?.serverId || libraries.serverId || '', library].join(':');
  const tree = useCollections(data, scope);
  const active = data?.collections.find(c => c.id === collection);

  function reload() {
    forceRefresh.current=true;
    setRefresh(value=>value+1);
  }

  useEffect(()=>{
    let alive=true;
    const force=forceRefresh.current;
    forceRefresh.current=false;
    setLoading(true);
    setError('');
    (async()=>{
      const result=await window.pdfsandwich.call<Libraries>('zoteroLibraries');
      if(!alive)return;
      setLibraries(result);
      const previous=current.current;
      const sameLibrary=previous?.library===library && previous.serverId===result.serverId;
      if(!sameLibrary) {
        setData(null);
        current.current=null;
        setCollection('');
      }
      if (!result.libraries.some(item => item.id === library)) {
        setLibrary('users/0');
        setData(null);
        setCollection('');
        return;
      }
      const snapshot=await window.pdfsandwich.call<Snapshot|null>('zoteroSnapshot',{
        library,serverId:result.serverId,force,
        knownVersion:sameLibrary ? previous.version : undefined,
      });
      if (!alive) return;
      if (!snapshot) return; // The current view already has this version.
      current.current=snapshot;
      setData(snapshot);
      setCollection(id => snapshot.collections.some(c => c.id === id) ? id : '');
    })().catch(error=>{
      if (!alive) return;
      current.current=null;
      setData(null);
      setError(error.message.replace(/^Error invoking remote method '[^']+': Error: /,''));
    }).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[library,refresh]);

  const rows=useMemo(()=>{
    if(!data)return [];
    const allowed = collection ? tree.descendants(collection) : null;
    const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = data.documents.filter(item => {
      if (allowed && !item.collections.some(id => allowed.has(id))) return false;
      if (!words.length) return true;
      const text = [item.title,item.authors,item.year,item.filename,...item.tags].join(' ').toLocaleLowerCase();
      return words.every(word => text.includes(word));
    });
    if (sort) {
      const order = new Intl.Collator('zh-CN', {numeric:true});
      matches.sort((a,b) => {
        const left = a[sort.key], right = b[sort.key];
        if (!left || !right) return Number(!left) - Number(!right);
        return order.compare(left, right) * (sort.ascending ? 1 : -1);
      });
    }
    return matches;
  },[data,collection,query,sort,tree.descendants]);

  async function open(entry:Entry){
    if(!data||opening)return;
    setOpening(entry.key);
    try{await onOpen({library:data.library,key:entry.key,serverId:data.serverId});}
    catch(error){onError((error as Error).message);}
    finally{setOpening('');}
  }

  return <main className="library-workspace zotero-library">
    <aside className="library-navigation" id="library-sidebar" hidden={sidebar.hidden} aria-label="Zotero 侧栏">
      <div className="library-nav-title"><LibraryBig size={18}/><strong>Zotero 文库</strong></div>
      <select className="zotero-library-select" aria-label="Zotero 文库" value={library} disabled={loading}
        onChange={event => {
          setData(null);
          setCollection('');
          setLibrary(event.target.value);
        }}>
        {libraries.libraries.length ? libraries.libraries.map(item =>
          <option key={item.id} value={item.id}>{item.name}</option>) : <option value="users/0">我的文库</option>}
      </select>
      <button className={'library-nav-row '+(!active?'active':'')} onClick={()=>setCollection('')}>
        <BookOpen size={16}/><span>全部 PDF</span><small>{data?.documents.length||0}</small>
      </button>
      {data && <CollectionTree tree={tree} selected={collection} onSelect={setCollection}/>}
    </aside>
    <section className="library-main">
      <LibraryHeader title={active?.name || '全部 PDF'} count={rows.length} toggle={sidebar.toggle}>
        <LibrarySearch label="搜索 Zotero 文库" query={query} onChange={setQuery}/>
        <button className="button secondary" title="重新读取当前 Zotero 文库" disabled={loading} onClick={reload}>
          <RefreshCw className={loading ? 'spin' : ''} size={15}/>刷新
        </button>
      </LibraryHeader>
      {loading && !data ? <div className="zotero-status" role="status"><LoaderCircle className="spin" size={22}/>正在读取 Zotero 文库…</div>
      : error ? <div className="zotero-status" role="alert"><Unplug size={26}/><p>{error}</p>
        <button className="button secondary" onClick={reload}>重新连接</button>
      </div> : <>
        <div className="library-table-scroll">
          <table className="library-table zotero-table">
            <thead><tr>
              {columnKeys.map(key => <th key={key} scope="col"
                aria-sort={sort?.key !== key ? 'none' : sort.ascending ? 'ascending' : 'descending'}>
                <button onClick={() => setSort(sort?.key === key
                  ? {key, ascending: !sort.ascending} : {key, ascending: key !== 'year'})}>
                  {columns[key]}{sort?.key !== key ? <ArrowUpDown size={12}/> :
                    sort.ascending ? <ArrowUp size={13}/> : <ArrowDown size={13}/>}
                </button>
              </th>)}
              <th aria-label="操作"/>
            </tr></thead>
            <tbody>{rows.map(entry => <tr key={entry.key} onDoubleClick={()=>void open(entry)}>
              <td>
                <div className="library-document-cell">
                  <div className="library-file-icon"><FileText size={19}/><span>PDF</span></div>
                  <div>
                    <strong title={entry.title}>{entry.title}</strong>
                    <div className="library-row-tags">
                      {entry.filename && entry.filename !== entry.title && <span className="attachment-name" title={entry.filename}>{entry.filename}</span>}
                      {entry.tags.slice(0,2).map(tag => <span className="small-tag" title={tag} key={tag}>{tag}</span>)}
                      {entry.tags.length > 2 && <span title={entry.tags.slice(2).join(' · ')}>+{entry.tags.length - 2}</span>}
                    </div>
                  </div>
                </div>
              </td>
              <td><span className="zotero-author" title={entry.authors}>{entry.authors || '—'}</span></td>
              <td>{entry.year || '—'}</td>
              <td><button className="open-attachment" disabled={!!opening} title={'打开 ' + entry.title}
                onDoubleClick={event => event.stopPropagation()} onClick={()=>void open(entry)}>
                {opening===entry.key ? <LoaderCircle size={15} className="spin"/> : <>打开<ArrowUpRight size={14}/></>}
              </button></td>
            </tr>)}</tbody>
          </table>
          {!rows.length && <p className="zotero-status">{query || collection ? '没有匹配的 PDF' : '文库中暂无 PDF 附件'}</p>}
        </div>
        <footer className="library-list-footer"><span>{libraries.libraries.find(item => item.id === library)?.name} · {data?.documents.length ?? 0} 份 PDF</span><span>双击文献开始阅读</span></footer>
      </>}
    </section>
  </main>;
}
