// SYNTHETIC visual and interaction QA page. Renders the production Home composition against an in-memory backend.
// Never imported by the app bundle. Loopback only.
import {createRoot} from 'react-dom/client';
import Home from '../../app/page';
import {PwaProvider} from '../../components/pwa';
import {BootSequence} from '../../components/boot-sequence';
import {useEffect, useState} from 'react';
import {activateLocale, LOCALE_STORAGE_KEY} from '../../lib/i18n';
import {buildFixture} from './fixture';
import {createSyntheticBackend, type QAControls} from './network';
import '../../app/globals.css';
import '../../app/design-system.css';
import '../../app/styles/tokens.css';
import '../../app/styles/typography.css';
import '../../app/styles/interface.css';

if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw Error('SYNTHETIC QA is loopback-only');

const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'light' ? 'light' : 'dark';
const variant = params.get('fixture') === 'empty' ? 'empty' : 'rich';
const {transport, controls} = createSyntheticBackend(buildFixture({theme, variant, timer: params.get('timer') === 'running'}));

// Mirrors the pre-paint appearance script in app/layout.tsx so the first frame matches the fixture theme.
// keepStorage=1 simulates a returning device (device-only UI flags survive a reload); account data is always synthetic.
if (params.get('keepStorage') !== '1') try {localStorage.clear(); sessionStorage.clear();} catch {/* storage may be unavailable */}
// lang=en|zh-CN stores the device language preference before the app starts (as a returning device would).
const lang = params.get('lang');
if (lang === 'en' || lang === 'zh-CN') try {localStorage.setItem(LOCALE_STORAGE_KEY, lang);} catch {/* storage may be unavailable */}
activateLocale();
const root = document.documentElement;
root.dataset.theme = theme;
root.classList.toggle('dark', theme === 'dark');
root.style.colorScheme = theme;

declare global {interface Window {__aetivaQA?: QAControls}}
window.__aetivaQA = controls;
const readDelay = Number(params.get('readDelay'));
if (readDelay > 0) controls.setReadDelay(readDelay);

/** bootDemo=<ms>: the launch sequence alone, as StagingWorkspace drives it, with readiness arriving after <ms>. */
function BootDemo({readyAfter}: {readyAfter: number}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), readyAfter);
    return () => clearTimeout(timer);
  }, [readyAfter]);
  return <><BootSequence ready={ready} failed={false}/>{ready && <p className="boot-demo-ready">ready</p>}</>;
}
const bootDemo = params.get('bootDemo');

createRoot(document.getElementById('root')!).render(
  bootDemo !== null
    ? <BootDemo readyAfter={Number(bootDemo) || 0}/>
    : <PwaProvider><Home transport={transport} startupAnimation={params.get('boot') === '1'}/></PwaProvider>,
);
