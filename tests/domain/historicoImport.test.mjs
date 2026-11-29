import test from 'node:test';
import assert from 'node:assert/strict';
import { lerCsv, prepararImportacao, LIMITE_LINHAS } from '../../public/js/domain/historicoImport.js';

const AGORA = '2026-11-29T12:00:00.000Z';
const ctx = (extra) => Object.assign({ existentes: [], employees: [{ id: 7, name: 'Ana Souza' }], autor: { name: 'Admin', role: 'admin' }, agora: AGORA }, extra || {});

test('lerCsv respeita aspas, vírgula dentro do texto e aspas escapadas', () => {
  const r = lerCsv('uid;parecer;responsavel\r\nNB-1;"trocou tela, bateria ""nova""";Ana\r\nNB-2;ok;Bruno');
  assert.equal(r.length, 2);
  assert.equal(r[0].parecer, 'trocou tela, bateria "nova"');
  assert.equal(r[0].responsavel, 'Ana');
  assert.equal(r[1].uid, 'NB-2');
});

test('lerCsv aceita separador vírgula e quebra de linha dentro de aspas', () => {
  const r = lerCsv('uid,parecer\nNB-1,"linha1\nlinha2"\n');
  assert.equal(r.length, 1);
  assert.equal(r[0].parecer, 'linha1\nlinha2');
});

test('lerCsv sem dados devolve lista vazia', () => {
  assert.deepEqual(lerCsv(''), []);
  assert.deepEqual(lerCsv('uid;parecer'), []);
});

test('registro válido ganha origem importado, id de colaborador e data normalizada', () => {
  const r = prepararImportacao([{ uid: 'NB-1', parecer: 'Trocou HD', assignee: 'ana souza', created_at: '2026-03-10T12:00:00Z' }], ctx());
  assert.equal(r.validos.length, 1);
  const h = r.validos[0];
  assert.equal(h.origem, 'importado');
  assert.equal(h.colaborador_id, 7);
  assert.equal(h.created_at, '2026-03-10T12:00:00.000Z');
});

test('tipo errado (objeto/lista) é ignorado em vez de quebrar a busca depois', () => {
  const r = prepararImportacao([{ uid: { x: 1 }, parecer: 'a' }, { uid: 'NB-1', parecer: ['a'] }, { uid: 12, parecer: 34 }], ctx());
  assert.equal(r.ignorados.length, 2);
  assert.equal(r.validos.length, 1);
  assert.equal(typeof r.validos[0].asset_uid, 'string');
  assert.equal(typeof r.validos[0].parecer, 'string');
});

test('data inválida não vira Invalid Date: usa a data da importação e conta o ajuste', () => {
  const r = prepararImportacao([{ uid: 'NB-1', parecer: 'x', created_at: 'lixo' }], ctx());
  assert.equal(r.validos[0].created_at, AGORA);
  assert.equal(r.dataAjustada, 1);
});

test('importar o mesmo arquivo de novo não duplica', () => {
  const linhas = [{ uid: 'NB-1', parecer: 'Trocou HD', created_at: '2026-03-10T12:00:00Z' }];
  const primeira = prepararImportacao(linhas, ctx());
  const segunda = prepararImportacao(linhas, ctx({ existentes: primeira.validos }));
  assert.equal(segunda.validos.length, 0);
  assert.equal(segunda.duplicados, 1);
});

test('linha repetida dentro do próprio arquivo também conta como duplicada', () => {
  const r = prepararImportacao([{ uid: 'NB-1', parecer: 'a' }, { uid: ' nb-1 ', parecer: 'A' }], ctx());
  assert.equal(r.validos.length, 1);
  assert.equal(r.duplicados, 1);
});

test('linha sem ativo e sem descrição é ignorada; sem UID usa NÃO INFORMADO', () => {
  const r = prepararImportacao([{}, { parecer: 'só texto' }], ctx());
  assert.equal(r.ignorados.length, 1);
  assert.equal(r.validos[0].asset_uid, 'NÃO INFORMADO');
});

test('colaborador com nome repetido não recebe id (ambíguo)', () => {
  const r = prepararImportacao([{ uid: 'NB-1', parecer: 'x', assignee: 'Ana' }], ctx({ employees: [{ id: 1, name: 'Ana' }, { id: 2, name: 'Ana' }] }));
  assert.equal(r.validos[0].colaborador_id, null);
});

test('arquivo com linhas demais é recusado inteiro', () => {
  const muitas = Array.from({ length: LIMITE_LINHAS + 1 }, (_, i) => ({ uid: 'U' + i, parecer: 'x' }));
  const r = prepararImportacao(muitas, ctx());
  assert.equal(r.validos.length, 0);
  assert.equal(r.ignorados.length, 1);
});
