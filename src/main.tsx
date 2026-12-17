import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { initializeFirebase } from './firebase';
import './index.css';

const root = createRoot(document.getElementById('root')!);
initializeFirebase().then(
  () => root.render(<StrictMode><App /></StrictMode>),
  () => root.render(<p role="alert" className="p-8">Unable to load DocuMind. Check the server configuration.</p>),
);
