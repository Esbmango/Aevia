"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {createContext,useContext,useEffect,useState} from 'react';
import {Download,Check,ExternalLink} from 'lucide-react';
import {Button} from '@/components/ui/button';
interface InstallEvent extends Event{prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
const InstallContext=createContext<{available:boolean;installed:boolean;status:string;install:()=>Promise<void>}>({available:false,installed:false,status:'',install:async()=>{}});
export function PwaProvider({children}:{children:React.ReactNode}){useLocale();
 const [prompt,setPrompt]=useState<InstallEvent|null>(null),[installed,setInstalled]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{
  const media=window.matchMedia('(display-mode: standalone)');
  const update=()=>setInstalled(media.matches||!!(navigator as Navigator&{standalone?:boolean}).standalone);
  const before=(e:Event)=>{e.preventDefault();setPrompt(e as InstallEvent)};
  const done=()=>{setInstalled(true);setPrompt(null);setStatus(tr("AETIVA 已安装。"))};
  // Installed state is supplied by the browser, not an account preference.
  const frame=requestAnimationFrame(update);
  window.addEventListener('beforeinstallprompt',before);window.addEventListener('appinstalled',done);media.addEventListener('change',update);
  if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>setStatus(tr("此浏览器暂未启用离线页面；联网使用不受影响。")));
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('beforeinstallprompt',before);window.removeEventListener('appinstalled',done);media.removeEventListener('change',update)};
 },[]);
 async function install(){if(!prompt)return;try{await prompt.prompt();const choice=await prompt.userChoice;setStatus(choice.outcome==='accepted'?tr("安装请求已提交，请按浏览器提示完成。"):tr("已取消安装，可以稍后从浏览器菜单安装。"))}catch{setStatus(tr("请从浏览器菜单选择“安装 AETIVA”。"))}finally{setPrompt(null)}}
 return <InstallContext.Provider value={{available:!!prompt,installed,status,install}}>{children}</InstallContext.Provider>;
}
export function InstallAETIVA(){useLocale();
 const {available,installed,status,install}=useContext(InstallContext);
 return <section className="panel install-aevia"><div className="section-heading"><h2>Install AETIVA</h2>{installed&&<span><Check size={14}/>{tr("独立窗口")}</span>}</div><p className="muted">{tr("添加到主屏幕或桌面，以独立窗口打开。登录后继续访问你的记录。")}</p>{available&&!installed&&<Button onClick={install}><Download size={16}/>{tr("安装 AETIVA")}</Button>}{installed&&<p className="meta">{tr("AETIVA 正在独立窗口中运行。")}</p>}{status&&<p role="status" className="meta">{status}</p>}<details className="install-instructions"><summary>{available?tr("其他设备的安装方法"):tr("查看设备安装方法")}</summary><dl><dt>iPhone / iPad · Safari</dt><dd>{tr("打开此网站 → 分享 → 添加到主屏幕。如有“作为网页 App 打开”选项，请保持开启。")}</dd><dt>Android · Chrome</dt><dd>{tr("浏览器菜单 → 添加到主屏幕 / 安装应用 → 确认 AETIVA。")}</dd><dt>Windows · Chrome / Edge</dt><dd>{tr("使用地址栏安装图标，或浏览器菜单中的“安装 AETIVA / 将此站点作为应用安装”。")}</dd><dt>macOS</dt><dd>{tr("Safari（macOS Sonoma 或更新版本）：文件 → 添加到程序坞。Chrome / Edge：使用地址栏或菜单的安装选项。")}</dd></dl><p>{tr("如果内置浏览器没有安装入口，请用 Safari、Chrome 或 Edge 打开网站。无网络时显示离线提示；编辑与同步需要联网。")}</p><a href="https://support.apple.com/104996" target="_blank" rel="noreferrer">{tr("Apple 安装说明 ")}<ExternalLink size={12}/></a></details></section>;
}
