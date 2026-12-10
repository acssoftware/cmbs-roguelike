// O TITULO PROPRIO DA FORMACAO (FORMATO 134 e 134.3, 06/12/2026).
//
// O no de formacao do .btt pode trazer um nome: bit 0x10 do byte de flags em +7 do registro e `u16 len | texto` em +20,
// logo depois do par de tipo (secao 97; e o "Easy Company" dos cenarios de fabrica). Provado em jogo na ZZ NOMES: o nome
// aparece na linha de formacao de toda unidade dela, e o QG ganha " HQ" sozinho ("Raven Platoon HQ"). O nome mora no
// arquivo da BATALHA, nao no roster do save — por isso o app o regrava em cada batalha que monta, e o core da campanha
// fica sem nome nenhum (as ferramentas que mexem no core, como a troca de equipamento, recusam registro com nome).
//
// Formacao nao tem o `u16` de tripulacao, entao o nome e sempre em +20. Nenhum contador depende do tamanho do registro:
// o de filhos fica no enchimento antes do primeiro filho e anda junto, e A, N e K do cabecalho contam registros.
// O inverso e `limparNomes` (acrescentar.mjs).
import { abrirCompleto } from './anexar2.mjs';
import { fimDoConteudo } from './core.mjs';
import { codificarComoJogo } from './escape.mjs';
import { reconstruir } from './rebuild.mjs';
import { percorrer, nos } from './estrutura.mjs';

// O que o jogo mostra sem susto: ASCII imprimivel, 1 a 30 caracteres, sem espaco nas pontas (o painel corta perto de 24).
export const TITULO = /^[\x21-\x7e](?:[\x20-\x7e]{0,28}[\x21-\x7e])?$/;

// As formacoes com cauda core, por core id: { coreId: { r, k, nome } } — nome = o titulo que ja tem, ou null.
function formacoesDoCore(X) {
  const c = X.completo; const out = new Map();
  X.R.forEach((r, k) => {
    if (!r.form) return;
    let i; try { i = fimDoConteudo(c, r, X.R[k + 1] ? X.R[k + 1].c : c.length); } catch { return; }
    if (i.kind !== 'formacao' || !i.core) return;
    const id = c.readUInt32LE(i.fim);
    const nome = (c[r.c + 7] & 0x10) ? c.toString('latin1', r.c + 22, r.c + 22 + c.readUInt16LE(r.c + 20)) : null;
    out.set(id, { r, k, nome });
  });
  return out;
}

// { coreId: titulo } das formacoes com nome, lido pela ESTRUTURA (estrutura.mjs) — a contraprova independente da
// varredura de padrao. Unidade com nome (o app nunca escreve) aparece tambem, para quem confere acusar.
export function lerNomes(arquivo) {
  const E = percorrer(abrirCompleto(arquivo).completo); const out = {};
  for (const n of nos(E)) if (n.temNome && n.core) out[n.core] = n.nome;
  return out;
}

// `porCoreId`: { coreId: 'Ghost Company' } — texto vazio apaga o titulo. So formacao com cauda core.
export function escreverNomes(entrada, saida, porCoreId) {
  const pedidos = new Map(Object.entries(porCoreId || {}).map(([id, t]) => [Number(id), String(t ?? '').trim()]));
  for (const [id, t] of pedidos) if (t && !TITULO.test(t)) throw new Error(`titulo invalido para a formacao ${id}: "${t}" (1 a 30 caracteres ASCII imprimiveis)`);
  const X = abrirCompleto(entrada); const c = X.completo;
  const forms = formacoesDoCore(X);
  const faltam = [...pedidos.keys()].filter((id) => !forms.has(id));
  if (faltam.length) throw new Error(`core id sem formacao no arquivo: ${faltam.join(', ')}`);

  const antes = percorrer(c); const nosAntes = nos(antes);
  const alvos = [...pedidos].map(([id, t]) => ({ id, t, ...forms.get(id) })).sort((a, b) => a.r.c - b.r.c);
  const partes = []; let pos = 0; const escritos = [];
  for (const a of alvos) {
    const o = a.r.c + 20;
    const velho = (c[a.r.c + 7] & 0x10) ? 2 + c.readUInt16LE(o) : 0;
    partes.push(c.subarray(pos, a.r.c + 7), Buffer.from([a.t ? c[a.r.c + 7] | 0x10 : c[a.r.c + 7] & ~0x10]), c.subarray(a.r.c + 8, o));
    if (a.t) { const txt = Buffer.from(a.t, 'latin1'); const l = Buffer.alloc(2); l.writeUInt16LE(txt.length); partes.push(l, txt); }
    pos = o + velho;
    escritos.push({ coreId: a.id, nome: a.t || null, nomeAntigo: a.nome });
  }
  partes.push(c.subarray(pos));
  const novo = Buffer.concat(partes);
  reconstruir(entrada, saida, (x, k) => (k === 1 ? codificarComoJogo(novo, X.d.esc) : x));

  // Conferencia no arquivo gravado, pela estrutura: mesmos nos, os titulos pedidos, nenhum outro no mudou de nome.
  const nosDepois = nos(percorrer(abrirCompleto(saida).completo));
  if (nosDepois.length !== nosAntes.length) throw new Error(`o titulo mudou a arvore: ${nosAntes.length} nos viraram ${nosDepois.length}`);
  nosDepois.forEach((n, k) => {
    const m = nosAntes[k];
    if (n.id !== m.id || n.core !== m.core || n.filhos.length !== m.filhos.length) throw new Error(`o titulo deslocou o no ${m.id}`);
    const quer = pedidos.has(n.core) && n.tipo === 2 ? pedidos.get(n.core) : (m.temNome ? m.nome : '');
    if ((n.temNome ? n.nome : '') !== quer) throw new Error(`no ${n.id} (core ${n.core}): titulo "${n.nome ?? ''}", esperado "${quer}"`);
  });
  return { escritos, bytes: novo.length - c.length };
}
