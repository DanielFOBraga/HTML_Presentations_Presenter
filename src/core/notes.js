'use strict';

/**
 * Notas do orador editadas na app.
 *
 * Ficam num ficheiro ao lado da apresentação — `<nome>.notas.json` — e nunca
 * dentro do HTML: o original não é alterado (e reescrever 12 MB à pressa antes
 * de apresentar é o pior sítio para um engano). A cache do deck também não se
 * mexe, porque a chave dela é o caminho, a data e o tamanho do .html.
 *
 * Cada nota é guardada pelo rótulo do slide (`data-label`, ou o título), não
 * pela posição: com percursos o deck retira slides e as posições mudam, e um
 * deck regenerado pode trocar a ordem. Rótulos repetidos levam " #2", " #3"…
 *
 * Formato:
 *   { "version": 1, "deck": "<nome>.html", "notes": { "<rótulo>": "<texto>" } }
 * Uma entrada guardada vale sempre mais do que a nota do próprio deck, mesmo
 * vazia ("" = apagada). Sem entrada, fica a nota do deck.
 */

const fs = require('fs');
const path = require('path');

const SUFFIX = '.notas.json';

/** Caminho do ficheiro de notas de uma apresentação. */
function sidecarPath(deckPath) {
  const dir = path.dirname(deckPath);
  const base = path.basename(deckPath, path.extname(deckPath));
  return path.join(dir, base + SUFFIX);
}

/** Chaves estáveis para uma lista de rótulos: repetidos levam " #N". */
function keysFor(labels) {
  const seen = new Map();
  return labels.map((label) => {
    const base = String(label || '').trim() || 'Slide';
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} #${n}`;
  });
}

/** Lê as notas guardadas. Ficheiro em falta ou ilegível → `{}`. */
function read(deckPath) {
  try {
    const data = JSON.parse(fs.readFileSync(sidecarPath(deckPath), 'utf8'));
    const notes = data && typeof data === 'object' ? data.notes : null;
    if (!notes || typeof notes !== 'object' || Array.isArray(notes)) return {};
    const out = {};
    for (const [key, text] of Object.entries(notes)) {
      if (typeof text === 'string') out[key] = text;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Grava uma nota. `text === null` remove a entrada (volta a valer a do deck).
 * Escreve para um temporário e troca, para um corte a meio não deixar o
 * ficheiro estragado.
 * @returns {Record<string,string>} todas as notas guardadas, depois da escrita
 */
function save(deckPath, key, text) {
  const notes = read(deckPath);
  if (text === null || text === undefined) delete notes[key];
  else notes[key] = String(text);

  const file = sidecarPath(deckPath);
  const body = JSON.stringify({ version: 1, deck: path.basename(deckPath), notes }, null, 2) + '\n';

  if (!Object.keys(notes).length) {
    // Nada guardado: não deixar um ficheiro vazio para trás.
    try { fs.unlinkSync(file); } catch { /* já não existia */ }
    return notes;
  }

  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, body, 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* noop */ }
    // A troca pode falhar se o ficheiro estiver preso (ex.: sincronização do
    // OneDrive); escrever diretamente é melhor do que perder a nota.
    if (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES') {
      fs.writeFileSync(file, body, 'utf8');
    } else {
      throw err;
    }
  }
  return notes;
}

/**
 * Junta as notas do deck com as guardadas.
 * @param {string[]} deckNotes  notas do próprio deck, por posição
 * @param {string[]} labels     rótulos dos slides, por posição
 * @param {Record<string,string>} saved
 * @returns {{keys: string[], notes: string[]}}
 */
function merge(deckNotes, labels, saved) {
  const keys = keysFor(labels);
  const notes = keys.map((key, i) => (
    Object.prototype.hasOwnProperty.call(saved || {}, key) ? saved[key] : (deckNotes[i] || '')
  ));
  return { keys, notes };
}

module.exports = { SUFFIX, sidecarPath, keysFor, read, save, merge };
