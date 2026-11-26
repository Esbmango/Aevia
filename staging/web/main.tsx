import React from 'react';
import {createRoot} from 'react-dom/client';
import {StagingWorkspace} from '../../components/staging-workspace';
import {PwaProvider} from '../../components/pwa';
import {StagingConnection} from '../../lib/staging-connection';
import {startupTheme} from '../../lib/startup-presentation';
import {activateLocale} from '../../lib/i18n';
import {THEME_COLOR} from '../../lib/theme';
import '../../app/globals.css';
import '../../app/design-system.css';
import '../../app/styles/tokens.css';
import '../../app/styles/typography.css';
import '../../app/styles/interface.css';

// Replaced only by the reviewed build; no URL/localStorage identity or Sites fallback.
declare const AETIVA_STAGING_ORIGIN:string;
declare const AETIVA_STAGING_NAMESPACE:string;
const connection=new StagingConnection({origin:AETIVA_STAGING_ORIGIN,namespace:AETIVA_STAGING_NAMESPACE});
// Appearance alone may be restored before authentication; never task/account/Vault content.
let theme:'light'|'dark'='dark';
try{theme=startupTheme(localStorage.getItem('aevia-appearance'));}catch{/* blocked storage uses manifest's dark background */}
document.documentElement.dataset.theme=theme;
document.documentElement.classList.toggle('dark',theme==='dark');
document.documentElement.style.colorScheme=theme;
document.querySelector('meta[name="theme-color"]')?.setAttribute('content',THEME_COLOR[theme]);
// UI language is a device-only preference (no account data); applied before the first client-only render.
activateLocale();
createRoot(document.getElementById('root')!).render(<PwaProvider><StagingWorkspace connection={connection}/></PwaProvider>);
