import { invoke, isTauri } from '@tauri-apps/api/core';

// Keep this page independent from React and from the engine IPC subscriptions.
const root = document.documentElement;
try {
  if (localStorage.getItem('lexift.reduce-motion') === '1') root.classList.add('no-motion');
} catch { /* The system preference still applies if storage is disabled. */ }

const brand = document.querySelector<HTMLElement>('.splash-brand')!;
root.classList.add('playing');
const animations = brand.getAnimations({subtree:true});
if (isTauri()) {
  // The ambient background and the indeterminate line are deliberately excluded.
  const complete = Promise.allSettled(animations.map(animation => animation.finished));
  void Promise.race([complete, new Promise(resolve => setTimeout(resolve, 860))])
    .then(() => invoke('intro_complete'))
    .catch(() => { /* Main may already have closed us on error or timeout. */ });
}
