"use client";
import {tr, type MessageKey} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useRef,useState} from 'react';
import {Button} from './ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from './ui/dialog';
import {importError,readImportFile,verifySavedBackup} from '@/lib/json-import';
import type {RecoveryService} from '@/lib/recovery-poc/service';
import type {StagingConnection} from '@/lib/staging-connection';
type Preview=Awaited<ReturnType<RecoveryService['previewImport']>>;
const labels:Record<string,MessageKey>={items:'事项',todos:'待办',completed:'已完成事项',steps:'子步骤',completedSteps:'已完成步骤',days:'历史日期',missions:'历史 Mission 快照',sessions:'计时记录',activities:'活动分类',growth:'成长记录'};
export function JsonImport({connection}:{connection:StagingConnection}){useLocale();
 const [open,setOpen]=useState(false),[document,setDocument]=useState<unknown>(null),[preview,setPreview]=useState<Preview|null>(null);
 const [saved,setSaved]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[confirmed,setConfirmed]=useState(false);
 const lock=useRef(false),serial=useRef(0),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;serial.current++;};},[]);
 function reset(){serial.current++;setDocument(null);setPreview(null);setSaved('');setConfirmed(false);setError('');setMessage('');}
 async function choose(file:File|undefined){if(!file||lock.current)return;reset();lock.current=true;setBusy(true);const attempt=serial.current;
   try{const input=await readImportFile(file);if(!live.current||attempt!==serial.current)return;setDocument(input);setMessage(tr("本地校验通过。发送到当前账号的同源 API 生成预览，不会写入。"));}
   catch(e){if(live.current)setError(importError(e));}finally{lock.current=false;if(live.current)setBusy(false);}
 }
 async function prepare(){if(!document||lock.current)return;lock.current=true;setBusy(true);setError('');setPreview(null);setSaved('');setConfirmed(false);const attempt=serial.current;
   try{const p=await connection.importJSON('/api/import/preview',{state:document});if(live.current&&attempt===serial.current){setPreview(p as unknown as Preview);setMessage(tr("预览有效期 5 分钟。先保存并核对当前云端备份。"));}}
   catch(e){if(live.current)setError(importError(e));}finally{lock.current=false;if(live.current)setBusy(false);}
 }
 function download(){if(!preview)return;const url=URL.createObjectURL(new Blob([JSON.stringify(preview.backup)],{type:'application/json'}));const a=window.document.createElement('a');a.href=url;a.download='aetiva-before-import-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function check(file:File|undefined){if(!file||!preview||lock.current)return;lock.current=true;setBusy(true);setError('');const attempt=serial.current;
   try{if(file.size>1048576)throw Error('payload_too_large');const digest=await verifySavedBackup(await file.text(),preview.backup);if(live.current&&attempt===serial.current)setSaved(digest);}
   catch(e){if(live.current)setError(importError(e));}finally{lock.current=false;if(live.current)setBusy(false);}
 }
 async function commit(){if(!document||!preview||!saved||!confirmed||lock.current)return;lock.current=true;setBusy(true);setError('');
   try{const target=preview.approval.intent.target;
     await connection.importJSON('/api/import/commit',{state:document,approval:preview.approval,signature:preview.signature,savedBackupDigest:saved,confirmed:true},
       {accountId:target.account,generation:target.generation,revision:target.revision});
     if(live.current){setMessage(tr("导入已提交，正在重新读取云端记录…"));window.location.reload();}
   }catch(e){if(live.current){setError(importError(e));setConfirmed(false);setSaved('');setPreview(null);}}
   finally{lock.current=false;if(live.current)setBusy(false);}
 }
 return <><Button variant="outline" onClick={()=>{reset();setOpen(true);}}>{tr("导入 JSON / Import JSON")}</Button>
 <Dialog open={open} onOpenChange={value=>{if(lock.current)return;setOpen(value);if(!value)reset();}}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>{tr("导入完整数据")}</DialogTitle><DialogDescription>{tr("替换当前账号的全部普通任务、历史、积分、设置与计时记录。不会合并或新增奖励；Vault 和行为历史不在本文件中。文件来源未验证，请自行确认属于你。")}</DialogDescription></DialogHeader>
 <label>{tr("1. 选择完整 modelVersion 2 JSON")}<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>void choose(e.target.files?.[0])}/></label>
 {document!==null&&<Button disabled={busy} onClick={()=>void prepare()}>{busy?tr("正在校验…"):tr("2. 生成服务端预览（只读）")}</Button>}
 {preview&&<><p>{tr("以下是原子替换前后数量；被移除的数据仅保留在你下载的备份中。")}</p>
 <table><thead><tr><th>{tr("数据")}</th><th>{tr("当前云端")}</th><th>{tr("导入后")}</th></tr></thead><tbody>{Object.keys(labels).map(k=><tr key={k}><td>{tr(labels[k])}</td><td>{preview.before[k as keyof Preview['before']]}</td><td>{preview.after[k as keyof Preview['after']]}</td></tr>)}</tbody></table>
 <p>{tr("新增 ")}{preview.changes.added}{tr(" · 移除 ")}{preview.changes.removed}{tr(" · 变更 ")}{preview.changes.changed}{tr(" 项。任务执行版本将提升以拒绝旧请求，恢复点原文和已有积分保持文件值。")}</p>
 <Button disabled={busy} onClick={download}>{tr("3. 保存当前云端完整备份")}</Button>
 <label>{tr("4. 重新选择刚下载的备份以校验可读性")}<input type="file" accept=".json,application/json" disabled={busy} onChange={e=>void check(e.target.files?.[0])}/></label>
 {saved&&<p role="status">{tr("备份完整性、账号及内容校验通过。可使用同一导入按钮恢复此备份。")}</p>}
 <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!saved||busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{tr("我确认以上整份替换，并已保留可恢复的备份")}</label>
 <Button disabled={!saved||!confirmed||busy} onClick={()=>void commit()}>{busy?tr("正在处理，请勿重复提交…"):tr("确认原子导入并刷新")}</Button></>}
 {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
 <Button variant="outline" disabled={busy} onClick={()=>window.location.reload()}>{tr("重新读取云端核对")}</Button>
 </DialogContent></Dialog></>;
}
