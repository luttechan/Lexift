import React from 'react';
import ReactDOM from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Popup } from './Popup';
import { Selector } from './Selector';
import './styles.css';

const route = new URLSearchParams(location.search);
if (route.has('notice-popup')) {
  document.documentElement.classList.add('notice-window');
}
if (route.has('selector')) {
  document.documentElement.classList.add('selector-window');
}

// Hidden tool windows have no initial paint to flush deferred React effects.
// Install their IPC subscriptions during the initial commit instead.
const root=ReactDOM.createRoot(document.getElementById('root')!);
flushSync(()=>root.render(<React.StrictMode>{route.has('selector')?<Selector/>:<Popup candidate={route.has('candidate')}/>}</React.StrictMode>));
