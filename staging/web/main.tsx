import React from 'react';
import {createRoot} from 'react-dom/client';
import {StagingWorkspace} from '../../components/staging-workspace';
import {PwaProvider} from '../../components/pwa';
import {StagingConnection} from '../../lib/staging-connection';
import '../../app/globals.css';
import '../../app/design-system.css';
import '../../app/styles/tokens.css';
import '../../app/styles/typography.css';
import '../../app/styles/interface.css';

// Replaced only by the reviewed build; no URL/localStorage identity or Sites fallback.
declare const AETIVA_STAGING_ORIGIN:string;
declare const AETIVA_STAGING_NAMESPACE:string;
const connection=new StagingConnection({origin:AETIVA_STAGING_ORIGIN,namespace:AETIVA_STAGING_NAMESPACE});
createRoot(document.getElementById('root')!).render(<PwaProvider><StagingWorkspace connection={connection}/></PwaProvider>);
