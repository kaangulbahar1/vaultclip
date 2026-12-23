import { createRoot } from 'react-dom/client';
import '@fontsource-variable/schibsted-grotesk/wght.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/views.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
