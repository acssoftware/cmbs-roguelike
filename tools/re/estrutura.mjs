// O .btt PERCORRIDO PELA ESTRUTURA (FORMATO secao 134, 06/12/2026). So leitura.
//
// Ate aqui o fim do mapa e o inicio da forca saiam de um marcador (`transplante.marcador`) e os registros de uma
// varredura de padrao (`regs.registros`), com cercas para os casos em que o padrao engana (E70, E146, E169, 313).
// O arquivo e uma sequencia de blocos com contagem ou tamanho declarados, entao ele pode ser andado do comeco ao fim.
// O layout foi publicado pelo mod da comunidade Combat-Mission-AIO (github.com/Yuimi062/Combat-Mission-AIO,
// map_importer/source_cmbs.py e scenario_toe.py). Aquele codigo tem licenca nao comercial: nada dele foi copiado,
// so o layout, e cada campo usado aqui foi conferido nos nossos arquivos (467 cenarios e mapas de QB lidos ate o
// enchimento final; nomes e ordinal provados em jogo na ZZ NOMES).
//
// Corrente completa (`escape.expandir`), a partir de 0x115:
//   u8 n + n bytes | u8 flag (1: 1 B, u16 str, u16 str, 1 B) | u8 modo | u16 versao
//   u32, i16 x, i16 y, i16 largura, i16 altura
//   u32 predios  x (11 B, i16, u32 n, n x 16 B)       u32 extras x 7 B       u32 objetos x 8 B
//   celulas x (5 B; bit alto do 1o = tem texto: u16 len + texto)      celulas x 4 B (u16 elevacao, u8, u8)      48 B
//   u32 len + bloco de IA        u32 len + "world state" (objetivos, zonas, clima, hora)
//   FORCA: u32 custo (nosso m+5), u32 unidades (m+9); por lado: u32 raizes + nos; u32 reforcos x (8 B, u16 str);
//   2 B; enchimento (200 zeros + 50..90 aleatorios).
//
// O NO da forca (`no`): u32 id; 9 bytes de bits lidos do mais alto para o mais baixo; byte; u16 token; i8 camuflagem;
// [u16 tripulacao se o bit]; [u16 len + NOME se o bit 0x10 do 1o byte de bits]; [4 B se tipo 3]; u32 semente;
// [u32 + 17 B de posicionamento salvo nos tipos 2, 9, 10]; subdep x 18 B; u8 n + n x u16; u32 core
// (0 fora da campanha; senao 3 B + u16 len + texto); u32 filhos + os filhos.
// Tipos vistos: 2 formacao, 4 veiculo, 5 time/esquadra, 6 QG, 9 peca fora do mapa.
import fs from 'fs';
import path from 'path';

const CAMPOS = [['f3c', 1], ['f3d', 1], ['f3e', 1], ['temNome', 1], ['temTripulacao', 1], ['tipo', 4], ['ordinal', 5],
  ['subdep', 2], ['experiencia', 3], ['motivacao', 3], ['eq', 3], ['fitness', 2], ['lideranca', 3], ['efetivo', 3],
  ['suprimento', 3], ['res', 2], ['f118', 1], ['fb0', 1], ['ramo', 5], ['t0', 3], ['t1', 3], ['grupoIA', 4],
  ['nacao', 5], ['f114', 4], ['veiculo', 3], ['pad', 5]];

export function percorrer(completo) {
  const c = Buffer.isBuffer(completo) ? completo : Buffer.from(completo);
  let p = 0x115;
  const u8 = () => c[p++];
  const u16 = () => { const v = c.readUInt16LE(p); p += 2; return v; };
  const i16 = () => { const v = c.readInt16LE(p); p += 2; return v; };
  const u32 = () => { const v = c.readUInt32LE(p); p += 4; return v; };
  const texto = () => { const l = u16(); const t = c.toString('latin1', p, p + l); p += l; return t; };
  const conferir = (cond, msg) => { if (!cond) throw new Error(`${msg} (offset ${p})`); };

  { const n = u8(); p += n; }
  const flag = u8();
  if (flag === 1) { p += 1; p += 2 + c.readUInt16LE(p); p += 2 + c.readUInt16LE(p); p += 1; } else conferir(flag === 0, `flag de cabecalho ${flag}`);
  const modo = u8(); const versao = u16();
  u32(); const x = i16(), y = i16(), largura = i16(), altura = i16();
  conferir(largura > 0 && altura > 0 && largura * altura * 9 < c.length, `grade ${largura}x${altura}`);
  const predios = u32(); for (let i = 0; i < predios; i++) { p += 13; const n = u32(); p += n * 16; }
  const extras = u32(); p += extras * 7;
  const objetos = u32(); p += objetos * 8;
  const celulas = largura * altura;
  for (let i = 0; i < celulas; i++) { const comTexto = c[p] >> 7; p += 5; if (comTexto) p += 2 + c.readUInt16LE(p); }
  p += celulas * 4 + 48;
  const fimDoMapa = p;
  const ia = { len: u32(), ini: p }; p += ia.len;
  const mundo = { len: u32(), ini: p }; p += mundo.len;
  conferir(p + 16 <= c.length, 'IA/world state alem do fim');
  const forca = p;

  const no = (profundidade) => {
    conferir(profundidade < 12, 'arvore funda demais');
    const off = p; const id = u32();
    let bit = 0; const bits = c.subarray(p, p + 9); p += 9;
    const n = { id, off };
    for (const [k, w] of CAMPOS) { let v = 0; for (let j = 0; j < w; j++, bit++) v = (v << 1) | ((bits[bit >> 3] >> (7 - (bit & 7))) & 1); n[k] = v; }
    p += 1; n.token = u16(); p += 1;
    if (n.temTripulacao) n.tripulacao = u16();
    if (n.temNome) { n.nomeOff = p; n.nome = texto(); }
    if (n.tipo === 3) p += 4;
    n.semente = u32();
    if (![2, 9, 10].includes(n.tipo)) p += 4 + 17;
    p += n.subdep * 18;
    { const n = u8(); p += 2 * n; }
    n.core = u32();
    if (n.core) { p += 3; n.coreNomeOff = p; n.coreNome = texto(); }
    const k = u32(); conferir(k < 1000, `no ${id}: ${k} filhos`);
    n.filhos = []; for (let i = 0; i < k; i++) n.filhos.push(no(profundidade + 1));
    return n;
  };
  const custo = u32(), unidades = u32();
  const lados = [];
  for (let s = 0; s < 2; s++) { const k = u32(); conferir(k < 500, `lado ${s}: ${k} raizes`); const rs = []; for (let i = 0; i < k; i++) rs.push(no(0)); lados.push(rs); }
  const reforcos = []; const nr = u32(); conferir(nr < 1000, `${nr} reforcos`);
  for (let i = 0; i < nr; i++) { p += 8; reforcos.push(texto()); }
  p += 2;
  const enchimento = c.length - p;
  conferir(enchimento >= 200 && enchimento <= 300, `sobram ${enchimento} bytes depois da forca`);
  return { modo, versao, x, y, largura, altura, predios, extras, objetos, fimDoMapa, ia, mundo, forca, custo, unidades, lados, reforcos, enchimento };
}

export const nos = (E) => { const out = []; const v = (n) => { out.push(n); n.filhos.forEach(v); }; E.lados.flat().forEach(v); return out; };

// Linha de comando: compara a estrutura com o nosso marcador e a nossa varredura.
//   node tools/re/estrutura.mjs <arquivo.btt | pasta>...
if (process.argv[1] && /estrutura\.mjs$/.test(process.argv[1])) {
  const { abrirCompleto } = await import('./anexar2.mjs');
  const arquivos = process.argv.slice(2).flatMap((a) => (fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter((f) => /\.btt$/i.test(f)).map((f) => path.join(a, f)) : [a]));
  let iguais = 0;
  for (const f of arquivos) {
    try {
      const A = abrirCompleto(f); const E = percorrer(A.completo); const N = nos(E);
      const marcadorOk = A.m !== undefined && A.m + 5 === E.forca, contagemOk = N.length === A.R.length;
      if (marcadorOk && contagemOk) iguais++;
      const nomes = N.filter((n) => n.temNome).map((n) => `${n.id}:${n.nome}`);
      console.log(`${marcadorOk && contagemOk ? 'igual ' : 'DIFERE'} ${path.basename(f)} | v${E.versao.toString(16)} ${E.largura}x${E.altura} | forca@${E.forca} (marcador ${A.m === undefined ? '-' : A.m + 5}) | nos ${E.lados.map((l) => nos({ lados: [l] }).length).join('+')} (varredura ${A.R.length})${nomes.length ? ' | nomes ' + nomes.slice(0, 4).join(', ') : ''}`);
    } catch (e) { console.log(`ERRO   ${path.basename(f)} | ${e.message}`); }
  }
  console.log(`${iguais} de ${arquivos.length} iguais ao marcador e a varredura`);
}
