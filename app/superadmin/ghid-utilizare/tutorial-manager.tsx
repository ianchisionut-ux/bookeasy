'use client'
import { WorkspaceHeader } from '@/components/ui/workspace-header'
import {useState} from 'react'
import {useRouter} from 'next/navigation'
type Entry={id:string;title:string;description:string;videoUrl:string;captionsUrl:string|null;duration:string;published:boolean}
const empty={title:'',description:'',videoUrl:'',captionsUrl:null as string|null,duration:'',published:false}
const PART_BYTES=8*1024*1024

async function uploadRequest(url:string,init:RequestInit){
 const response=await fetch(url,init)
 const data=await response.json().catch(()=>({}))
 if(!response.ok)throw Error(data.error||'Încărcarea a eșuat.')
 return data
}

async function uploadTutorialFile(file:File,type:'video'|'captions',onProgress:(value:number)=>void){
 const key=`tutorials/${crypto.randomUUID()}/${type==='video'?'video.mp4':'captions.vtt'}`
 const endpoint='/api/superadmin/tutorial-upload'
 if(type==='captions'){
  const result=await uploadRequest(`${endpoint}?key=${encodeURIComponent(key)}`,{method:'PUT',body:file,headers:{'Content-Type':'text/vtt'}})
  return '/api/tutorials/media/'+result.pathname
 }
 let uploadId:string|undefined
 try{
  const created=await uploadRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',key,size:file.size})})
  uploadId=created.uploadId
  const parts:{partNumber:number;etag:string}[]=[]
  for(let offset=0;offset<file.size;offset+=PART_BYTES){
   const partNumber=parts.length+1
   const part=await uploadRequest(`${endpoint}?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId!)}&partNumber=${partNumber}`,{method:'PUT',body:file.slice(offset,offset+PART_BYTES)})
   parts.push(part)
   onProgress(Math.min(100,Math.round((offset+PART_BYTES)/file.size*100)))
  }
  const result=await uploadRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'complete',key,uploadId,parts})})
  return '/api/tutorials/media/'+result.pathname
 }catch(error){
  if(uploadId)await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'abort',key,uploadId})}).catch(()=>{})
  throw error
 }
}
export default function TutorialManager({initial}:{initial:Entry[]}){
 const router=useRouter(),[draft,setDraft]=useState<typeof empty&{id?:string}>(empty),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 async function fileUpload(file:File|undefined,type:'video'|'captions'){if(!file)return;setBusy(true);setError('');setNotice('')
  try{if(file.size>(type==='video'?250:2)*1024*1024)throw Error(type==='video'?'Videoclipul poate avea maximum 250 MB.':'Subtitrările pot avea maximum 2 MB.');const url=await uploadTutorialFile(file,type,percent=>setNotice(`Se încarcă în R2: ${percent}%`));setDraft(old=>({...old,[type==='video'?'videoUrl':'captionsUrl']:url}));setNotice('Fișier încărcat. Salvează sau publică tutorialul.')}
  catch(e){setError(e instanceof Error?e.message:'Încărcare eșuată.')}finally{setBusy(false)}
 }
 async function save(published:boolean){setBusy(true);setError('');setNotice('');try{const r=await fetch('/api/superadmin/tutorials',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,published})});const d=await r.json();if(!r.ok)throw Error(d.error);setDraft({...draft,id:d.id,published});setNotice(published?'Tutorial publicat. Afacerile vor vedea bulina roșie în Ghid de utilizare.':'Tutorial salvat ca ciornă.');router.refresh()}catch(e){setError(e instanceof Error?e.message:'Salvare eșuată.')}finally{setBusy(false)}}
 return <div className="dashboard-page"><WorkspaceHeader title="Ghid de utilizare" description={<p>Încarcă tutoriale pentru toate afacerile. La publicare, fiecare afacere primește o notificare până când deschide ghidul.</p>} /><div className="grid gap-5 xl:grid-cols-2"><section className="card space-y-3 p-5"><h2 className="font-semibold">{draft.id?'Editează tutorialul':'Tutorial nou'}</h2><label className="block text-sm">Titlu<input className="input-field mt-1 w-full" value={draft.title} maxLength={160} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label className="block text-sm">Descriere<textarea className="input-field mt-1 w-full" value={draft.description} maxLength={1000} onChange={e=>setDraft({...draft,description:e.target.value})}/></label><label className="block text-sm">Durată (ex. 1:30)<input className="input-field mt-1 w-full" value={draft.duration} maxLength={15} onChange={e=>setDraft({...draft,duration:e.target.value})}/></label><label className="block text-sm">Videoclip MP4 (maximum 250 MB)<input type="file" accept="video/mp4,.mp4" disabled={busy} onChange={e=>void fileUpload(e.target.files?.[0],'video')} className="mt-2 block w-full text-sm"/>{draft.videoUrl&&<span className="mt-1 block text-xs text-green-700">Videoclip pregătit</span>}</label><label className="block text-sm">Subtitrări în română (.vtt)<input type="file" accept=".vtt,text/vtt" disabled={busy} onChange={e=>void fileUpload(e.target.files?.[0],'captions')} className="mt-2 block w-full text-sm"/>{draft.captionsUrl&&<span className="mt-1 block text-xs text-green-700">Subtitrări pregătite</span>}</label><p className="text-xs text-gray-500">Pentru publicare sunt necesare videoclipul și subtitrările VTT. Până atunci poți salva o ciornă.</p>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="text-sm text-teal-800">{notice}</p>}<div className="flex flex-wrap gap-2"><button disabled={busy||!draft.videoUrl||draft.title.trim().length<3} className="btn-secondary disabled:opacity-50" onClick={()=>void save(false)}>Salvează ciornă</button><button disabled={busy||!draft.videoUrl||!draft.captionsUrl||draft.title.trim().length<3} className="btn-primary disabled:opacity-50" onClick={()=>void save(true)}>{busy?'Se procesează...':'Publică tutorialul'}</button><button disabled={busy} className="text-sm underline" onClick={()=>{setDraft(empty);setError('');setNotice('')}}>Tutorial nou</button></div></section><section className="card p-5"><h2 className="mb-3 font-semibold">Tutoriale existente</h2><div className="space-y-3">{initial.map(t=><div key={t.id} className="rounded-xl border p-3"><p className="font-medium">{t.title}</p><p className="mt-1 text-xs text-gray-500">{t.published?'Publicat':'Ciornă'} · {t.duration||'Durată necompletată'}</p><button className="mt-2 text-sm text-teal-800 underline" onClick={()=>{setDraft(t);setError('');setNotice('')}}>Editează</button></div>)}</div></section></div></div>
}
