const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {ZoteroClient,parseLink,noteDocumentId,fromNoteDocumentId}=require('../electron/zotero.cjs');
const {ReadingSessions}=require('../electron/reading-session.cjs');
const attachment={key:'ABCD1234',data:{itemType:'attachment',contentType:'application/pdf',linkMode:'linked_file',parentItem:'EFGH5678',filename:'Paper.pdf'}};
const parent={key:'EFGH5678',data:{title:'A paper',creators:[{firstName:'Jane',lastName:'Doe'}],date:'2026-11-19',collections:['COLL1234'],tags:[{tag:'AI'}]}};
const response=(data,status=200,headers={})=>({text:typeof data==='string'?data:JSON.stringify(data),status,headers});

test('Zotero links validate attachment identity and preserve the requested page',()=>{
  const ref={library:'groups/123',key:'ABCD1234',serverId:'instance-test_1'};
  assert.deepEqual(fromNoteDocumentId(noteDocumentId(ref)),ref);
  assert.deepEqual(parseLink('pdfsandwich://zotero/groups/123/ABCD1234?page=5&server=instance-test_1'),{...ref,page:4});
  assert.deepEqual(parseLink('pdfsandwich://zotero/users/0/ABCD1234'),{library:'users/0',key:'ABCD1234'});
  for(const link of ['https://zotero/users/0/ABCD1234','pdfsandwich://zotero/users/1/ABCD1234','pdfsandwich://zotero/users/0/../../foo','pdfsandwich://zotero/users/0/ABCD1234?page=0','pdfsandwich://zotero/users/0/ABCD1234?page=1.5'])assert.throws(()=>parseLink(link));
});

test('Zotero catalog joins parent metadata and paginates collections without reading notes',async()=>{
  const calls=[];
  const client=new ZoteroClient({request:async(route,{serverId})=>{
    calls.push(route);
    if(calls.length>1)assert.equal(serverId,'test-instance');
    const data=route.includes('itemType=attachment')?[attachment,{key:'HTML1234',data:{itemType:'attachment',contentType:'text/html'}}]:route.includes('/collections')?[{key:'COLL1234',data:{name:'AI',parentCollection:false}}]:[parent];
    return response(data,200,{'zotero-server-id':'test-instance'});
  }});
  const result=await client.snapshot({library:'users/0'});
  assert.equal(result.documents.length,1);
  assert.deepEqual(result.documents[0].tags,['AI']);
  assert.equal(result.documents[0].authors,'Jane Doe');
  assert.equal(result.documents[0].year,'2026');
  assert.deepEqual(result.documents[0].collections,['COLL1234']);
  assert.ok(calls.every(route=>!route.includes('note')));
});

test('Zotero resolves the original attachment including legacy file redirects and missing files',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pdfsandwich-zotero-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'paper with 空格.pdf');await fs.writeFile(file,'%PDF-fixture');
  let remote=false,legacy=false;
  const client=new ZoteroClient({request:async route=>{
    if(route.endsWith('/file/view/url'))return legacy?response('',404):response(remote?'https://example.com/file.pdf':pathToFileURL(file).href);
    if(route.endsWith('/file'))return response('',302,{location:pathToFileURL(file).href});
    return response(route.endsWith('/EFGH5678')?parent:attachment);
  }});
  assert.equal((await client.resolve({key:'ABCD1234'})).path,file);
  remote=true;await assert.rejects(client.resolve({key:'ABCD1234'}),/本地 PDF/);
  legacy=true;assert.equal((await client.resolve({key:'ABCD1234'})).path,file);
  await fs.unlink(file);await assert.rejects(client.resolve({key:'ABCD1234'}),/尚未下载/);
});

test('Zotero reports disabled access and switched instances',async()=>{
  for(const [status,message] of [[403,/高级/],[412,/切换文库/]]){
    const client=new ZoteroClient({request:async()=>response('',status)});
    await assert.rejects(client.snapshot({library:'users/0'}),message);
  }
});

function catalogFixture() {
  const calls=[];
  const fixture={calls,version:1,title:'Introduction',status:200};
  fixture.request=async (route,{serverId})=>{
    calls.push(route);
    const headers={'zotero-server-id':serverId,'last-modified-version':String(fixture.version)};
    if (fixture.version===undefined) delete headers['last-modified-version'];
    const rows=route.includes('itemType=attachment') ? [attachment] :
      route.includes('/collections') ? [] : [{...parent,data:{...parent.data,title:fixture.title,abstractNote:'not for the catalog'}}];
    return response(rows,fixture.status,headers);
  };
  return fixture;
}

test('Zotero reuses only the matching instance and library version, including after restart',async t=>{
  const cacheDir=await fs.mkdtemp(path.join(os.tmpdir(),'pdfsandwich-catalog-'));
  t.after(()=>fs.rm(cacheDir,{recursive:true,force:true}));
  const fixture=catalogFixture(), options={cacheDir,request:fixture.request};
  const first=new ZoteroClient(options), ref={library:'users/0',serverId:'instance1'};
  const [a,b]=await Promise.all([first.snapshot(ref),first.snapshot(ref)]);
  assert.equal(a,b);
  assert.equal(fixture.calls.length,3);
  assert.equal(a.documents[0].title,'Introduction');
  assert.equal(a.documents[0].abstract,undefined);
  const restarted=new ZoteroClient(options);
  fixture.calls.length=0;
  assert.deepEqual(await restarted.snapshot(ref),a);
  assert.deepEqual(fixture.calls,['users/0/collections?limit=1']);
  fixture.version=2;fixture.title='Revision';
  assert.equal((await restarted.snapshot(ref)).documents[0].title,'Revision');
  fixture.title='Group';
  assert.equal((await restarted.snapshot({...ref,library:'groups/9'})).documents[0].title,'Group');
  fixture.title='Other instance';
  assert.equal((await restarted.snapshot({...ref,serverId:'instance2'})).documents[0].title,'Other instance');
  assert.equal((await restarted.snapshot(ref)).documents[0].title,'Revision');
  fixture.title='Manual';
  assert.equal((await restarted.snapshot({...ref,force:true})).documents[0].title,'Manual');
  fixture.status=403;
  await assert.rejects(restarted.snapshot(ref),/高级/);
  fixture.status=412;
  await assert.rejects(restarted.snapshot(ref),/切换文库/);
  fixture.status=200;
  assert.equal((await restarted.snapshot(ref)).documents[0].title,'Manual');
});

test('returning to an unchanged 10,000-PDF catalog skips attachment and parent pages',async()=>{
  const attachments=Array.from({length:10000},(_,i)=>{
    const suffix=String(i).padStart(7,'0');
    return {key:'A'+suffix,data:{...attachment.data,parentItem:'B'+suffix}};
  });
  const calls=[];
  const client=new ZoteroClient({request:async route=>{
    calls.push(route);
    const params=new URL(route,'http://localhost').searchParams;
    const start=Number(params.get('start'));
    const rows=params.has('itemType') ? attachments.slice(start,start+Number(params.get('limit'))) :
      params.has('itemKey') ? params.get('itemKey').split(',').map(key=>({key,data:{title:key}})) : [];
    return response(rows,200,{'zotero-server-id':'test','last-modified-version':'3'});
  }});
  const ref={library:'users/0',serverId:'test'};
  const catalog=await client.snapshot(ref);
  assert.equal(catalog.documents.length,10000);
  assert.equal(catalog.documents.at(-1).title,'B0009999');
  calls.length=0;
  assert.equal(await client.snapshot(ref),catalog);
  assert.deepEqual(calls,['users/0/collections?limit=1']);
});

test('Zotero handles a damaged catalog, version rollback and older local APIs',async t=>{
  const cacheDir=await fs.mkdtemp(path.join(os.tmpdir(),'pdfsandwich-catalog-'));
  t.after(()=>fs.rm(cacheDir,{recursive:true,force:true}));
  const fixture=catalogFixture(), options={cacheDir,request:fixture.request};
  const ref={library:'users/0',serverId:'instance1'};
  await new ZoteroClient(options).snapshot(ref);
  const [file]=await fs.readdir(cacheDir);
  await fs.writeFile(path.join(cacheDir,file),'{');
  fixture.title='Recovered';
  const client=new ZoteroClient(options);
  assert.equal((await client.snapshot(ref)).documents[0].title,'Recovered');
  fixture.version=0;fixture.title='Restored';
  assert.equal((await client.snapshot(ref)).documents[0].title,'Restored');
  fixture.version=undefined;fixture.title='Session';
  await client.snapshot(ref);
  fixture.title='New';
  assert.equal((await client.snapshot(ref)).documents[0].title,'Session');
  assert.equal((await client.snapshot({...ref,force:true})).documents[0].title,'New');
  assert.equal((await new ZoteroClient(options).snapshot(ref)).documents[0].title,'New');
});

test('Zotero manifest and public update feed specify matching compatibility and release assets',async()=>{
  const manifest=require('../zotero-plugin/manifest.json');
  const {zotero}=manifest.applications;
  assert.equal(zotero.update_url,'https://asoat.github.io/PDFSandwich/zotero-updates.json');
  const [entry]=require('../docs/zotero-updates.json').addons[zotero.id].updates;
  assert.equal(entry.version,manifest.version);
  assert.equal(entry.version,require('../package.json').version);
  assert.equal(entry.update_link,`https://github.com/ASOAT/PDFSandwich/releases/download/v${entry.version}/PDFSandwich-Zotero-${entry.version}.xpi`);
  assert.match(entry.update_hash,/^sha256:[a-f0-9]{64}$/);
  assert.equal(entry.applications.zotero.strict_max_version,zotero.strict_max_version);
  assert.equal(entry.applications.zotero.strict_min_version,zotero.strict_min_version);
});

test('Zotero menu skips missing files and binds group links to the current instance',async()=>{
  const urls=[],alerts=[];
  let enabled=true;
  const Zotero={Prefs:{get:()=>enabled},Libraries:{userLibraryID:1},Groups:{getByLibraryID:()=>({id:34})},
    Server:{LocalAPI:{getServerID:()=>'my-server'}},launchURL:u=>urls.push(u),getMainWindow:()=>null,
    logError(){},alert:(_window,_title,message)=>alerts.push(message)};
  const context=vm.createContext({Zotero});
  vm.runInContext(await fs.readFile(path.join(__dirname,'../zotero-plugin/bootstrap.js'),'utf8'),context);
  const pdf={isPDFAttachment:()=>true,libraryID:2,key:'ABC12345',getFilePathAsync:async()=>'/fixture.pdf'};
  const article={isPDFAttachment:()=>false,isRegularItem:()=>true,
    getBestAttachments:async()=>[{...pdf,getFilePathAsync:async()=>false},pdf]};
  await context.openAttachment([article]);
  assert.deepEqual(parseLink(urls[0]),{library:'groups/34',serverId:'my-server',key:pdf.key});
  enabled=false;await context.openAttachment([pdf]);assert.match(alerts[0],/高级/);
  assert.equal(urls.length,1);
});

test('reading-session cleanup only removes disposable sessions and recovers interrupted runs',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pdfsandwich-session-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const sessions=new ReadingSessions(dir),a=await sessions.create();
  await fs.writeFile(path.join(a,'zh.pdf'),'temporary');
  const keep=path.join(sessions.root,'keep');await fs.mkdir(keep);await fs.writeFile(path.join(keep,'note.md'),'user note');
  await assert.rejects(sessions.remove(dir),/无效/);
  await sessions.sweep();await assert.rejects(fs.stat(a));
  assert.equal(await fs.readFile(path.join(keep,'note.md'),'utf8'),'user note');
  await sessions.remove(a);
});

test('Zotero companion registers a menu, opens a selected PDF and tears down its menu',async()=>{
  let config,unregistered,launched;
  const window={MozXULElement:{insertFTLIfNeeded(){}},document:{querySelector:()=>null}};
  const Zotero={initializationPromise:Promise.resolve(),getMainWindows:()=>[window],Prefs:{get:()=>true},
    Libraries:{userLibraryID:1},MenuManager:{registerMenu:value=>{config=value;return 'menu';},unregisterMenu:id=>{unregistered=id;}},
    launchURL:url=>{launched=url;},logError:error=>{throw error;}};
  const context=vm.createContext({Zotero});
  vm.runInContext(await fs.readFile(path.join(__dirname,'../zotero-plugin/bootstrap.js'),'utf8'),context);
  await context.startup({id:'test-plugin'});
  let visible=false;const item={isPDFAttachment:()=>true,libraryID:1,key:'ABCD1234',getFilePathAsync:async()=>'/fixture.pdf'};
  const menuContext={items:[item],setVisible:value=>{visible=value;}};
  config.menus[0].onShowing(null,menuContext);assert.equal(visible,true);
  await context.openAttachment([item]);assert.equal(launched,'pdfsandwich://zotero/users/0/ABCD1234');
  context.shutdown();assert.equal(unregistered,'menu');
});

test('Zotero startup returns before host initialization and disable prevents delayed registration',async()=>{
  let initialize,registrations=0;
  const initialized=new Promise(resolve=>{initialize=resolve;});
  const context=vm.createContext({Zotero:{initializationPromise:initialized,MenuManager:{registerMenu:()=>{registrations++;}},getMainWindows:()=>[],logError:error=>{throw error;}}});
  vm.runInContext(await fs.readFile(path.join(__dirname,'../zotero-plugin/bootstrap.js'),'utf8'),context);
  assert.equal(context.startup({id:'test-plugin'}),undefined);
  context.shutdown();initialize();await initialized;
  assert.equal(registrations,0);
});
