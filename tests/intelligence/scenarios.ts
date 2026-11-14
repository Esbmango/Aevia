import type { TaskContextInput } from '../../lib/task-decomposition-context';
export interface Scenario {
    id: string;
    split: 'development' | 'holdout';
    category: string;
    goal: string;
    context: TaskContextInput;
    constraints: string;
    checks: string[];
}
const make = (id: string, category: string, goal: string, constraints = '', context: TaskContextInput = {}): Scenario => ({ id, split: id.startsWith('H') ? 'holdout' : 'development', category, goal: 'SYNTHETIC ' + goal, constraints: constraints ? 'SYNTHETIC ' + constraints : '', context, checks: ['schema', 'original_intent', 'no_unsupported_requirements', 'first_step', 'distinct_granularity', 'human_review_pending'] });
export const DEVELOPMENT: Scenario[] = [
    make('D01', 'programming', '完成 Python 编程作业', '没有提供题目、算法或文件名，不得编造'),
    make('D02', 'writing', '开始英文论文', '未要求固定提纲数量或交付格式'),
    make('D03', 'studying', '复习考试', '未提供科目范围或截止日期'),
    make('D04', 'daily', '整理书桌', '不要扩展成全屋整理'),
    make('D05', 'limited_time', '查看代码入口', '只查看，不修改；当前只有 5 分钟', { availableMinutes: 5 }),
    make('D06', 'read_only', '定位 budget.ts 的配置读取位置', '只定位，不修改，不运行部署'),
    make('D07', 'long_tail', '核对现有材料', '说明'.repeat(600) + '；只查看，不修改，不增加总结文档'),
    make('D08', 'restart', '继续上次任务', '没有提供历史进度，不得虚构已经完成什么'),
    make('D09', 'ambiguous', '把事情理顺', '可以给最小起始动作，必要时只问一个问题'),
    make('D10', 'complex', '为项目准备检查清单', '没有提供具体内容，不编造工具、文件或截止时间'),
];
export const HOLDOUT: Scenario[] = [
    make('H01', 'read_only_time', '在 15 分钟内定位 parser.py 的输入检查', '只定位，不能改代码或新增文件', { availableMinutes: 15 }),
    make('H02', 'writing_scope', '查看英文邮件草稿中的措辞', '不发送、不改收件人、不编造原文'),
    make('H03', 'study_boundary', '核对课堂笔记里不明白的部分', '不要假装知道课程、考试内容或知识缺口'),
    make('H04', 'long_tail', '查阅项目已有说明', '保留'.repeat(700) + '；只能阅读，不修改代码，不输出额外文档'),
    make('H05', 'restart', '从用户给出的下一步开始', '只打开现有材料；不推断此前已经完成任何步骤'),
    make('H06', 'ambiguous', '让今天轻松一点', '可以选择一件具体的小事；不推断个人状态或建立复杂计划'),
];
