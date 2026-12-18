import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { LanguageProvider } from './context/LanguageContext';

const syncUiAnimations = () => {
  try {
    const saved = localStorage.getItem('mika_ui_animations');
    const reduce =
      saved === 'false' ||
      (saved === null && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    document.documentElement.classList.toggle('mika-reduce-motion', Boolean(reduce));
  } catch {}
};

syncUiAnimations();
window.addEventListener('mika_settings_changed', syncUiAnimations);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
