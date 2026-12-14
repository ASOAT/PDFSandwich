import { Activity, useEffect, useRef, useState } from 'react';
import { BookOpen, FolderOpen, Search, Settings2, PanelLeftClose, PanelLeftOpen, Highlighter, Underline, PenLine, MousePointer2, MessageSquare, Save, Undo2, Redo2, Minus, Plus, ChevronLeft, ChevronRight, Link2, Unlink, Download, X, FileText, Check, LoaderCircle, Trash2, List, ArrowUpRight, Pause, Sun, Moon, HardDrive, Cloud } from 'lucide-react';
import { Reader, type ReaderHandle } from './Reader';
import { ReaderSignals } from './ReaderSignals';
import { NotesPanel } from './note-components';
import { ResearchSettings, applyAppearance } from './ResearchSettings';
import { ExcerptDialog } from './note-components';
import type { Capture, Excerpt } from './research-types';
import { Camera, Sigma, NotebookPen, Columns2, LibraryBig, Database, BookOpenText, NotebookText, Settings as SettingsIcon } from 'lucide-react';
import { ZoteroLibrary } from './ZoteroLibrary';
import { LibraryView } from './LibraryView';
import { UpdatePanel } from './UpdatePanel';
import { UpdateProgress } from './UpdateProgress';
import type { UpdateState, Mark, Match, Settings, Side, State, Tool, Rect } from './types';

const initial: State = { doc:null,settings:{provider:'local',localEngine:'hy',useGlossary:true,glossary:'',baseUrl:'https://api.deepseek.com',model:'deepseek-flash',autoTranslate:true,saveTranslation:false,hasKey:false},recent:[],canUndo:false,canRedo:false,queued:0,translating:false };
const names: Record<string,string> = { highlight:'高亮',underline:'下划线',ink:'手绘',note:'批注' };
const accuracy: Record<string,string> = {pending:'等待译文后对应',unmatched:'未找到可靠对应 · 可手动校正',paragraph:'旧版整段对应 · 建议重译',phrase:'词句对应 · 可校正',manual:'已手动校正',position:'按页面位置同步'};
const colors = ['#edba39','#57b995','#7899e6','#e98eaa'];
function Logo(){return <div className="brand-symbol"><svg viewBox="0 0 36 40" fill="none" aria-hidden="true"><path className="logo-back" opacity=".7" d="M3 4a3 3 0 0 1 3-3h19a3 3 0 0 1 3 3v29H6a3 3 0 0 1-3-3Z"/><path className="logo-middle" d="M7 7a3 3 0 0 1 3-3h19v32H10a3 3 0 0 1-3-3Z"/><path className="logo-front" d="M12 10a3 3 0 0 1 3-3h18v30H15a3 3 0 0 1-3-3Z"/><path className="logo-line" d="M18 15h9m-9 5h9m-9 5h6" strokeWidth="1.5" strokeLinecap="round"/></svg></div>;}
function Action({label,children,onClick,disabled,active,className=''}:{label:string;children:React.ReactNode;onClick?:()=>void;disabled?:boolean;active?:boolean;className?:string}){return <button title={label} aria-label={label} disabled={disabled} onClick={onClick} aria-pressed={active} className={`icon-button ${active?'selected':''} ${className}`}>{children}</button>;}

export default function App(){
  const [notesHome,setNotesHome]=useState(false),[researchSettings,setResearchSettings]=useState(false),[layout,setLayout]=useState<'dual'|'notes'>('dual'),[noteSide,setNoteSide]=useState<Side>('en'),[noteWidth,setNoteWidth]=useState(440),[excerpt,setExcerpt]=useState<{excerpts:Excerpt[];capture?:Capture;formula?:boolean}|null>(null),[excerptId,setExcerptId]=useState('');
  useEffect(()=>{applyAppearance();const apply=()=>{applyAppearance();setTheme(localStorage.getItem('theme')==='dark'?'dark':'light');};window.addEventListener('storage',apply);window.addEventListener('appearance',apply);return()=>{window.removeEventListener('storage',apply);window.removeEventListener('appearance',apply);};},[]);
  const [librarySource,setLibrarySource]=useState<'local'|'zotero'>(()=>localStorage.getItem('library-source')==='zotero'?'zotero':'local');
  useEffect(()=>localStorage.setItem('library-source',librarySource),[librarySource]);
  const [libraryOpen,setLibraryOpen]=useState(true),[libraryRefresh,setLibraryRefresh]=useState(0);
  const [focusUpdates,setFocusUpdates]=useState(false);
  const [update,setUpdate]=useState<UpdateState|null>(null);
  useEffect(()=>{const off=window.pdfsandwich.onUpdate(setUpdate);void window.pdfsandwich.call<UpdateState>('updateState').then(setUpdate);return off;},[]);
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('theme')==='dark'?'dark':'light');
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('theme',theme);},[theme]);
  const [state,setState]=useState<State>(initial),[tool,setTool]=useState<Tool>('select'),[color,setColor]=useState(colors[0]),[zoomState,setZoomState]=useState({source:'',value:1}),[synced,setSynced]=useState(true),[page,setPage]=useState(0),[pageInput,setPageInput]=useState('1');
  const [panel,setPanel]=useState<'outline'|'annotations'|'search'|null>('outline'),[settingsOpen,setSettingsOpen]=useState(false),[selected,setSelected]=useState<string|null>(null),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(''),[exportOpen,setExportOpen]=useState(false);
  const [query,setQuery]=useState(''),[matches,setMatches]=useState<Match[]>([]),[searching,setSearching]=useState(false);
  const [correcting,setCorrecting]=useState<string|null>(null);
  const left=useRef<ReaderHandle>(null),right=useRef<ReaderHandle>(null),pageTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),searchId=useRef(0),noticeTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const navigation=useRef(0),navigating=useRef(false);
  const stateRef=useRef(state);stateRef.current=state;
  const doc=state.doc,mark=doc?.annotations.find(a=>a.id===selected);
  useEffect(()=>{if(doc)setLibrarySource(doc.zotero?'zotero':'local');},[doc?.sourceUrl]);
  const reading=useRef<{documentUrl:string;page:number;fraction:number;zoom:number}|null>(null);
  if(doc&&reading.current?.documentUrl!==doc.sourceUrl)reading.current={documentUrl:doc.sourceUrl,page:doc.currentPage,fraction:doc.currentFraction,zoom:doc.viewZoom};
  const zoom=doc&&zoomState.source===doc.sourceUrl?zoomState.value:doc?.viewZoom??1;
  async function call<T=unknown>(action:string,args?:unknown):Promise<T|undefined>{try{return await window.pdfsandwich.call<T>(action,args);}catch(e){setError((e as Error).message.replace(/^Error invoking remote method '[^']+': Error: /,''));}}
  const notify=(message:string)=>{setNotice(message);clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setNotice(''),6000);};
  useEffect(()=>{void window.pdfsandwich.call<State>('state').then(setState);return window.pdfsandwich.onState(setState);},[]);
  useEffect(()=>{clearTimeout(pageTimer.current);if(doc){setNotesHome(false);setLibraryOpen(false);setPage(doc.currentPage);setPageInput(String(doc.currentPage+1));setSelected(null);setMatches([]);setSearching(false);searchId.current++;void call('page',reading.current);}},[doc?.sourceUrl]);
  useEffect(()=>setPageInput(String(page+1)),[page]);
  function rememberReading(){clearTimeout(pageTimer.current);const position=reading.current;pageTimer.current=setTimeout(()=>void call('page',position),250);}
  const openLibraryDocument=async(id:string)=>{setBusy('正在读取文档…');clearTimeout(pageTimer.current);if(reading.current)await call('page',reading.current);const result=await call('libraryOpen',{id});if(result){setNotesHome(false);setLibraryOpen(false);}setBusy('');};
  const open=async(path?:string)=>{setBusy('正在导入文档…');const result=await call<{imported:string[];errors:{name:string;error:string}[]}>('libraryImport',{paths:path?[path]:undefined});setBusy('');if(result?.errors.length)setError(result.errors.map(item=>`${item.name}：${item.error}`).join('；'));if(result?.imported.length)await openLibraryDocument(result.imported[0]);setLibraryRefresh(value=>value+1);};
  function showLibrary(){setNotesHome(false);clearTimeout(pageTimer.current);if(reading.current)void call('page',reading.current);setLibraryOpen(true);setLibraryRefresh(value=>value+1);setSelected(null);setCorrecting(null);}

  const save=async()=>{setBusy('正在保存批注…');const result=await call<{backup:string}>('save');setBusy('');if(result)notify('批注已保存到原 PDF，原文件备份已创建。');};
  function position(side:Side,next:number,fraction:number){if(!reading.current||navigating.current)return;setPage(next);if(synced)(side==='en'?right:left).current?.go(next,fraction);reading.current={...reading.current,page:next,fraction};rememberReading();}
  function go(next:number){navigation.current++;navigating.current=false;if(!doc||!reading.current)return;clearTimeout(pageTimer.current);next=Math.max(0,Math.min(doc.pages.length-1,next));setPage(next);left.current?.go(next);right.current?.go(next);reading.current={...reading.current,page:next,fraction:0};void call('page',reading.current);}
  function changeZoom(update:(value:number)=>number,x=.5,y=.5){if(!doc||!reading.current)return;const value=Math.max(.5,Math.min(3,Math.round(update(reading.current.zoom)*1000)/1000));if(value===reading.current.zoom)return;left.current?.captureZoomAnchor(x,y);right.current?.captureZoomAnchor(x,y);reading.current={...reading.current,zoom:value};setZoomState({source:doc.sourceUrl,value});rememberReading();}
  function selectMark(id:string){setSelected(id);setPanel('annotations');const item=doc?.annotations.find(m=>m.id===id);if(item)go(item.page);}
  useEffect(()=>setCorrecting(null),[doc?.sourceUrl]);
  async function addMark(item:Mark|Mark[]){
    if(Array.isArray(item)){
      if(correcting){setError('手动校正时请只选择同一页的对应文字。');return;}
      await call('annotate',{items:item,documentUrl:doc?.sourceUrl});return;
    }
    if(correcting){const result=await call('correctAnnotation',{id:correcting,side:item.origin,page:item.page,geometry:item[item.origin]});if(result){setCorrecting(null);setTool('select');notify('对应位置已校正，Ctrl+S 保存到原 PDF。');}return;}
    await call('annotate',{item,documentUrl:doc?.sourceUrl});if(item.kind==='note'){setSelected(item.id);setPanel('annotations');}
  }
  async function search(){const id=++searchId.current;if(!query.trim()||!doc)return;setSearching(true);setMatches([]);let start:number|null=0;let found:Match[]=[];while(start!==null&&id===searchId.current){const result:{matches:Match[];next:number|null}|undefined=await call('search',{query:query.trim(),start});if(!result)break;if(id!==searchId.current)return;found=[...found,...result.matches];setMatches(found);start=result.next;}if(id===searchId.current)setSearching(false);}
  useEffect(()=>{const key=(e:KeyboardEvent)=>{
    const editing=['INPUT','TEXTAREA'].includes((e.target as HTMLElement).tagName);if(editing&&e.target instanceof Element&&e.target.closest('.notes-panel'))return;
    if(e.ctrlKey||e.metaKey){if(e.key.toLowerCase()==='o'){e.preventDefault();void open();}else if(e.key.toLowerCase()==='s'){e.preventDefault();void save();}else if(e.key.toLowerCase()==='f'){e.preventDefault();if(libraryOpen)document.querySelector<HTMLInputElement>('.library-search input')?.focus();else setPanel('search');}else if(e.key.toLowerCase()==='z'&&!editing){e.preventDefault();void call(e.shiftKey?'redo':'undo');}else if(e.key==='+'||e.key==='='){e.preventDefault();changeZoom(z=>z+.1);}else if(e.key==='-'){e.preventDefault();changeZoom(z=>z-.1);}else if(e.key==='0'){e.preventDefault();changeZoom(()=>1);}}
    else if(!editing&&!libraryOpen){if(e.key==='Escape'){setSelected(null);setCorrecting(null);setSettingsOpen(false);setTool('select');}if(e.key==='ArrowRight')go(page+1);if(e.key==='ArrowLeft')go(page-1);}
  };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[doc,page,libraryOpen]);
  async function excerptMarks(items:Mark[]){setBusy('正在读取双语摘录…');const values=await call<Excerpt[]>('researchExcerpt',{items});setBusy('');if(values)setExcerpt({excerpts:values});}
  async function capture(side:Side,page:number,rect:Rect,formula:boolean){setTool('select');const value=await call<Capture>('researchCapture',{side,page,rect,formula});if(value&&!formula){if(await call('researchCopyImage',{clipId:value.id}))notify('截图已复制，可粘贴到笔记或 Obsidian');return;}if(value)setExcerpt({capture:value,formula,excerpts:[{source:side==='en'?value.text:'',translation:side==='zh'?value.text:'',page,rects:side==='en'?[rect]:[]}]});}
  function locate(p:number,rect?:Rect,annotationId?:string,documentId?:string){
    const token=++navigation.current;navigating.current=true;clearTimeout(pageTimer.current);
    setNotesHome(false);setLibraryOpen(false);setLayout('dual');setSelected(annotationId||null);
    setTimeout(()=>{
      if(navigation.current!==token)return;
      const current=stateRef.current.doc;
      if(!current||!current.pages[p]||documentId&&current.libraryId!==documentId){navigating.current=false;return;}
      const fraction=rect?Math.max(0,(rect[1]-40)/current.pages[p].height):0;
      reading.current={documentUrl:current.sourceUrl,page:p,fraction,zoom:reading.current?.zoom||current.viewZoom};
      left.current?.go(p,fraction);right.current?.go(p,fraction);setPage(p);void call('page',reading.current);
      requestAnimationFrame(()=>requestAnimationFrame(()=>{if(navigation.current===token)navigating.current=false;}));
    },200);
  }
  useEffect(()=>window.pdfsandwich.onEvent(event=>{if(event.type==='navigate'&&event.page!==undefined)locate(event.page,event.rect,event.annotationId,event.documentId);}),[]);
  useEffect(()=>{if(!doc)return;const timer=setTimeout(()=>{if(navigating.current)return;const position=reading.current;if(position){left.current?.go(position.page,position.fraction);right.current?.go(position.page,position.fraction);}},140);return()=>clearTimeout(timer);},[layout,noteSide]);
  const ready=doc?Object.values(doc.translations).filter(p=>p.status==='ready').length:0;
  const tools:[Tool,React.ReactNode,string][]=[['select',<MousePointer2 size={17}/>,'选择文字'],['highlight',<Highlighter size={17}/>,'高亮文字'],['underline',<Underline size={17}/>,'下划线'],['ink',<PenLine size={17}/>,'手绘记号'],['note',<MessageSquare size={17}/>,'添加批注'],['capture',<Camera size={17}/>,'框选截图到剪贴板'],['formula',<Sigma size={17}/>,'框选公式转 LaTeX']];
  return <div className="app" onDragOver={e=>{e.preventDefault();}} onDrop={e=>{e.preventDefault();const file=e.dataTransfer.files[0];if(file)void open(window.pdfsandwich.pathForFile(file));}}>
    <header className="app-header">
      <div className="brand"><Logo/><strong>PDFSandwich</strong></div>
      <nav className="view-tabs" aria-label="主视图">
        <button className={libraryOpen&&!notesHome&&librarySource==='local'?'active':''}
          onClick={()=>{setLibrarySource('local');showLibrary();}}><LibraryBig size={16}/>文献库</button>
        <button className={libraryOpen&&!notesHome&&librarySource==='zotero'?'active':''}
          onClick={()=>{setLibrarySource('zotero');showLibrary();}}><Database size={16}/>Zotero</button>
        <button disabled={!doc} className={!libraryOpen&&!notesHome?'active':''}
          onClick={()=>{setNotesHome(false);setLibraryOpen(false);}}><BookOpenText size={16}/>阅读</button>
        <button className={notesHome?'active':''}
          onClick={()=>{setNotesHome(true);setLibraryOpen(true);}}><NotebookText size={16}/>笔记</button>
      </nav>
      <div className="header-document">{doc && <>
        <FileText size={15}/><span title={doc.path}>{doc.name}</span>
        {doc.dirty && <i className="unsaved-dot" title="有未写入 PDF 的批注"/>}
      </>}</div>
      <button className="button secondary compact" onClick={()=>void open()}><FolderOpen size={16}/>打开 PDF</button>
      {update&&['available','downloading','downloaded'].includes(update.status)&&
        <button className="update-badge" onClick={()=>{setFocusUpdates(true);setSettingsOpen(true);}}>
          {update.status==='downloading'?'更新 '+Math.floor(update.percent)+'%':update.status==='downloaded'?'重启更新':'发现新版本'}
        </button>}
      <div className="header-actions">
        <Action label={theme==='light'?'切换深色主题':'切换浅色主题'} onClick={()=>setTheme(theme==='light'?'dark':'light')}>
          {theme==='light'?<Moon size={18}/>:<Sun size={18}/>}
        </Action>
        <Action label="阅读与笔记设置" onClick={()=>setResearchSettings(true)}><Settings2 size={18}/></Action>
        <Action label="翻译与应用设置" onClick={()=>{setFocusUpdates(false);setSettingsOpen(true);}}><SettingsIcon size={18}/></Action>
      </div>
    </header>
    <div className="toolbar" hidden={libraryOpen||!doc}><div className="toolbar-group"><Action label="显示或隐藏侧栏" active={!!panel} onClick={()=>setPanel(panel?null:'outline')}>{panel?<PanelLeftClose size={17}/>:<PanelLeftOpen size={17}/>}</Action><Action label="全文搜索 Ctrl+F" active={panel==='search'} disabled={!doc} onClick={()=>setPanel('search')}><Search size={17}/></Action></div><div className="toolbar-group tools">{tools.map(([id,icon,label])=><Action key={id} label={label} active={tool===id} disabled={!doc} onClick={()=>setTool(id)}>{icon}</Action>)}<ReaderSignals active={!!doc&&!libraryOpen&&!notesHome&&!settingsOpen&&!researchSettings&&!excerpt&&!busy&&!correcting} viewKey={`${doc?.sourceUrl||''}:${zoom}:${layout}:${noteSide}`}/><span className="color-divider"/>{colors.map(c=><button key={c} aria-label={`标记颜色 ${c}`} title="标记颜色" className={`color-dot ${c===color?'chosen':''}`} style={{background:c}} onClick={()=>setColor(c)}/>)}</div><div className="toolbar-group"><Action label="撤销 Ctrl+Z" disabled={!state.canUndo} onClick={()=>void call('undo')}><Undo2 size={16}/></Action><Action label="重做 Ctrl+Shift+Z" disabled={!state.canRedo} onClick={()=>void call('redo')}><Redo2 size={16}/></Action></div><div className="toolbar-spacer"/><div className="layout-switch"><Action label="双栏原文译文" active={layout==='dual'} onClick={()=>setLayout('dual')}><Columns2 size={17}/></Action><Action label="PDF 与笔记" active={layout==='notes'} onClick={()=>{setLayout('notes');setPanel(null);}}><NotebookPen size={17}/></Action></div><div className="toolbar-group zoom-controls"><Action label="缩小 Ctrl+-" disabled={!doc} onClick={()=>changeZoom(z=>z-.1)}><Minus size={16}/></Action><button className="zoom-value" disabled={!doc} title="恢复适合页宽 Ctrl+0" onClick={()=>changeZoom(()=>1)}>{zoom===1?'适合页宽':`${Math.round(zoom*100)}%`}</button><Action label="放大 Ctrl++" disabled={!doc} onClick={()=>changeZoom(z=>z+.1)}><Plus size={16}/></Action></div><Action label="关闭当前文献" disabled={!!busy} onClick={()=>void call('closeDocument')}><X size={16}/></Action><button className="button save-button" disabled={!doc?.dirty||!!busy} onClick={()=>void save()}><Save size={15}/>保存原 PDF</button></div>
    {notesHome&&<div className="notes-home"><NotesPanel onSettings={()=>setResearchSettings(true)}/></div>}
    {librarySource==='zotero' && <Activity mode={!notesHome&&(libraryOpen||!doc) ? 'visible' : 'hidden'}>
      <ZoteroLibrary onError={setError} onOpen={async reference=>{
        setBusy('正在打开 Zotero 附件…');
        try { await window.pdfsandwich.call('zoteroOpen',reference); }
        finally { setBusy(''); }
      }}/>
    </Activity>}
    {!notesHome&&(libraryOpen||!doc)&&librarySource==='local'&&<LibraryView refresh={libraryRefresh} onOpen={openLibraryDocument} onError={setError} onNotify={notify} onNote={async(id)=>{await openLibraryDocument(id);setLayout('notes');setPanel(null);}}/>}
    {doc&&<main className="workspace" hidden={libraryOpen||notesHome}>
      {panel&&<aside className="sidebar"><div className="sidebar-tabs"><button className={panel==='outline'?'active':''} onClick={()=>setPanel('outline')}><List size={15}/>目录</button><button className={panel==='annotations'?'active':''} onClick={()=>setPanel('annotations')}><MessageSquare size={15}/>批注 <b>{doc.annotations.length}</b></button><Action label="关闭侧栏" onClick={()=>setPanel(null)}><X size={15}/></Action></div><div className="sidebar-content">
        {panel==='outline'&&<><div className="document-card"><div className="small-eyebrow">当前文档</div><strong>{doc.name}</strong><span>{doc.pages.length} 页 · {(doc.size/1048576).toFixed(1)} MB</span></div><div className="small-eyebrow section-label">文档目录</div>{doc.outline.length?doc.outline.map(([level,title,p],i)=><button key={i} className={`outline-row ${p===page+1?'current':''}`} style={{paddingLeft:12+Math.min(level-1,4)*12}} onClick={()=>go(p-1)}><span>{title}</span><small>{p}</small></button>):<div className="sidebar-empty"><List size={25}/><p>这份 PDF 没有内置目录</p><small>使用底部页码或搜索快速定位</small></div>}</>}
        {panel==='annotations'&&<><div className="small-eyebrow section-label">全部批注</div>{doc.annotations.length?doc.annotations.map(item=><button key={item.id} className={`annotation-card ${selected===item.id?'active':''}`} onClick={()=>selectMark(item.id)}><div><i style={{background:item.color}}/><strong>{names[item.kind]}</strong><span>第 {item.page+1} 页</span></div><p>{item.content||item.selectedText||'点击查看或添加批注'}</p><small>{accuracy[item.accuracy]||item.accuracy}</small></button>):<div className="sidebar-empty"><PenLine size={25}/><p>暂无批注</p><small>选择顶部工具，在任一侧进行批注</small></div>}</>}
        {panel==='search'&&<><form className="search-box" onSubmit={e=>{e.preventDefault();void search();}}><Search size={16}/><input autoFocus aria-label="搜索 PDF 原文" placeholder="搜索英文原文…" value={query} onChange={e=>setQuery(e.target.value)}/><button type="submit" title="开始搜索"><ChevronRight size={17}/></button></form><div className="search-summary">{searching?<><LoaderCircle size={13} className="spin"/> 正在逐批搜索…</>:`${matches.length} 个匹配页面`}</div>{matches.map(item=><button key={item.page} className="search-result" onClick={()=>go(item.page)}><span>第 {item.page+1} 页 · {item.rects.length} 处</span><p>{item.text}</p></button>)}</>}
      </div><div className="sidebar-bottom"><div><span>中文翻译</span><strong>{ready} / {doc.pages.length} 页</strong></div><div className="progress-track"><i style={{width:`${ready/doc.pages.length*100}%`}}/></div><small>{state.translating?`正在翻译 · 队列剩余 ${state.queued} 页`:doc.zotero?'译文随阅读会话清理':'翻译结果缓存在本机'}</small></div></aside>}
      <section className="reading-desk"><div className="pane-headings" hidden={layout!=='dual'}><div><span className="language-badge">{doc.translationProfile?.kind==='chinese'?'中':'PDF'}</span><strong>原文</strong><small>Original</small></div><button className={`sync-toggle ${synced?'active':''}`} onClick={()=>{setSynced(!synced);if(!synced)go(page);}} title="切换左右同步滚动">{synced?<Link2 size={15}/>:<Unlink size={15}/>} {synced?'同步阅读':'独立阅读'}</button><div><span className="language-badge zh">中</span><strong>中文译文</strong><small>Translation</small><div className="translation-actions">{doc.translations[page]?.status==='ready'&&<button onClick={()=>void call('translate',{page,force:true})}>重译本页</button>}{state.translating?<Action label="暂停翻译队列" onClick={()=>void call('stop')}><Pause size={15}/></Action>:<button disabled={['chinese','needs-ocr','no-text'].includes(doc.translationProfile?.kind||'')} onClick={()=>void call('translate',{all:true})}>翻译整本</button>}{!doc.zotero&&<div className="export-wrap"><Action label="导出译文" onClick={()=>setExportOpen(!exportOpen)}><Download size={16}/></Action>{exportOpen&&<div className="dropdown"><button onClick={()=>{setExportOpen(false);void call('export',{mode:'chinese'});}}>导出中文 PDF</button><button onClick={()=>{setExportOpen(false);void call('export',{mode:'bilingual'});}}>导出中英交替页 PDF</button></div>}</div>}</div></div></div><div className="translation-quality" hidden={!doc.translations[page]?.warnings}>此页有 {doc.translations[page]?.warnings} 处译文未通过检查，已保留相应英文。可调整术语或更换引擎后重译。</div><div className={`reader-columns layout-${layout}`}>{(layout==='notes'?[noteSide]:['en','zh'] as Side[]).map(side=><Reader key={side} ref={side==='en'?left:right} doc={doc} side={side} paired={layout==='dual'} theme={theme} zoom={zoom} tool={tool} color={color} marks={doc.annotations} matches={matches} onPosition={(p,f)=>position(side,p,f)} onWheelZoom={(factor,x,y)=>changeZoom(value=>value*factor,x,y)} onExcerpt={items=>void excerptMarks(items)} onCapture={capture} onMark={item=>void addMark(item)} onSelectMark={selectMark} onTranslate={p=>void call('translate',{page:p})} onError={setError}/>)}</div><footer className="reader-footer"><div className="save-status">{doc.dirty?<><span className="status-dot amber"/>草稿已保存 · Ctrl+S 写入原 PDF</>:<><Check size={13}/>批注已写入原 PDF</>}</div><div className="page-controls"><Action label="上一页" disabled={page===0} onClick={()=>go(page-1)}><ChevronLeft size={16}/></Action><form onSubmit={e=>{e.preventDefault();const n=Number(pageInput);if(Number.isInteger(n))go(n-1);}}><input aria-label="当前页码" value={pageInput} onChange={e=>setPageInput(e.target.value)} onBlur={()=>setPageInput(String(page+1))}/><span>/ {doc.pages.length}</span></form><Action label="下一页" disabled={page===doc.pages.length-1} onClick={()=>go(page+1)}><ChevronRight size={16}/></Action></div><div className="footer-right">{doc.zotero?<span className="reader-auto-save">译文仅保留至关闭文献</span>:state.settings.saveTranslation&&<button className="reader-auto-save" onClick={()=>void call('translationReveal')} title={doc.autoSave?.path||'译文将保存在文献库中的原 PDF 旁'}>{doc.autoSave?.status==='saving'?'正在保存译文…':doc.autoSave?.status==='saved'?'译文已保存':doc.autoSave?.status==='error'?'译文保存失败':'译文自动保存已开启'}</button>}<span className="status-dot"/>{state.settings.provider==='local'?(state.settings.localEngine==='hy'?'本地高质量 · 免费':'本地轻量 · 免费'):state.settings.model}</div></footer></section>{layout==='notes'&&<><div className="notes-resizer" role="separator" aria-label="调整笔记宽度" aria-orientation="vertical" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setNoteWidth(Math.max(320,Math.min(innerWidth*.6,innerWidth-e.clientX)));}} onPointerUp={e=>e.currentTarget.releasePointerCapture(e.pointerId)}/><aside className="reader-notes" style={{width:noteWidth}}><div className="note-pdf-side"><span>阅读 PDF</span><button className={noteSide==='en'?'active':''} onClick={()=>setNoteSide('en')}>原文</button><button className={noteSide==='zh'?'active':''} onClick={()=>setNoteSide('zh')}>译文</button></div><NotesPanel documentId={doc.libraryId} excerptId={excerptId} onClose={()=>setLayout('dual')} onSettings={()=>setResearchSettings(true)}/></aside></>}
    </main>}
    {!libraryOpen&&correcting&&<div className="correction-banner">请在同一页的另一侧选择准确对应的文字。<button onClick={()=>{setCorrecting(null);setTool('select');}}>取消</button></div>}
    {!libraryOpen&&mark&&!correcting&&<div className="note-editor"><div className="note-editor-title"><span><i style={{background:mark.color}}/>{names[mark.kind]} · 第 {mark.page+1} 页</span><Action label="关闭批注编辑" onClick={()=>setSelected(null)}><X size={16}/></Action></div>{mark.selectedText&&<blockquote>{mark.selectedText}</blockquote>}<textarea key={mark.id} autoFocus={mark.kind==='note'} aria-label="批注内容" placeholder="写下你的想法…" defaultValue={mark.content} onBlur={e=>{if(e.target.value!==mark.content)void call('editAnnotation',{id:mark.id,content:e.target.value});}}/><div className="note-editor-bottom"><span>{accuracy[mark.accuracy]}</span><button className="correct-mark" onClick={()=>{void excerptMarks([mark]);setSelected(null);}}>加入笔记</button>{['highlight','underline'].includes(mark.kind)&&<button className="correct-mark" onClick={()=>{setCorrecting(mark.id);setTool(mark.kind as Tool);go(mark.page);}}>校正对应位置</button>}<Action label="删除此标记" onClick={()=>{void call('editAnnotation',{id:mark.id,remove:true});setSelected(null);}}><Trash2 size={15}/></Action></div></div>}
    {!doc?.zotero&&state.settings.saveTranslation&&doc?.autoSave?.status==='error'&&<div className="auto-save-error" role="alert"><span>译文保存失败：{doc.autoSave.error}</span><button onClick={()=>void call('translationSaveRetry')}>重试</button><button onClick={()=>void call('translationSaveRetry',{copy:true})}>另存副本</button></div>}
    {researchSettings&&<ResearchSettings onClose={()=>setResearchSettings(false)}/>}
    {excerpt&&<ExcerptDialog {...excerpt} onClose={()=>setExcerpt(null)} onSaved={id=>{setExcerptId(id);setLayout('notes');setPanel(null);notify('摘录已保存到文献笔记');}}/>}
    {settingsOpen&&<SettingsDialog focusUpdates={focusUpdates} update={update} onUpdateAction={async action=>{if(action==='updateInstall'&&reading.current){clearTimeout(pageTimer.current);await call('page',reading.current);}void call(action);}} onUpdatePreference={async enabled=>{const previous=update;setUpdate(value=>value?{...value,autoCheck:enabled}:value);const result=await call<UpdateState>('updatePreference',{enabled});setUpdate(result??previous);}} settings={state.settings} onClose={()=>setSettingsOpen(false)} onSave={async(value)=>{const result=await window.pdfsandwich.call<Settings>('settings',value);notify('翻译设置已保存');return result;}} onTest={()=>window.pdfsandwich.call<{text:string}>('testConnection')}/>}
    <UpdateProgress update={update}/>
    {notice&&<div className="toast"><Check size={17}/>{notice}</div>}{error&&<div className="error-banner" role="alert"><span>{error}</span><Action label="关闭错误提示" onClick={()=>setError('')}><X size={16}/></Action></div>}{busy&&<div className="busy-overlay"><LoaderCircle className="spin" size={22}/><span>{busy}</span></div>}
  </div>;
}

function SettingsDialog({settings,onClose,onSave,onTest,update,onUpdateAction,onUpdatePreference,focusUpdates}:{focusUpdates:boolean;update:UpdateState|null;onUpdateAction:(action:string)=>void;onUpdatePreference:(enabled:boolean)=>void;settings:Settings;onClose:()=>void;onSave:(value:unknown)=>Promise<Settings>;onTest:()=>Promise<{text:string}>}){
  const [form,setForm]=useState({...settings,key:''}),[working,setWorking]=useState(false),[result,setResult]=useState(''),[error,setError]=useState('');
  async function submit(test=false){setWorking(true);setError('');setResult('');try{const saved=await onSave(form);setForm({...saved,key:''});if(test){const answer=await onTest();setResult(answer.text);}else onClose();}catch(e){setError((e as Error).message);}finally{setWorking(false);}}
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!working)onClose();}}>
    <section className="settings-modal" role="dialog" aria-label="翻译设置">
      <div className="modal-title"><div><h2>翻译与应用设置</h2></div><Action label="关闭设置" onClick={onClose}><X size={20}/></Action></div>
      <p className="modal-description">翻译正文时保留原有公式和图片。</p>
      <div className="provider-cards">
        <button className={form.provider==='local'?'active':''} onClick={()=>setForm({...form,provider:'local'})}><HardDrive size={21}/><strong>本地免费翻译</strong><span>离线运行 · 无按量费用</span>{form.provider==='local'&&<Check size={15}/>}</button>
        <button className={form.provider==='api'?'active':''} onClick={()=>setForm({...form,provider:'api'})}><Cloud size={21}/><strong>云端 API</strong><span>自选服务 · 按服务计费</span>{form.provider==='api'&&<Check size={15}/>}</button>
      </div>
      {form.provider==='local'?<div className="local-model-card"><div><span className="status-dot"/><strong>本地翻译引擎</strong><span className="pill">无需 API Key</span></div><label>模型<select aria-label="本地翻译模型" value={form.localEngine} onChange={e=>setForm({...form,localEngine:e.target.value as Settings['localEngine']})}><option value="hy">高质量 · HY-MT 1.8B（推荐）</option><option value="argos">轻量 · Argos 1.9</option></select></label>{form.localEngine==='hy'?<><p>专用中英翻译模型，支持显卡加速和术语表。首次下载约 1.1 GB 模型与 33 MB 运行时，另需排版资源。</p><small>模型只需下载一次，支持并行下载和断点续传。词语对齐模型在首次标记时按需准备；之后可离线使用。</small></>:<><p>CPU 轻量模型，语言包约 67 MB。适合设备资源有限时使用。</p><small>学术术语和复杂句子质量较弱；术语提示功能需使用高质量引擎或云端服务。</small></>}</div>:<>
        <div className="provider-buttons"><button className={form.baseUrl.includes('googleapis')?'active':''} onClick={()=>setForm({...form,baseUrl:'https://generativelanguage.googleapis.com/v1beta/openai',model:'gemini-2.5-flash-lite',key:''})}>Gemini 免费额度</button><button className={form.baseUrl.includes('deepseek')?'active':''} onClick={()=>setForm({...form,baseUrl:'https://api.deepseek.com',model:'deepseek-flash',key:''})}>DeepSeek</button><button className={form.baseUrl.includes('localhost')?'active':''} onClick={()=>setForm({...form,baseUrl:'http://localhost:11434/v1',model:'qwen3:8b',key:'local'})}>本地 Ollama</button></div>
        {form.baseUrl.includes('googleapis')&&<p className="privacy-caption">需自行在 Google AI Studio 获取密钥；免费层有地区与额度限制，免费层数据可能用于改进产品。是否收费取决于你在服务商处的项目配置。</p>}
        <label>服务地址<input value={form.baseUrl} onChange={e=>setForm({...form,baseUrl:e.target.value})} placeholder="https://api.deepseek.com"/></label>
        <label>模型名称<input value={form.model} onChange={e=>setForm({...form,model:e.target.value})} placeholder="填写服务提供的模型 ID"/></label>
        <label>API Key <span>{form.hasKey?'已保存 · 留空保留现有密钥':'仅保存在这台电脑'}</span><input type="password" value={form.key} onChange={e=>setForm({...form,key:e.target.value})} placeholder={form.hasKey?'••••••••••••••••':'输入 API Key'} autoComplete="off"/></label>
        <p className="privacy-caption">待翻译的正文、相邻段落和少量文档开头会发送至所选服务，用于理解上下文。</p>
      </>}
      <label className="checkbox-label"><input type="checkbox" checked={form.useGlossary} onChange={e=>setForm({...form,useGlossary:e.target.checked})}/><div><strong>计算机 / 机器人学术语表</strong><small>例如 self-attention → 自注意力、twist → 运动旋量。术语提示有助于一致性，不能保证每次都正确。</small></div></label>
      <label>自定义术语 <span>每行：英文 = 中文；优先于内置词表</span><textarea className="glossary-input" aria-label="自定义术语" value={form.glossary} onChange={e=>setForm({...form,glossary:e.target.value})} placeholder={'embedding = 嵌入\nrigid body = 刚体'} rows={3}/></label>
      <label className="checkbox-label"><input type="checkbox" checked={form.autoTranslate} onChange={e=>setForm({...form,autoTranslate:e.target.checked})}/><div><strong>随阅读自动翻译</strong><small>优先当前页与相邻页面，Zotero 译文在关闭文献后清理。{form.provider==='api'?'会使用你的 API 额度。':''}</small></div></label>
      <label className="checkbox-label"><input type="checkbox" checked={form.saveTranslation} onChange={e=>setForm({...form,saveTranslation:e.target.checked})}/><div><strong>自动保存中文 PDF</strong><small>仅限本地文献库。译文逐页保存为同目录下的 .zh.pdf，未翻译页保留英文。</small></div></label>
      <div className="settings-note"><BookOpen size={18}/><span>针对可选中文字的 PDF，不启用 OCR。译文与原文按页同步，批注文字保持原样。</span></div>
      <UpdatePanel focus={focusUpdates} update={update} onAction={onUpdateAction} onPreference={onUpdatePreference}/>
      {result&&<div className="connection-result">{result}</div>}{error&&<div className="connection-error">{error}</div>}
      <div className="modal-actions">{form.provider==='api'?<button className="button secondary" disabled={working} onClick={()=>void submit(true)}>{working?<LoaderCircle size={15} className="spin"/>:<Link2 size={15}/>}保存并测试连接</button>:<span className="local-footer"><HardDrive size={15}/> 在你的电脑上运行</span>}<button className="button primary" disabled={working} onClick={()=>void submit()}>保存设置</button></div>
    </section>
  </div>;
}
