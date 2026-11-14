import {z} from 'zod';

export const DECOMPOSITION_VERSION='local-decomposition-v2.4';
export const TASK_TYPES=['programming','writing','studying','general'] as const;
export type TaskType=typeof TASK_TYPES[number];
export const TASK_TYPE_LABELS:Record<TaskType,string>={programming:'Programming · 编程',writing:'Writing · 写作',studying:'Studying · 学习',general:'General · 通用'};
const optionalText=z.string().trim().max(160).refine(v=>!/[<>\u0000-\u001f\u007f]/.test(v),'请使用不超过 160 字的单行纯文本').default('');
export const taskContextSchema=z.object({
  taskType:z.enum(['auto',...TASK_TYPES]).default('auto'),
  availableMinutes:z.number().int().min(1).max(480).optional(),
  expectedOutcome:optionalText,blocker:optionalText,
  // Ephemeral, exact selected action. Never a persisted task/behavior field.
  scopedAction:z.string().min(1).max(300).refine(v=>!/[<>\u0000-\u001f\u007f]/.test(v),'原行动需为单行纯文本；请手动调整').optional(),
}).strict();
export type TaskContextInput=z.input<typeof taskContextSchema>;
export type TaskContext=z.output<typeof taskContextSchema>;
export type TimeScope='unspecified'|'short'|'session'|'open';
export interface ResolvedTaskContext {
  input:TaskContext;suggestedType:TaskType;type:TaskType;
  classification:'title_keyword'|'user_override'|'uncertain';
  timeScope:TimeScope;strategy:'context-v1'|'legacy-v1'|'inspect-v1'|'bounded-v1'|'scoped-v1';
}
/** Exact keyword rules, not semantic understanding. Conflicting matches fail to General. */
export function suggestTaskType(title:string):TaskType {
  const rules:Record<Exclude<TaskType,'general'>,RegExp>={
    programming:/编程|代码|程序设计|\b(python|javascript|typescript|programming|coding)\b/i,
    writing:/论文|写作|文章|作文|\b(essay|writing|write|draft|thesis)\b/i,
    studying:/复习|备考|考试|学习|\b(study|studying|revision|exam|review for)\b/i,
  };
  const matches=(Object.keys(rules) as Array<keyof typeof rules>).filter(type=>rules[type].test(title));
  return matches.length===1?matches[0]:'general';
}
export function resolveTaskContext(title:string,raw:unknown={}):ResolvedTaskContext {
  const input=taskContextSchema.parse(raw),suggestedType=suggestTaskType(title);
  const type=input.taskType==='auto'?suggestedType:input.taskType;
  const timeScope:TimeScope=input.availableMinutes===undefined?'unspecified':input.availableMinutes<=10?'short':input.availableMinutes<=30?'session':'open';
  // Conservative keyword evidence, not semantic understanding. No history or checkpoint inputs.
  // Volunteered constraints suppress full-work templates rather than guessing which edits are allowed.
  const inspect=/查看|定位|寻找|找到|打开|复现|排查|只读|仅|只(?:想|要|需|做)|不(?:修改|改动|编写|发送)|\b(only|just|inspect|locate|find|open|read.only|debug|reproduce)\b/i.test(title+' '+input.expectedOutcome+' '+input.blocker);
  return {input,suggestedType,type,classification:input.taskType!=='auto'?'user_override':suggestedType==='general'?'uncertain':'title_keyword',timeScope,
    strategy:input.scopedAction!==undefined?'scoped-v1':inspect?'inspect-v1':input.expectedOutcome||input.blocker?'bounded-v1':type==='general'&&input.availableMinutes===undefined?'legacy-v1':'context-v1'};
}

type Grain='micro'|'balanced'|'coarse';
// Retain the ML-004.1 fallback. No invented task-specific content or hidden personal features.
export const legacyGeneral:Record<Grain,string[]>={
  micro:['打开与任务相关的材料','写下这次要完成的具体结果','选出一个最小行动','先完成这个小行动','检查结果并列出剩余部分','确认下一步或整理成果'],
  balanced:['明确这次要完成的结果','完成一个可检查的部分','检查成果并整理下一步'],
  coarse:['完成任务的主要部分','检查并整理成果'],
};
const strategies:Record<TaskType,Record<Grain,string[]>>={
  programming:{
    micro:['打开编程要求或当前代码，定位一处准备继续的位置','选一个小功能，写下它的输入和预期输出','为这个小功能写出一段最小实现','运行一个自选输入，记下实际输出','对照预期输出，标出一个差异或记下检查通过','保存当前代码，写下下一次要处理的问题'],
    balanced:['选一个小功能，写下输入和预期输出','写出这个功能的最小实现，并运行一次','对照预期检查结果，记下未解决的问题'],
    coarse:['完成一个选定功能的实现，并保留可运行结果','运行一次检查，记录结果与待处理问题'],
  },
  writing:{
    micro:['打开写作要求或新建一份草稿','用一句话写下文章要回答的问题','列出一个观点和需要核实的依据','围绕这个观点写出一段草稿','通读这一段，标出一处需要修改的表达','保存草稿，写下下一段要回答的问题'],
    balanced:['写下文章要回答的问题，并列出一个准备展开的要点','围绕这个要点写出一段草稿，并标记待核实的依据','通读这一段，修改一处表达并保存草稿'],
    coarse:['围绕一个选定观点完成一段草稿，并标记待核实的依据','检查这一段的论点与表达，保存修改后的草稿'],
  },
  studying:{
    micro:['打开复习材料，标出一个尚不熟悉的知识点','合上材料，用自己的话写下对这个知识点的理解','对照材料，标出一处遗漏或不确定之处','选一道现有练习或自拟一个问题，写下答案','核对答案，写下一条需要记住的更正','保存笔记，列出下次要复习的知识点'],
    balanced:['选一个知识点，闭卷写下自己的理解','对照材料补全遗漏，并完成一个现有练习或自拟问题','核对答案，记下一个易错点和下次复习项'],
    coarse:['完成一个知识点的回忆与自测，保留答案','对照材料订正，保存易错点与下次复习项'],
  },
  general:{
    micro:['打开任务相关材料；若没有材料，写下一行任务说明','写下一个看得见的完成结果','列出为这个结果可以先做的一项操作','尝试这项操作，并留下结果或过程记录','对照目标，写下已完成与未完成的部分','保存记录，写下下一次具体要做的动作'],
    balanced:['写下一个具体结果和判断它完成的标准','选择一项操作并尝试，留下结果或过程记录','对照标准检查，保存结果与下一步'],
    coarse:['完成一项选定操作，并留下可检查的结果','对照自己写下的标准，记录结果与剩余部分'],
  },
};
const closing='停下时保存当前结果，并写下一次要做的动作';
/** Only echo affirmative, action-led voluntary outcomes. Never mine blockers or quotations. */
export function providedOutcomeActions(context:ResolvedTaskContext):string[]{
  if(context.input.blocker)return []; // do not guess whether a separate obstacle changes authorization
  const text=context.input.expectedOutcome.replace(/^SYNTHETIC\s+/,'').trim();
  if(!text||/[“”「」『』"‘’]/.test(text)||/如果|若|除非|可能|是否|假设|引用|尚未|不知道|先不|暂不|不要/.test(text))return [];
  // An explicit action and its restrictions stay together; do not split commas in function arguments.
  const parts=text.split(/[；;。]/).map(v=>v.trim()).filter(Boolean);
  const action=/^(?:(?:本轮|这次)\s*)?(?:只|仅)?(?:编写|实现|修改|调整|找到|定位|查看|打开|折好|折叠|提出|标出|标记|复习|选取|选择|只选)/;
  if(!action.test(parts[0]))return [];
  return [parts[0],...parts.slice(1).filter(v=>/^(?:检查|核对|验证)/.test(v))].slice(0,2);
}
function boundedSteps(context:ResolvedTaskContext,grain:Grain):string[]{
  const references=[
    ...(context.input.expectedOutcome?[`核对你填写的本轮成果「${context.input.expectedOutcome}」；它是范围边界，不追加其他工作`]:[]),
    ...(context.input.blocker?[`查看你填写的说明「${context.input.blocker}」；其中未确认的信息仍待确认，不把引文或假设当成新要求`]:[]),
  ];
  const start=context.type==='programming'?'打开现有任务说明或代码，只查看，不修改':context.type==='writing'?'打开已有要求或草稿，只定位本轮关注的内容':context.type==='studying'?'打开现有学习材料，只找到本轮要看的位置':'找到任务涉及的现有对象或材料，先查看当前状态';
  const end=context.timeScope==='short'||context.timeScope==='session'?closing:'找到所需位置或确认边界后即可停下；后续动作由你选择，不要求完成整个任务';
  const explicit=providedOutcomeActions(context);
  if(explicit.length){
    const actions=explicit.map(v=>`按你明确填写的范围：${v}`);
    const finish=context.timeScope==='short'||context.timeScope==='session'?closing:'核对本轮动作的实际结果；没有完成的部分可以保留，不追加其他工作';
    if(grain==='micro')return ['找到本轮动作涉及的对象或材料；先定位，不改变内容',...actions,...references,finish];
    if(grain==='balanced')return [...actions,...references,finish];
    return [`仅按你填写的本轮动作推进：${explicit.join('；')}`,...references,finish];
  }
  if(grain==='micro')return [start,...references,'指出本轮要处理的位置；找不到时只记下缺少什么，不改动原内容',end];
  if(grain==='balanced')return [start+'，核对这次允许做的范围',...references,end];
  return [...(references.length?references:['定位本轮目标并核对范围，只查看，不扩成整个项目']),end];
}
export function contextSteps(context:ResolvedTaskContext,grain:Grain):string[] {
  if(context.input.scopedAction!==undefined) {
    const original=context.input.scopedAction;
    // Preserve the whole action including tail constraints. No parent/project template or invented edits.
    const check='对照原行动核对结果和限制；未完成时停下，不追加其他工作';
    if(grain==='micro')return ['读一遍原行动及其全部限制，指出准备开始的位置；不执行额外操作',original,check];
    return grain==='balanced'?[original,check]:[original];
  }
  if(context.strategy==='inspect-v1' ||context.strategy==='bounded-v1')return boundedSteps(context,grain);
  if(context.strategy==='legacy-v1')return [...legacyGeneral[grain]];
  let steps=[...strategies[context.type][grain]];
  const outcome=context.input.expectedOutcome?`将你填写的成果「${context.input.expectedOutcome}」缩小为本次可检查的一小部分，并写下完成标准`:null;
  const blocker=context.input.blocker?`针对你填写的阻碍「${context.input.blocker}」，写下一个需要确认的问题`:null;
  // Keep Micro's first action easy to START; no completion-time guarantee is made.
  if(outcome)steps[grain==='micro'?1:0]=outcome;
  if(blocker)steps.splice(grain==='micro'?2:1,0,blocker);
  if(context.timeScope==='short') {
    if(grain==='micro')steps=[steps[0],...(outcome?[outcome]:[]),...(blocker?[blocker]:[]),...(!outcome&&!blocker?[steps[1]]:[]),'尝试选定动作的开头，留下一行草稿或过程记录',closing];
    else if(grain==='balanced')steps=[outcome||`从当前${TASK_TYPE_LABELS[context.type].split(' · ')[1]}任务中选一个片段，写下本轮尝试的边界`,...(blocker?[blocker]:[]),'尝试这个片段的第一个动作，并留下草稿或操作记录',closing];
    else steps=[outcome?outcome+'，先做一次尝试':`从当前${TASK_TYPE_LABELS[context.type].split(' · ')[1]}任务中选一个片段做一次尝试，留下可检查的结果或过程记录`,blocker?blocker+'；'+closing:closing];
  } else if(context.timeScope==='session')steps=[...steps.slice(0,grain==='micro'?4:grain==='balanced'?2:1),...(blocker&&!steps.slice(0,grain==='micro'?4:grain==='balanced'?2:1).includes(blocker)?[blocker]:[]),closing];
  return steps;
}

export function contextExplanation(context:ResolvedTaskContext,edited:boolean):string {
  if(context.input.scopedAction!==undefined)return '只使用你选中行动的完整原文和限制；Micro 增加阅读核对入口，Balanced 增加结果核对，Coarse 保留原行动。没有从父项目补充要求，没有调用模型或读取行为历史。'+(edited?'你已主动编辑候选，确认后只调整选中位置。':'仍需你检查并确认，规则不保证已理解完整语义。');
  const type=TASK_TYPE_LABELS[context.type];
  const classification=context.classification==='user_override'?`任务类型由你指定为 ${type}；没有自动理解完整语义。`:context.classification==='title_keyword'?`标题关键词规则暂归类为 ${type}，你可以纠正；这不是完整语义理解。`:'标题无法唯一分类，使用 General；没有猜测任务细节。';
  const volunteered=[context.input.expectedOutcome?'预期成果':'',context.input.blocker?'阻碍描述':'',context.input.availableMinutes!==undefined?'可用时间':''].filter(Boolean);
  const information=volunteered.length?`使用你主动填写的${volunteered.join('、')}。`:'没有使用额外个人信息。';
  const time=context.timeScope==='short'?'1–10 分钟按短尝试缩小范围。':context.timeScope==='session'?'11–30 分钟聚焦一个片段。':'没有设置短时范围限制。';
  const strategy=providedOutcomeActions(context).length?'预期成果以明确操作动词开头：先定位，再原样保留你填写的动作、限制和检查项；没有从阻碍或引文推断新要求。':context.strategy==='inspect-v1'?'文字中的查看/范围限制关键词触发保守起步：只定位、核对，不自动追加修改或完整项目工作。':context.strategy==='bounded-v1'?'你提供了成果或阻碍，使用保守的定位与范围核对步骤，不假装已理解全部约束；后续行动可由你编辑。':context.strategy==='legacy-v1'?'上下文不足，沿用 ML-004.1 通用模板。':'使用对应类型的固定本地拆解策略。';
  return classification+information+time+strategy+
    '不要求本轮完成所有步骤；Micro 首步旨在约 2 分钟内开始，不承诺 2 分钟内完成。没有学习个人习惯或预测成功率。'+(edited?'你还手动编辑了步骤，确认后只替换未完成部分。':'');
}
