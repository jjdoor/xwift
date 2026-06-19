'use strict';

const api = globalThis.browser || globalThis.chrome;

document.getElementById('format').addEventListener('click', () => {
  api.runtime.sendMessage({ action: 'formatPage' }, () => window.close());
});

document.getElementById('open').addEventListener('click', () => {
  api.runtime.sendMessage({ action: 'openBlank' }, () => window.close());
});
