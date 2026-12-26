import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initPWAInstallGlobals} from './utils/pwaInstall.ts';

initPWAInstallGlobals();

createRoot(document.getElementById('root')!).render(<App />);
