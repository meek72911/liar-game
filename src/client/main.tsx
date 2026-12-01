import { initTheme } from './theme';
initTheme();
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/manrope';
import './styles.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
