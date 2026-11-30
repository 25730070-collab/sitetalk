import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initSync } from './services/sync';
import { cap } from './services/platform';
import { onStorageWarning } from './store';
import { toast } from './ui/kit';
import './styles.css';

onStorageWarning((m) => toast(m, 'error', 6000));
createRoot(document.getElementById('root')!).render(<App />);
// 플랫폼 기능은 있으면 쓰고, 없으면 조용히 브라우저 기본 기능으로 동작
cap('downloads');
initSync().catch(() => undefined);
