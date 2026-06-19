/*
 * Xwift — parse worker.
 *
 * The whole point of running this off the main thread: parsing a large XML
 * document never freezes the viewer tab. The worker imports the same
 * dependency-free core the tests exercise, parses, and ships the tree + errors
 * back. Pretty-printing happens on the main thread (cheap; it already holds the
 * tree), so the worker's only job is the heavy scan.
 */

'use strict';

importScripts('xmlcore.js');

self.onmessage = (e) => {
  const msg = e.data || {};
  const { id, text } = msg;
  try {
    const { document, errors } = self.XmlCore.parseXml(typeof text === 'string' ? text : '');
    self.postMessage({ id, ok: true, tree: document, errors, length: (text || '').length });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
