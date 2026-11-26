"use client";

import {tr, type MessageKey} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {newStep,reconcilePlan} from '@/lib/execution-loop';
import {useState} from 'react';
import {Item,State,itemSchema,todayKey} from '@/lib/life';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Input} from '@/components/ui/input';import {Textarea} from '@/components/ui/textarea';import {NativeSelect,NativeSelectOption} from '@/components/ui/native-select';import {Button} from '@/components/ui/button';import {Checkbox} from '@/components/ui/checkbox';
const labels:Record<string,MessageKey>={mission:'每日任务',todo:'待办',event:'日程',goal:'季度目标',book:'书籍',plan:'训练计划',workout:'训练记录',transaction:'收支',note:'笔记',project:'项目'};
export function Field({label,children}:{label:string,children:React.ReactNode}){return <label className="field"><span>{label}</span>{children}</label>}
export function Select({value,onChange,options}:{value:string,onChange:(s:string)=>void,options:string[]|[string,string][]}){return <NativeSelect value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><NativeSelectOption key={typeof o==='string'?o:o[0]} value={typeof o==='string'?o:o[0]}>{typeof o==='string'?o:o[1]}</NativeSelectOption>)}</NativeSelect>}
function StepFields({steps,onChange}:{steps:Item['subtasks'];onChange:(steps:Item['subtasks'])=>void}) {useLocale();
  function move(index:number,delta:number){
    const next=[...steps]; [next[index],next[index+delta]]=[next[index+delta],next[index]];
    onChange(next);
  }
  return <fieldset className="wide"><legend>{tr("步骤")}</legend>
    {steps.map((step,i)=><div className="toolbar" key={step.id}>
      <Input aria-label={tr("步骤 ")+(i+1)} value={step.title} readOnly={step.done} maxLength={300}
        onChange={e=>onChange(steps.map(s=>s.id===step.id?{...s,title:e.target.value}:s))}/>
      <Button type="button" variant="ghost" disabled={i===0} onClick={()=>move(i,-1)}>{tr("上移")}</Button>
      <Button type="button" variant="ghost" disabled={i===steps.length-1} onClick={()=>move(i,1)}>{tr("下移")}</Button>
      <Button type="button" variant="ghost" disabled={step.done} onClick={()=>onChange(steps.filter(s=>s.id!==step.id))}>{tr("移除")}</Button>
    </div>)}
    <Button type="button" variant="outline" disabled={steps.length>=100} onClick={()=>onChange([...steps,newStep('')])}>{tr("添加步骤")}</Button>
  </fieldset>;
}
export function Editor({item,state,busy,onClose,onSave}:{item:Partial<Item>,state:State,busy:boolean,onClose:()=>void,onSave:(item:Item)=>Promise<boolean>}){useLocale();const [draft,setDraft]=useState<Item>(()=>itemSchema.parse({id:crypto.randomUUID(),date:todayKey(),...item,title:item.title||tr("新")+tr(labels[item.kind||'todo']),points:item.points??(item.kind==='mission'?1:0)}));const [error,setError]=useState('');const kind=draft.kind;function set(k:keyof Item,v:unknown){setDraft(d=>({...d,[k]:v}))}const text=(key:keyof Item,label:string,type='text')=><Field label={label}><Input type={type} value={String(draft[key]??'')} onChange={e=>set(key,e.target.value)}/></Field>;const num=(key:keyof Item,label:string,min=0,max=1000000,step='any')=><Field label={label}><Input type="number" min={min} max={max} step={step} value={Number(draft[key])} onChange={e=>set(key,Number(e.target.value))}/></Field>;const subtasks=['todo','goal','project'].includes(kind);
return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent className="editor" aria-describedby={undefined}><DialogHeader><DialogTitle>{tr(item.id?'编辑{0}':'新增{0}', [tr(labels[kind])])}</DialogTitle></DialogHeader><form onSubmit={async e=>{e.preventDefault();if(draft.subtasks.some(s=>!s.title.trim())){setError(tr("请填写步骤名称，或移除空白步骤。"));return}const parsed=itemSchema.safeParse(reconcilePlan(draft));if(!parsed.success){setError(tr("请检查标题、数值和必填项目。"));return}if(kind==='event'&&!draft.date){setError(tr("请选择日程日期。"));return}if(kind==='book'&&draft.pages>0&&draft.page>draft.pages){setError(tr("当前页数不能大于总页数。"));return}if(draft.endDate&&draft.date&&draft.endDate<draft.date){setError(tr("结束日期不能早于开始日期。"));return}if(await onSave(parsed.data))onClose();else setError(tr("保存未成功。请检查页面提示后重试，输入仍已保留。"));}}><div className="form-grid"><div className="wide">{text('title',kind==='book'?tr("书名"):tr("标题"))}</div>
{kind!=='mission'&&text('date',kind==='todo'?tr("截止日期（可留空）"):kind==='book'?tr("开始日期"):tr("日期"),'date')}
{['todo','event'].includes(kind)&&text('time',kind==='todo'?tr("截止时间（可留空）"):tr("开始时间（留空为全天）"),'time')}
{kind==='event'&&text('endTime',tr("结束时间"),'time')}
{['event','goal','project','book'].includes(kind)&&text('endDate',kind==='event'?tr("重复结束日期"):tr("目标截止日期"),'date')}
{kind!=='mission'&&kind!=='note'&&<Field label={tr("分类")}><Input list="categories" value={draft.category} onChange={e=>set('category',e.target.value)}/><datalist id="categories">{(kind==='transaction'?state.settings.financeCategories:kind==='event'?state.settings.eventCategories:'School,Personal,Research,Shopping,史政,文学,科学逻辑,Other').split(',').map(c=><option key={c} value={c}/>)}</datalist></Field>}
{['todo','event'].includes(kind)&&<Field label={tr("重复")}><Select value={draft.repeat} onChange={v=>set('repeat',v)} options={[["none",tr("不重复")],["daily",tr("每天")],["weekly",tr("每周")],["monthly",tr("每月")]]}/></Field>}
{kind==='event'&&draft.repeat==='weekly'&&<div className="wide weekdays">{[tr("日"),tr("一"),tr("二"),tr("三"),tr("四"),tr("五"),tr("六")].map((d,i)=><label key={d}><Checkbox checked={draft.weekdays.includes(i)} onCheckedChange={v=>set('weekdays',v?[...draft.weekdays,i]:draft.weekdays.filter(x=>x!==i))}/>{d}</label>)}</div>}
{kind==='event'&&text('color',tr("日程颜色"),'color')}
{kind==='todo'&&<Field label={tr("优先级")}><Select value={draft.priority} onChange={v=>set('priority',v)} options={[["none",tr("无")],["low",tr("低")],["medium",tr("中")],["high",tr("高")]]}/></Field>}
{['mission','goal'].includes(kind)&&num('difficulty',tr("难度 1–5"),1,5,'1')}
{['mission','todo','goal','project'].includes(kind)&&num('points',kind==='mission'?tr("完成积分"):tr("完成奖励积分"))}
{kind==='mission'&&<>{num('partial',tr("部分完成积分"))}{num('bonus',tr("Bonus 积分"))}{draft.standards.map((s,i)=><Field key={i} label={[tr("未完成标准 · 0 PT"),tr("部分完成标准"),tr("完成标准"),tr("Bonus 标准")][i]}><Textarea value={s} onChange={e=>set('standards',draft.standards.map((v,j)=>j===i?e.target.value:v))}/></Field>)}<label className="checklabel"><Checkbox checked={draft.enabled} onCheckedChange={v=>set('enabled',!!v)}/>{tr("启用此每日任务")}</label></>}
{['goal','project'].includes(kind)&&<>{num('progress',tr("基础进度 %（关联行动另行累加）"),0,100)}<Field label={tr("状态")}><Select value={draft.status||'in-progress'} onChange={v=>{set('status',v);set('done',v==='completed');if(v==='completed')set('progress',100)}} options={[["not-started",tr("未开始")],["in-progress",tr("进行中")],["completed",tr("已完成")],["failed",tr("未达成")]]}/></Field></>}
{kind==='book'&&<>{text('author',tr("作者"))}{num('page',tr("当前页数"),0,1000000,'1')}{num('pages',tr("总页数"),0,1000000,'1')}<Field label={tr("阅读状态")}><Select value={draft.status||'not-started'} onChange={v=>set('status',v)} options={[["not-started",tr("未开始")],["reading",tr("阅读中")],["finished",tr("已读完")],["paused",tr("暂停")]]}/></Field></>}
{kind==='transaction'&&<><Field label={tr("类型")}><Select value={draft.direction} onChange={v=>set('direction',v)} options={[["expense",tr("支出")],["income",tr("收入")]]}/></Field>{num('amount',tr("金额"),.01,1000000000,'.01')}<Field label={tr("币种")}><Select value={draft.currency} onChange={v=>set('currency',v)} options={['USD','CNY']}/></Field></>}
{kind==='plan'&&<Field label={tr("运动类型")}><Select value={draft.status||'Strength'} onChange={v=>set('status',v)} options={['Strength','Running','Swimming','Abs','Stretching','Other']}/></Field>}
{kind==='plan'&&<div className="wide exercise-editor"><h3>{tr("训练动作")}</h3>{draft.exercises.map((ex,i)=><div className="exercise-form" key={i}><Field label={tr("动作名称")}><Input value={ex.name} onChange={e=>set('exercises',draft.exercises.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/></Field>{(['weight','reps','sets','minutes','distance'] as const).map((k,j)=><Field key={k} label={[tr("重量 lb"),tr("次数"),tr("组数"),tr("分钟"),tr("距离 km")][j]}><Input type="number" min={k==='sets'?1:0} max={k==='sets'?50:10000} step={k==='sets'||k==='reps'?1:'any'} value={ex[k]} onChange={e=>set('exercises',draft.exercises.map((x,n)=>n===i?{...x,[k]:Number(e.target.value)}:x))}/></Field>)}<Button type="button" variant="ghost" onClick={()=>set('exercises',draft.exercises.filter((_,j)=>j!==i))}>{tr("移除动作")}</Button></div>)}<Button type="button" variant="outline" onClick={()=>set('exercises',[...draft.exercises,{name:tr("新动作"),weight:0,reps:8,sets:3,minutes:0,distance:0,checks:[]}])}>{tr("＋ 添加动作")}</Button></div>}
{subtasks&&<StepFields steps={draft.subtasks} onChange={steps=>set('subtasks',steps)}/>}
{['todo','note','goal','project','book'].includes(kind)&&text('tags',tr("标签（逗号分隔）"))}
{kind==='note'&&<Field label={tr("关联对象")}><Select value={draft.link} onChange={v=>set('link',v)} options={[["",tr("独立笔记")],...state.items.filter(i=>['mission','goal','project','book','todo','event'].includes(i.kind)).map(i=>[i.id,i.title] as [string,string])]}/></Field>}
{['mission','todo','book','plan','workout','project','event','transaction'].includes(kind)&&<><Field label={tr("关联目标 / 项目")}><Select value={draft.link} onChange={v=>set('link',v)} options={[["",tr("暂不关联")],...state.items.filter(i=>i.id!==draft.id&&(kind==='project'?i.kind==='goal':['goal','project'].includes(i.kind))).map(i=>[i.id,i.title] as [string,string])]}/></Field>{draft.link&&['mission','todo','book','plan','workout','project'].includes(kind)&&num('contribution',tr("每次完成贡献的进度 %"),0,100,'.1')}<p className="meta wide">{tr("关联行动完成后推进目标；撤销完成会撤回对应贡献。仅关联的事件与财务记录不自动改变进度。")}</p></>}
<div className="wide"><Field label={kind==='note'?tr("正文"):tr("备注 / 自由记录")}><Textarea rows={kind==='note'?10:3} value={draft.notes} onChange={e=>set('notes',e.target.value)}/></Field></div></div>{error&&<p role="alert" className="error">{error}</p>}<div className="form-footer"><Button type="button" variant="outline" onClick={onClose} disabled={busy}>{tr("取消")}</Button><Button type="submit" disabled={busy}>{busy?tr("正在保存…"):tr("保存")}</Button></div></form></DialogContent></Dialog>}
