/* SPDX-FileCopyrightText: 2026 Hergenstadt | SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 */
/* Sprache der Oberfläche (Deutsch/Englisch). Reihenfolge: Wahl im Browser, Vorgabe des Servers (APP_LANG), Sprache des Browsers. */
/* UI language (German/English). Order: choice in this browser, server default (APP_LANG), browser language. */
(function (root) {
  'use strict';
  let saved = '';
  try { saved = localStorage.getItem('stb-lang') || ''; } catch {}
  const valid = (l) => l === 'de' || l === 'en';
  const lang = valid(saved) ? saved : valid(root.APP_LANG) ? root.APP_LANG : /^de\b/i.test(navigator.language || '') ? 'de' : 'en';
  const tr = (de, en) => (lang === 'en' ? en : de);
  root.I18N = { lang, tr, locale: tr('de-DE', 'en-GB'), set(l) { try { localStorage.setItem('stb-lang', l); } catch {} location.reload(); } };

  // Feste Texte aus index.html: data-en, data-en-title, data-en-placeholder, data-en-aria-label
  document.documentElement.lang = lang;
  if (lang !== 'en') return;
  for (const e of document.querySelectorAll('[data-en]')) e.textContent = e.dataset.en;
  for (const a of ['title', 'placeholder', 'aria-label']) for (const e of document.querySelectorAll(`[data-en-${a}]`)) e.setAttribute(a, e.getAttribute('data-en-' + a));
  document.title = 'Family Tree';
})(self);
