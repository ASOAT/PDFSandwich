import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Folder, FilePlus2, FileText, PanelRightClose, PanelRightOpen, Tag, Check, X, History, FolderOpen, Trash2, LoaderCircle, Library as LibraryIcon, Inbox, ArrowUpRight, Settings2 } from 'lucide-react';
import type { Collection, LibraryDocument, LibraryState } from './types';
import { CollectionTree, LibraryHeader, LibrarySearch, useCollections, useLibrarySidebar } from './LibraryNavigation';
import { LayoutGrid, List, NotebookPen, Database, Copy } from 'lucide-react';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { LibraryCover } from './LibraryCover';
import { MetadataDialog } from './MetadataDialog';

type ImportResult={imported:string[];errors:{name:string;error:string}[];library:LibraryState};
export function LibraryView({onOpen,onError,onNotify,refresh,onNote}:{onOpen:(id:string)=>Promise<void>;onError:(message:string)=>void;onNotify:(message:string)=>void;refresh:number;onNote:(id:string)=>void}){
  const [view,setView]=useState(localStorage.getItem('library-view')||'grid'),[menu,setMenu]=useState<{x:number;y:number;items:MenuItem[]}|null>(null),[metadata,setMetadata]=useState<LibraryDocument|null>(null);
  const [data,setData]=useState<LibraryState>({storageRoot:'',collections:[],documents:[]});
  const [loading,setLoading]=useState(true),[working,setWorking]=useState(false),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[tagFilter,setTagFilter]=useState<string[]>([]),[selected,setSelected]=useState<string[]>([]),[sort,setSort]=useState('recent');
  const [collectionDialog,setCollectionDialog]=useState<{id?:string;name:string;parentId:string|null}|null>(null);
  const [remove,setRemove]=useState<{kind:'documents'|'collection';ids:string[];name:string;deletePdf?:boolean}|null>(null),[storageOpen,setStorageOpen]=useState(false),[removing,setRemoving]=useState(false);
  const [batchCollection,setBatchCollection]=useState(''),[batchTag,setBatchTag]=useState('');
  async function invoke<T>(action:string,args?:unknown){try{return await window.pdfsandwich.call<T>(action,args);}catch(error){onError((error as Error).message.replace(/^Error invoking remote method '[^']+': Error: /,''));}}
  async function change(action:string,args?:unknown){const result=await invoke<LibraryState>(action,args);if(result)setData(result);return result;}
  useEffect(()=>{let alive=true;setLoading(true);void window.pdfsandwich.call<LibraryState>('libraryState').then(result=>{if(alive)setData(result);}).catch(error=>onError(error.message)).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[refresh]);
  const sidebar = useLibrarySidebar('local');
  const tree = useCollections(data, 'local');
  const { flat, descendants } = tree;
  const [hideDetails, setHideDetails] = useState(() => localStorage.getItem('library-details') === 'hidden');
  const recent = useMemo(() => data.documents.filter(row => row.lastOpenedAt)
    .sort((a,b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 6), [data.documents]);
  const rows=useMemo(()=>{
    const ids=filter==='all'||filter==='unfiled'?null:descendants(filter),terms=query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return data.documents.filter(item=>(filter==='all'||(filter==='unfiled'?!item.collections.length:item.collections.some(id=>ids?.has(id))))&&tagFilter.every(tag=>item.tags.includes(tag))&&terms.every(term=>[item.title,item.name,item.authors,item.year,item.notes,...item.tags].join(' ').toLocaleLowerCase().includes(term))).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'zh-CN'):sort==='year'?b.year.localeCompare(a.year):sort==='added'?b.addedAt-a.addedAt:(b.lastOpenedAt||b.addedAt)-(a.lastOpenedAt||a.addedAt));
  },[data,filter,query,tagFilter,sort]);
  const tags=useMemo(()=>[...new Set(data.documents.flatMap(item=>item.tags))].sort((a,b)=>a.localeCompare(b,'zh-CN')),[data]);
  useEffect(()=>setSelected(value=>value.filter(id=>rows.some(row=>row.id===id))),[rows]);
  const item=selected.length===1?data.documents.find(item=>item.id===selected[0]):null;
  const excludedParents = useMemo(() => collectionDialog?.id ? descendants(collectionDialog.id) : null,
    [collectionDialog?.id, descendants]);
  const collection=data.collections.find(c=>c.id===filter);
  const title=filter==='all'?'全部文献':filter==='unfiled'?'未分类':collection?.name||'全部文献';
  async function importFiles(paths?:string[]){
    setWorking(true);
    const result=await invoke<ImportResult>('libraryImport',{paths,collectionId:collection?.id});
    if(result){setData(result.library);setSelected(result.imported);if(result.imported.length)onNotify(`已导入 ${result.imported.length} 份 PDF`);if(result.errors.length)onError(result.errors.map(item=>`${item.name}：${item.error}`).join('\n'));}
    setWorking(false);
  }
  async function copyBibtex(id:string){const text=await invoke<string>('metadataBibtex',{id});if(text){await invoke('researchCopy',{text});onNotify('BibTeX 已复制');}}
  function moveMenu(ids:string[],parentId:string|null=null,depth=0):MenuItem[]{
    return (tree.children.get(parentId) ?? []).map(c=>{
      const action=()=>void change('libraryMove',{ids,collectionId:c.id});
      const children=depth<20?moveMenu(ids,c.id,depth+1):[];
      return children.length?{label:c.name,children:[{label:'移至此分类',action},...children.map((item,index)=>({...item,separator:index===0}))]}:{label:c.name,action};
    });
  }
  async function confirmRemove(){
    if(!remove||removing)return;
    setRemoving(true);
    try {
      if(remove.kind==='collection'){
        if(await change('libraryRemoveCollection',{id:remove.ids[0]})){setRemove(null);setSelected([]);setFilter('all');}
      } else {
        const result=await invoke<LibraryState&{removed:string[];errors:{id:string;name:string;error:string}[]}>('libraryRemove',{ids:remove.ids,deletePdf:remove.deletePdf!==false});
        if(result){
          setData(result);setSelected(result.errors.map(item=>item.id));setRemove(null);
          if(result.removed.length)onNotify(`已移除 ${result.removed.length} 份文献`);
          if(result.errors.length)onError(result.errors.map(item=>`${item.name}：${item.error}`).join('\n'));
        }
      }
    } finally {setRemoving(false);}
  }
  function context(event:React.MouseEvent,row:LibraryDocument){event.preventDefault();const ids=selected.includes(row.id)?selected:[row.id];setSelected(ids);const items:MenuItem[]=[{label:'打开阅读',action:()=>void onOpen(row.id)},{label:'打开文献笔记',action:()=>onNote(row.id)},{label:'检索元数据…',action:()=>setMetadata(row)},{label:'复制 BibTeX',action:()=>void copyBibtex(row.id)},{label:'文献库文件位置',separator:true,action:()=>void invoke('libraryReveal',{id:row.id})},{label:'原始导入文件位置',action:()=>void invoke('libraryOriginal',{id:row.id})}];if(row.translationPath)items.push({label:'译文文件位置',action:()=>void invoke('libraryReveal',{id:row.id,translation:true})});items.push({label:'复制文献引用链接',action:()=>void invoke<string>('libraryLink',{id:row.id}).then(text=>text&&invoke('researchCopy',{text}))});items.push({label:'移至分类',separator:true,children:[{label:'未分类',action:()=>void change('libraryMove',{ids,collectionId:null})},...moveMenu(ids)]},{label:'移出文献库…',danger:true,separator:true,action:()=>setRemove({kind:'documents',ids,name:ids.length>1?`${ids.length} 份文献`:row.title})});setMenu({x:event.clientX,y:event.clientY,items});}
  function toggle(id:string){setSelected(ids=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);}
  function selectFilter(id:string){setFilter(id);setSelected([]);}
  return <main className="library-workspace" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();event.stopPropagation();void importFiles([...event.dataTransfer.files].map(file=>window.pdfsandwich.pathForFile(file)));}}>
    <aside className="library-navigation" id="library-sidebar" hidden={sidebar.hidden} aria-label="文献库侧栏">
      <div className="library-nav-title"><LibraryIcon size={18}/><strong>我的文献库</strong></div>
      <button className={`library-nav-row ${filter==='all'?'active':''}`} onClick={()=>selectFilter('all')}><BookOpen size={16}/><span>全部文献</span><small>{data.documents.length}</small></button>
      <button className={`library-nav-row ${filter==='unfiled'?'active':''}`} onClick={()=>selectFilter('unfiled')}><Inbox size={16}/><span>未分类</span><small>{data.documents.filter(item=>!item.collections.length).length}</small></button>
      <CollectionTree tree={tree} selected={collection?.id || ''} onSelect={selectFilter}
        onAdd={parentId => setCollectionDialog({ name: '', parentId })}
        onEdit={c => setCollectionDialog({ ...c })}/>
      <div className="library-nav-heading"><span>标签</span>{tagFilter.length>0&&<button onClick={()=>setTagFilter([])}>清除</button>}</div>
      <div className="library-tag-list">{tags.map(tag=><button key={tag} className={tagFilter.includes(tag)?'active':''} onClick={()=>setTagFilter(list=>list.includes(tag)?list.filter(item=>item!==tag):[...list,tag])}><Tag size={12}/>{tag}</button>)}{!tags.length&&<p className="library-small-empty">选择文献后添加标签</p>}</div>
      <button className="library-storage" onClick={()=>setStorageOpen(true)} title={data.storageRoot}><Settings2 size={15}/><span>文献库存储位置</span></button>
    </aside>
    <section className="library-main">
      <LibraryHeader title={title} count={rows.length} toggle={sidebar.toggle}>
        <LibrarySearch label="搜索文献库" query={query} onChange={setQuery}/>
        <select aria-label="文献排序" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="recent">最近阅读</option><option value="added">最近添加</option>
          <option value="title">标题</option><option value="year">年份</option>
        </select>
        <div className="library-view-switch">
          {(['grid', 'list'] as const).map(mode => {
            const name = mode === 'grid' ? '封面网格视图' : '列表视图';
            return <button key={mode} aria-label={name} title={name} aria-pressed={view === mode}
              className={view === mode ? 'active' : ''} onClick={() => {
                setView(mode);
                localStorage.setItem('library-view', mode);
              }}>{mode === 'grid' ? <LayoutGrid size={16}/> : <List size={17}/>}</button>;
          })}
        </div>
        {data.documents.length > 0 && <button className="icon-button" title={hideDetails ? '显示文献详情' : '收起文献详情'}
          aria-label={hideDetails ? '显示文献详情' : '收起文献详情'} aria-expanded={!hideDetails} aria-controls="library-details"
          onClick={() => {
            setHideDetails(!hideDetails);
            localStorage.setItem('library-details', hideDetails ? 'visible' : 'hidden');
          }}>{hideDetails ? <PanelRightOpen size={18}/> : <PanelRightClose size={18}/>}</button>}
        <button className="button primary" onClick={() => void importFiles()} disabled={working}>
          <FilePlus2 size={16}/>导入 PDF
        </button>
      </LibraryHeader>
      {tagFilter.length>0&&<div className="active-tag-filters">{tagFilter.map(tag=><button key={tag} onClick={()=>setTagFilter(tags=>tags.filter(value=>value!==tag))}><Tag size={12}/>{tag}<X size={12}/></button>)}</div>}
      <div className="library-table-scroll">{loading?<div className="library-empty"><LoaderCircle className="spin"/><p>正在读取文献库…</p></div>:rows.length?(view==='grid'?<div className="library-grid">{rows.map(row=><article key={row.id} className={`library-grid-card ${selected.includes(row.id)?'selected':''}`} tabIndex={0} aria-label={`文献 ${row.title}`} onClick={event=>event.ctrlKey||event.metaKey?toggle(row.id):setSelected([row.id])} onDoubleClick={()=>void onOpen(row.id)} onContextMenu={e=>context(e,row)} onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==='Enter')void onOpen(row.id);if(e.key===' '){e.preventDefault();toggle(row.id);}}}><div className="grid-cover-wrap"><LibraryCover id={row.id} title={row.title}/><input type="checkbox" aria-label={`选择 ${row.title}`} checked={selected.includes(row.id)} onClick={e=>e.stopPropagation()} onChange={()=>toggle(row.id)}/>{row.translatedPages>0&&<span className="cover-progress">{row.translatedPages}/{row.pages} 已译</span>}</div><div className="grid-card-meta"><strong title={row.title}>{row.title}</strong><p>{row.authors||row.name}</p><small>{row.year||'—'} · {row.pages} 页{row.missing?' · 文件待定位':''}</small><div className="grid-card-tags">{row.tags.slice(0,2).map(tag=><span key={tag}>{tag}</span>)}</div></div></article>)}</div>:<table className="library-table"><thead><tr><th className="check-column"><input type="checkbox" aria-label="选择全部文献" checked={rows.length>0&&rows.every(row=>selected.includes(row.id))} onChange={event=>setSelected(event.target.checked?rows.map(row=>row.id):[])}/></th><th>文献</th><th className="year-column">年份</th><th className="progress-column">中文译文</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className={selected.includes(row.id)?'selected':''} tabIndex={0} aria-label={`文献 ${row.title}`} onClick={event=>event.ctrlKey||event.metaKey?toggle(row.id):setSelected([row.id])} onDoubleClick={()=>void onOpen(row.id)} onContextMenu={e=>context(e,row)} onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==='Enter')void onOpen(row.id);if(event.key===' '){event.preventDefault();toggle(row.id);}}}><td className="check-column" onClick={event=>event.stopPropagation()}><input type="checkbox" aria-label={`选择 ${row.title}`} checked={selected.includes(row.id)} onChange={()=>toggle(row.id)}/></td><td><div className="library-document-cell"><div className="library-file-icon"><FileText size={22}/><span>PDF</span></div><div><strong>{row.title}</strong><p>{row.authors||row.name}</p><div className="library-row-tags">{row.missing?<em>文件待定位</em>:!row.managed?<em>首次阅读时入库</em>:<span>{row.pages} 页</span>}{row.tags.slice(0,3).map(tag=><span className="small-tag" key={tag}>{tag}</span>)}{row.tags.length>3&&<span>+{row.tags.length-3}</span>}</div></div></div></td><td className="year-column">{row.year||'—'}</td><td className="progress-column"><span className={row.translatedPages===row.pages?'translated-complete':''}>{row.translatedPages?`${row.translatedPages} / ${row.pages}`:'未翻译'}</span>{row.translationPath&&<small>已保存文件</small>}</td></tr>)}</tbody></table>):<div className="library-empty"><div className="library-empty-icon"><FolderOpen size={40} strokeWidth={1.5}/></div><h2>{query||tagFilter.length?'没有匹配的文献':'将 PDF 加入文献库'}</h2><p>{query||tagFilter.length?'试试其他关键词或清除筛选。':'拖入 PDF 或选择文件，支持批量导入。'}</p>{!query&&!tagFilter.length&&<><button className="button secondary" onClick={()=>void importFiles()}><FilePlus2 size={16}/>选择 PDF 文件</button></>}</div>}</div>
      <footer className="library-list-footer"><span>{selected.length?`已选择 ${selected.length} 份`:`${data.documents.length} 份文献`}</span><span>{selected.length ? '按住 Ctrl 可多选' : '双击文献开始阅读'}</span></footer>
    </section>
    <aside className="library-details" aria-label="文献详情" id="library-details" hidden={hideDetails || !data.documents.length}>{item?<DocumentDetails key={item.id+item.title+item.authors+item.year} onNote={()=>onNote(item.id)} onMetadata={()=>setMetadata(item)} onBibtex={()=>void copyBibtex(item.id)} item={item} collections={flat} onEdit={changes=>change('libraryEdit',{id:item.id,changes})} onOpen={()=>onOpen(item.id)} onReveal={translation=>invoke('libraryReveal',{id:item.id,translation})} onRelink={()=>change('libraryRelink',{id:item.id})} onRemove={()=>setRemove({kind:'documents',ids:[item.id],name:item.title})}/>:selected.length>1?<div className="library-batch"><div className="details-heading"><FileText size={20}/><h2>{selected.length} 份文献</h2></div><label>添加到分类<select aria-label="批量分类" value={batchCollection} onChange={event=>setBatchCollection(event.target.value)}><option value="">选择分类</option>{flat.map(({collection,depth})=><option key={collection.id} value={collection.id}>{'　'.repeat(depth)}{collection.name}</option>)}</select></label><button className="button secondary" disabled={!batchCollection} onClick={()=>void change('libraryBatch',{ids:selected,collectionId:batchCollection})}>添加分类</button><label>添加标签<input aria-label="批量标签" value={batchTag} onChange={event=>setBatchTag(event.target.value)} placeholder="输入标签名称"/></label><button className="button secondary" disabled={!batchTag.trim()} onClick={()=>{void change('libraryBatch',{ids:selected,tag:batchTag.trim()});setBatchTag('');}}>添加标签</button><button className="library-remove" onClick={()=>setRemove({kind:'documents',ids:selected,name:`${selected.length} 份文献`})}><Trash2 size={14}/>移出文献库</button></div>:<div className="library-recent">
        <header className="details-heading"><History size={17}/><h2>{recent.length ? '最近阅读' : '最近添加'}</h2></header>
        {(recent.length ? recent : [...data.documents].sort((a,b) => b.addedAt - a.addedAt).slice(0, 6)).map(row =>
          <button key={row.id} title={row.title} onClick={() => void onOpen(row.id)}>
            <FileText size={16}/><span><strong>{row.title}</strong>
            <small>{new Date(row.lastOpenedAt || row.addedAt).toLocaleDateString('zh-CN')} · {row.pages} 页</small></span>
          </button>)}
      </div>}</aside>
    {menu&&<ContextMenu {...menu} onClose={()=>setMenu(null)}/>}
    {metadata&&<MetadataDialog item={metadata} onClose={()=>setMetadata(null)} onApply={setData}/>}
    {working&&<div className="busy-overlay"><LoaderCircle className="spin" size={22}/>正在复制 PDF 到文献库…</div>}
    {collectionDialog&&<div className="modal-backdrop"><form className="library-dialog" role="dialog" aria-label="编辑分类" onSubmit={async event=>{event.preventDefault();if (await change('libraryCollection', collectionDialog)) {
        tree.reveal(collectionDialog.parentId);
        setCollectionDialog(null);
      }}}><div className="modal-title"><h2>{collectionDialog.id?'编辑分类':'新建分类'}</h2><button type="button" aria-label="关闭分类编辑" onClick={()=>setCollectionDialog(null)}><X size={19}/></button></div><label>名称<input autoFocus aria-label="分类名称" value={collectionDialog.name} onChange={event=>setCollectionDialog({...collectionDialog,name:event.target.value})} maxLength={100} required/></label><label>上级分类<select aria-label="上级分类" value={collectionDialog.parentId||''} onChange={event=>setCollectionDialog({...collectionDialog,parentId:event.target.value||null})}><option value="">无（顶级分类）</option>{flat.filter(({collection:c})=>!excludedParents?.has(c.id)).map(({collection:c,depth})=><option key={c.id} value={c.id}>{'　'.repeat(depth)}{c.name}</option>)}</select></label><div className="library-dialog-actions">{collectionDialog.id&&<button type="button" className="library-remove" onClick={()=>{setRemove({kind:'collection',ids:[collectionDialog.id!],name:collectionDialog.name});setCollectionDialog(null);}}><Trash2 size={14}/>删除分类</button>}<button className="button primary" type="submit">保存分类</button></div></form></div>}
    {remove&&<div className="modal-backdrop"><section className="library-dialog" role="dialog" aria-modal="true" aria-label="确认移除" aria-busy={removing}>
      <h2>{remove.kind==='collection'?'删除分类':'移出文献库'}</h2><p>{remove.name}</p>
      {remove.kind==='collection'?<p>删除此分类及其子分类，文献仍保留在全部文献中。</p>:<>
        <label className="library-delete-option"><input type="checkbox" checked={remove.deletePdf!==false} disabled={removing} onChange={event=>setRemove({...remove,deletePdf:event.target.checked})}/>同时删除 PDF</label>
        <p>{remove.deletePdf!==false?'库内 PDF 及已保存的译文将移至系统回收站。导入前的原文件和 Markdown 笔记保留；未复制入库的文献仅移除记录。':'仅移除文献库记录，PDF、译文和笔记均保留。'}</p>
      </>}
      <div className="library-dialog-actions"><button className="button secondary" disabled={removing} onClick={()=>setRemove(null)}>取消</button><button className="button primary" disabled={removing} onClick={()=>void confirmRemove()}>{removing?'正在移除…':'确认移除'}</button></div>
    </section></div>}
    {storageOpen&&<div className="modal-backdrop"><section className="library-dialog" role="dialog" aria-label="文献库存储位置"><div className="modal-title"><h2>文献库存储位置</h2><button aria-label="关闭存储位置" onClick={()=>setStorageOpen(false)}><X size={19}/></button></div><p className="library-storage-path">{data.storageRoot}</p>{data.storageNotice&&<p role="status">{data.storageNotice}</p>}<p>每份 PDF 和对应的中文译文放在同一子文件夹。更改位置仅影响之后导入的文献，已有文献及原始导入文件保持原位。</p><div className="library-dialog-actions"><button className="button secondary" onClick={()=>void invoke('libraryFolder')}><FolderOpen size={15}/>打开文件夹</button><button className="button primary" onClick={()=>void change('libraryStorage')}>选择位置</button></div></section></div>}
  </main>;
}

function DocumentDetails({onNote,onMetadata,onBibtex,item,collections,onEdit,onOpen,onReveal,onRelink,onRemove}:{onNote:()=>void;onMetadata:()=>void;onBibtex:()=>void;item:LibraryDocument;collections:{collection:Collection;depth:number}[];onEdit:(changes:unknown)=>Promise<unknown>;onOpen:()=>Promise<void>;onReveal:(translation?:boolean)=>Promise<unknown>;onRelink:()=>Promise<unknown>;onRemove:()=>void}){
  const [fields,setFields]=useState({title:item.title,authors:item.authors,year:item.year,notes:item.notes}),[tag,setTag]=useState('');
  function field(name:keyof typeof fields){return {value:fields[name],onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setFields({...fields,[name]:event.target.value}),onBlur:()=>{if(fields[name]!==item[name])void onEdit({[name]:fields[name]});}};}
  async function addTag(){if(tag.trim()){await onEdit({tags:[...item.tags,tag.trim()]});setTag('');}}
  return <><header className="details-heading"><div className="details-file-symbol"><FileText size={26}/></div><div><h2>文献详情</h2><span>{item.pages} 页 · {(item.size/1048576).toFixed(1)} MB</span></div></header><div className="details-fields"><div className="details-research-actions"><button title="文献笔记" onClick={onNote}><NotebookPen size={16}/>笔记</button><button title="检索元数据" onClick={onMetadata}><Database size={16}/>元数据</button><button title="复制 BibTeX" onClick={onBibtex}><Copy size={16}/>BibTeX</button></div><label>标题<input aria-label="文献标题" {...field('title')}/></label><div className="details-meta-row"><label>作者<input aria-label="文献作者" {...field('authors')} placeholder="添加作者"/></label><label>年份<input aria-label="文献年份" {...field('year')} placeholder="—" maxLength={20}/></label></div><div className="details-section-heading"><Tag size={14}/><h3>标签</h3></div><div className="document-tags">{item.tags.map(tag=><span key={tag}>{tag}<button aria-label={`移除标签 ${tag}`} onClick={()=>void onEdit({tags:item.tags.filter(value=>value!==tag)})}><X size={12}/></button></span>)}</div><form className="tag-entry" onSubmit={event=>{event.preventDefault();void addTag();}}><input aria-label="添加标签" value={tag} onChange={event=>setTag(event.target.value)} placeholder="输入标签，按回车添加" maxLength={60}/><button type="submit" aria-label="确认添加标签" disabled={!tag.trim()}><Check size={15}/></button></form><div className="details-section-heading"><Folder size={14}/><h3>分类</h3></div><div className="document-collections">{collections.map(({collection:c,depth})=><label key={c.id} style={{paddingLeft:depth*12}}><input type="checkbox" aria-label={`分类 ${c.name}`} checked={item.collections.includes(c.id)} onChange={event=>void onEdit({collections:event.target.checked?[...item.collections,c.id]:item.collections.filter(id=>id!==c.id)})}/>{c.name}</label>)}{!collections.length&&<small>点击左侧“新建分类”添加</small>}</div><label className="document-notes">文献备注<textarea aria-label="文献备注" {...field('notes')} placeholder="记录阅读计划或文献摘要" rows={4}/></label><div className="document-file-path" title={item.path}>{item.name}</div>{item.missing&&<p className="library-file-warning">文件已移动或无法访问。</p>}<button className="button primary details-open" onClick={()=>void(item.missing?onRelink():onOpen())}>{item.missing?<FolderOpen size={16}/>:<BookOpen size={16}/>} {item.missing?'重新定位 PDF':'打开阅读'}</button><div className="document-file-actions"><button onClick={()=>void onReveal()}><FolderOpen size={14}/>原文位置</button>{item.translationPath&&<button onClick={()=>void onReveal(true)}><ArrowUpRight size={14}/>译文位置</button>}</div><button className="library-remove" onClick={onRemove}><Trash2 size={14}/>移出文献库</button></div></>;
}
