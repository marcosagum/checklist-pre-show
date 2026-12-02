// Teste de ponta a ponta: o checklist continua funcionando sem sinal.
// Sobe o servidor numa pasta temporária, abre o Edge sem janela em tamanho de celular,
// derruba o servidor para imitar a falta de sinal e confere que as marcações chegam depois.
// Rodar: node testes/sinal-fraco.mjs   (senhas e dados são só de teste)
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = 3461, PORTA_EDGE = 9346, URL_APP = `http://localhost:${PORTA}/`;
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const espera = ms => new Promise(r => setTimeout(r, ms));
const dadosDir = mkdtempSync(join(tmpdir(), 'ck-dados-'));
let falhas = 0;
const ok = (cond, txt) => { if (!cond) falhas++; console.log((cond ? 'OK    ' : 'FALHA ') + txt); };

let srv = null, edge = null;
// se algo travar, encerra tudo em vez de ficar pendurado
setTimeout(() => { console.log('TEMPO ESGOTADO'); try { srv && srv.kill(); edge && edge.kill(); } catch {} process.exit(2); }, 150000).unref();
async function ligarServidor() {
  srv = spawn(process.execPath, ['server.js'], { cwd: RAIZ, stdio: 'ignore', env: { ...process.env, PORT: String(PORTA), DADOS_DIR: dadosDir, SENHA: 'equipe123', SENHA_ADMIN: 'admin123' } });
  for (let i = 0; i < 40; i++) { await espera(150); try { if ((await fetch(URL_APP + 'api/health')).ok) return; } catch {} }
  throw new Error('servidor não subiu');
}
async function desligarServidor() { if (!srv) return; const p = new Promise(r => srv.once('exit', r)); srv.kill(); await p; srv = null; }

// pedidos feitos direto pelo teste (fora do navegador), como administrador
let cookieAdmin = '';
async function comoAdmin(metodo, caminho, corpo) {
  if (!cookieAdmin) {
    const r = await fetch(URL_APP + 'api/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ senha: 'admin123' }) });
    cookieAdmin = r.headers.get('set-cookie').split(';')[0];
  }
  const r = await fetch(URL_APP + caminho, { method: metodo, headers: { cookie: cookieAdmin, ...(corpo ? { 'content-type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  return r.status === 204 ? null : r.json();
}

await ligarServidor();
const inicial = JSON.parse(readFileSync(join(RAIZ, 'inicial.json'), 'utf8'));
const secoes = inicial.config.modelo.secoes;
const itens = secoes.flatMap(s => s.grupos.flatMap(g => g.itens.map(i => i.id)));
const [A, B, C, D] = itens;
const novoShow = (evento) => ({ evento, data: '2026-12-20', responsavel: 'Teste', criadoEm: Date.now(), finalizado: false, obsGeral: '', secoes, estado: {} });
await comoAdmin('PUT', 'api/doc/checklists/show1', novoShow('Show de teste'));
await comoAdmin('PUT', 'api/doc/checklists/show2', novoShow('Show que será excluído'));
const noServidor = async id => (await comoAdmin('GET', 'api/dados')).checklists[id];

// ---------- navegador ----------
const perfil = mkdtempSync(join(tmpdir(), 'edge-ck-'));
edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORTA_EDGE}`, `--user-data-dir=${perfil}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let alvo;
for (let i = 0; i < 40 && !alvo; i++) { await espera(250); try { alvo = (await (await fetch(`http://127.0.0.1:${PORTA_EDGE}/json`)).json()).find(t => t.type === 'page'); } catch {} }
const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let n = 0; const pend = new Map(); const erros = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
const cdp = (method, params = {}) => new Promise(r => { const id = ++n; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async expr => { const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.result?.value; };
const clicar = sel => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'NAO ACHEI ' + ${JSON.stringify(sel)}; e.click(); return 'ok'; })()`);
const marcar = (iid, v) => clicar(`[data-a="st"][data-iid="${iid}"][data-v="${v}"]`);
const marcado = (iid, v) => js(`document.querySelector('[data-a="st"][data-iid="${iid}"][data-v="${v}"]')?.getAttribute('aria-pressed') === 'true'`);
const faixa = () => js(`(() => { const e = document.getElementById('rede'); return e && !e.hidden ? e.textContent.replace(/\\s+/g, ' ').trim() : ''; })()`);
const toast = () => js(`(() => { const e = document.getElementById('toast'); return e && !e.hidden ? e.textContent : ''; })()`);
const FOTOS = process.env.FOTOS;
const foto = async nome => { if (!FOTOS) return; await espera(500); const r = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(FOTOS, nome), Buffer.from(r.result.data, 'base64')); };
const abrirPagina = async () => { await cdp('Page.navigate', { url: URL_APP }); await espera(1800); };
const abrirShow = async id => { await clicar('#tab-lista'); await espera(300); const r = await clicar(`[data-a="abrir"][data-id="${id}"]`); await espera(500); return r; };
const ate = async (f, ms = 12000) => { const fim = Date.now() + ms; while (Date.now() < fim) { if (await f()) return true; await espera(300); } return false; };

await cdp('Page.enable'); await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await abrirPagina();
await js(`fetch('api/entrar',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({senha:'equipe123'})}).then(r=>r.status)`);
await abrirPagina();
if (process.env.DEPURAR) console.log('registro:', await js(`navigator.serviceWorker.register('sw.js').then(r => 'ok ' + r.scope, e => String(e))`), await js(`fetch('sw.js').then(r => r.status + ' ' + r.headers.get('content-type'))`));
// primeira entrada: pede o nome uma vez
ok(await js(`!!document.getElementById('f-nome')`), 'na primeira entrada, pede o nome');
await js(`(() => { document.getElementById('nome').value = '  João  '; document.getElementById('f-nome').requestSubmit(); })()`); await espera(400);
ok(await js(`!document.getElementById('f-nome') && localStorage.getItem('ck-nome') === 'João'`), 'guarda o nome e segue para os shows');
ok(await ate(() => js(`navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))`)), 'a página fica guardada no celular (service worker ativo)');
await abrirPagina();

// 0. tela: próximo show em destaque, concluídos recolhidos, barra no show, botões largos
const amanha = new Date(Date.now() + 86400000), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
await comoAdmin('PATCH', 'api/doc/checklists/show1', { data: iso(amanha) });
await espera(1200);
ok(await js(`document.querySelector('.show')?.dataset.id`) === 'show1', 'o próximo show vem primeiro na lista');
ok(/amanhã/i.test(await js(`document.querySelector('.show .chip.prox')?.textContent || ''`)), 'o próximo show mostra "É amanhã"');
const nAntes = await js(`document.querySelectorAll('.show[data-a="abrir"]').length`);
await foto('1-lista.png');
await clicar('[data-a="ver-concl"]'); await espera(300);
ok(await js(`document.querySelectorAll('.show[data-a="abrir"]').length`) > nAntes, 'os concluídos ficam recolhidos e abrem no toque');
await foto('1b-lista-concluidos.png');
// 1. com sinal: tudo como antes
ok(await abrirShow('show1') === 'ok', 'abre o show');
await marcar(A, 'ok');
ok(await ate(async () => (await noServidor('show1')).estado?.[A]?.s === 'ok'), 'com sinal, a marcação chega ao servidor');
ok(await faixa() === '', 'com sinal e nada pendente, não aparece aviso');
{ const e = (await noServidor('show1')).estado[A];
  ok(e.por === 'João' && Number.isFinite(e.em) && Math.abs(Date.now() - e.em) < 60000, 'a marcação guarda quem marcou e a hora');
  ok(/Feito · João · \d\dh\d\d/.test(await js(`document.querySelector('[data-iid="${A}"]').closest('.item').querySelector('.quem')?.textContent || ''`)), 'o item mostra "Feito · João · 16h42"');
  await comoAdmin('PATCH', 'api/doc/checklists/show1', { estado: { [A]: { s: 'nao', por: 'Atrasado', em: e.em - 60000, obs: 'chegou depois' } } });
  const d = (await noServidor('show1')).estado[A];
  ok(d.s === 'ok' && d.por === 'João' && d.obs === 'chegou depois', 'marcação antiga que chega atrasada não passa por cima da mais nova (a observação entra)');
  await comoAdmin('PATCH', 'api/doc/checklists/show1', { estado: { [A]: { obs: '' } } }); }
ok(await js(`!!document.querySelector('.sticky .bar .b-ok')`), 'a página do show tem a barra de progresso');
ok(await js(`document.querySelector('.acts .seg').getBoundingClientRect().width`) > 240, 'no celular, os botões de marcar ocupam a largura da linha');
ok(await js(`document.documentElement.scrollWidth <= 390`), 'sem rolagem lateral');
await foto('2-show.png');

// 2. sem sinal: marca, escreve observação e nada se perde
await desligarServidor();
await marcar(B, 'nao'); await espera(300);
await marcar(C, 'na'); await espera(300);
await marcar(B, 'ok'); await espera(900);
ok(await marcado(B, 'ok') && await marcado(C, 'na'), 'sem sinal, a tela mostra o que foi marcado');
const f1 = await faixa();
ok(/sem sinal/i.test(f1) && /2 marcaç/i.test(f1), 'aviso mostra 2 marcações guardadas: "' + f1 + '"');
ok(!/não foi possível/i.test(await toast()), 'não aparece erro de "não foi possível salvar"');
await foto('3-sem-sinal.png');
await js(`window.scrollTo(0, 700)`); await foto('4-sem-sinal-rolado.png');

// 3. fecha e abre a página ainda sem sinal
await abrirPagina();
ok(await js(`!!document.querySelector('[data-a="abrir"][data-id="show1"]')`), 'sem sinal, a página abre de novo e mostra os shows');
await abrirShow('show1');
ok(await marcado(B, 'ok') && await marcado(C, 'na') && await marcado(A, 'ok'), 'as marcações continuam na tela depois de reabrir');
ok(/2 marcaç/i.test(await faixa()), 'o aviso continua depois de reabrir');
await marcar(D, 'ok'); await espera(600);
ok(/3 marcaç/i.test(await faixa()), 'marcação nova entra na conta (3)');

// 4. o sinal volta: tudo é enviado sozinho
await ligarServidor();
ok(await ate(async () => { const e = (await noServidor('show1')).estado || {}; return e[B]?.s === 'ok' && e[C]?.s === 'na' && e[D]?.s === 'ok'; }, 30000), 'quando o sinal volta, as marcações chegam ao servidor sozinhas');
ok(await ate(async () => await faixa() === ''), 'o aviso some depois do envio');
ok(await js(`!JSON.parse(localStorage.getItem('ck-fila-v1') || '[]').length`), 'a fila do celular fica vazia');

// 5. sem sinal, marca num show que o administrador exclui enquanto isso
await abrirShow('show2');
await desligarServidor();
await marcar(A, 'ok'); await espera(600);
await abrirShow('show1');
await marcar(A, 'na'); await espera(600);
await ligarServidor();
await comoAdmin('DELETE', 'api/doc/checklists/show2');
ok(await ate(async () => (await noServidor('show1')).estado?.[A]?.s === 'na', 30000), 'a marcação do show que existe chega mesmo com outra presa na fila');
ok(await ate(async () => await faixa() === ''), 'a marcação do show excluído é descartada e a fila não trava');

// 6. sem sinal, o que não é marcação avisa que precisa de internet
await js(`fetch('api/sair',{method:'POST'}).then(()=>fetch('api/entrar',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({senha:'admin123'})})).then(r=>r.status)`);
await abrirPagina(); await abrirShow('show1');
await desligarServidor();
await clicar('[data-a="finalizar"]'); await espera(900);
ok(/internet|sinal|conex/i.test(await toast()), 'ação de administrador sem sinal avisa: "' + await toast() + '"');
await ligarServidor(); await espera(500);
ok((await noServidor('show1')).finalizado === false, 'ação de administrador sem sinal não fica na fila');

console.log(erros.length ? 'ERROS NA PÁGINA: ' + erros.join(' | ') : 'sem erros na página');
if (erros.length) falhas++;
ws.close(); edge.kill(); await desligarServidor();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
