'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const notes = require('../src/core/notes');

function tempDeck() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-'));
  const deck = path.join(dir, 'O Meu Deck.html');
  fs.writeFileSync(deck, '<html></html>');
  return { dir, deck, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('o ficheiro de notas fica ao lado do deck, com o mesmo nome', () => {
  assert.equal(
    notes.sidecarPath(path.join('C:', 'x', 'Deck final.html')),
    path.join('C:', 'x', 'Deck final.notas.json'),
  );
});

test('rótulos repetidos levam um número; vazios passam a "Slide"', () => {
  assert.deepEqual(
    notes.keysFor(['Capa', 'Índice', 'Capa', '', 'Capa']),
    ['Capa', 'Índice', 'Capa #2', 'Slide', 'Capa #3'],
  );
});

test('sem ficheiro, ou com ficheiro estragado, não há notas guardadas', () => {
  const t = tempDeck();
  try {
    assert.deepEqual(notes.read(t.deck), {});
    fs.writeFileSync(notes.sidecarPath(t.deck), '{ isto não é json');
    assert.deepEqual(notes.read(t.deck), {});
  } finally { t.cleanup(); }
});

test('gravar, ler e remover; o HTML original não é tocado', () => {
  const t = tempDeck();
  try {
    const before = fs.readFileSync(t.deck, 'utf8');
    notes.save(t.deck, 'Capa', 'Bom dia a todos.\nApresentar a equipa.');
    notes.save(t.deck, 'Índice', '');
    assert.deepEqual(notes.read(t.deck), { Capa: 'Bom dia a todos.\nApresentar a equipa.', 'Índice': '' });

    const file = JSON.parse(fs.readFileSync(notes.sidecarPath(t.deck), 'utf8'));
    assert.equal(file.version, 1);
    assert.equal(file.deck, 'O Meu Deck.html');

    notes.save(t.deck, 'Índice', null);
    assert.deepEqual(notes.read(t.deck), { Capa: 'Bom dia a todos.\nApresentar a equipa.' });

    // Sem notas nenhumas, o ficheiro desaparece.
    notes.save(t.deck, 'Capa', null);
    assert.equal(fs.existsSync(notes.sidecarPath(t.deck)), false);

    assert.equal(fs.readFileSync(t.deck, 'utf8'), before);
    assert.deepEqual(fs.readdirSync(t.dir), ['O Meu Deck.html']);   // nem temporários
  } finally { t.cleanup(); }
});

test('as notas guardadas valem mais do que as do deck, mesmo vazias', () => {
  const merged = notes.merge(
    ['nota do deck 1', 'nota do deck 2', ''],
    ['Capa', 'Índice', 'Fim'],
    { 'Índice': '', Fim: 'Obrigado!' },
  );
  assert.deepEqual(merged, {
    keys: ['Capa', 'Índice', 'Fim'],
    notes: ['nota do deck 1', '', 'Obrigado!'],
  });
});

test('as notas seguem o rótulo do slide, não a posição (percursos)', () => {
  const saved = { 'Pedido · ENESII': 'Falar do financiamento.' };
  // Percurso ENESII: o slide da Indústria foi retirado, as posições mudaram.
  const merged = notes.merge([], ['Capa', 'Pedido · ENESII', 'Fim'], saved);
  assert.deepEqual(merged.notes, ['', 'Falar do financiamento.', '']);
});
