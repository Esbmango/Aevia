import type {AccountView} from './task-session';
/** Public, non-sensitive loading diagnosis only. Never grants an identity or lease. */
export function accountLoadingMessage(status:AccountView['status'],loadFailed:boolean){
 return status==='signed-out'?{title:'请登录你的工作台',detail:'请通过本站支持的登录入口继续；本地测试登录不等于正式账号。'}:
 loadFailed?{title:'暂时无法读取工作台',detail:'账号检查或记录加载未完成。请重试；本地开发环境还需要完成本地数据库初始化。记录未被清除。'}:
 status==='paused'?{title:'暂时无法确认连接',detail:'记录和未保存输入仍保留；重新验证成功后再继续。'}:
 {title:'正在连接工作台',detail:'正在安全读取你的记录…'};
}
