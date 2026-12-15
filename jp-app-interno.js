/* ============================================================
   Área Interna — aba "Aplicativo do Cliente"
   • Pedidos de atendimento enviados pelo aplicativo (app/)
   • Clientes cadastrados no aplicativo: o escritório confere o CPF e
     "libera" o cadastro, ligando-o a um cliente da Carteira de Clientes.
   • Publica em app_processos/{uid} os processos de cada cliente liberado
     (mesmas informações da Consulta Processual do site: status, prazo
     em aberto e audiência; nada de honorários, banco ou observações).
   Usa as variáveis da página: CACHE, PERM, escapeHtml, saveStoredClientes.
   ============================================================ */
import {
  db, auth, doc, getDocs, setDoc, updateDoc, deleteDoc, collection, onSnapshot, serverTimestamp, linkZap
} from "./jp-firebase.js";

const $ = id => document.getElementById(id);
const so = t => String(t || "").replace(/\D/g, "");
const esc = t => escapeHtml(t == null ? "" : String(t));
const hojeStr = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const fmtCPF = c => { c = so(c); return c.length === 11 ? c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : c; };
// Telefone: brasileiro (DDD + número) ou de outro país, começando com + e o código do país
const ehIntl = t => /^\s*(\+|00)/.test(String(t || ""));
const fmtTel = t => {
  if (ehIntl(t)) return "+" + so(String(t).replace(/^\s*00/, ""));
  t = so(t); if (t.length === 11) return "(" + t.slice(0, 2) + ") " + t.slice(2, 7) + "-" + t.slice(7); if (t.length === 10) return "(" + t.slice(0, 2) + ") " + t.slice(2, 6) + "-" + t.slice(6); return t;
};
const fmtQuando = t => { try { const d = t && t.toDate ? t.toDate() : null; return d ? d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"; } catch (e) { return "—"; } };
const ms = t => (t && t.toMillis ? t.toMillis() : 0);
function textoEndereco(e) {
  e = e || {};
  const cep = so(e.cep);
  return [[e.rua, e.numero].filter(Boolean).join(", "), e.complemento, e.bairro, [e.cidade, e.uf].filter(Boolean).join("/"),
    cep ? "CEP " + cep.slice(0, 5) + "-" + cep.slice(5) : ""].filter(Boolean).join(" · ");
}
// Texto estável para comparar (o Firestore devolve os campos em outra ordem)
const estavel = v => Array.isArray(v) ? "[" + v.map(estavel).join(",") + "]"
  : (v && typeof v === "object") ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + estavel(v[k])).join(",") + "}"
  : JSON.stringify(v === undefined ? null : v);
const podeMexer = () => !!(PERM.incluir || PERM.editar);

let PEDIDOS = [], CLIENTES_APP = [], carregouApp = false, ativo = false, subs = [], filtro = "abertos";
let processosProntos = false, timer = null, sincronizando = false, deNovo = false;

/* ---------------- Liga / desliga junto com o login ---------------- */
function iniciar() {
  if (ativo) return;
  ativo = true;
  const falhou = e => {
    console.warn("Aplicativo do Cliente:", e);
    $("app-aviso").innerHTML = '<div class="aviso-box">Não foi possível ler os dados do Aplicativo do Cliente. ' +
      'Confira se as <strong>regras novas do Firestore</strong> já foram publicadas (arquivo <code>automacao/firestore.rules</code>).</div>';
  };
  subs.push(onSnapshot(collection(db, "app_solicitacoes"), s => {
    PEDIDOS = s.docs.map(d => maiuscApp(Object.assign({ id: d.id }, d.data()))).sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
    $("app-aviso").innerHTML = ""; render();
  }, falhou));
  subs.push(onSnapshot(collection(db, "app_clientes"), s => {
    CLIENTES_APP = s.docs.map(d => maiuscApp(Object.assign({ uid: d.id }, d.data()))).sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
    carregouApp = true; render(); agendarSinc();
  }, falhou));
}
function parar() {
  subs.forEach(f => f()); subs = [];
  ativo = false; carregouApp = false; processosProntos = false;
  PEDIDOS = []; CLIENTES_APP = [];
}

/* ---------------- Telas ---------------- */
function render() {
  const nNovos = PEDIDOS.filter(p => p.status === "nova").length;
  const nConferir = CLIENTES_APP.filter(c => !c.verificado).length;
  const b = $("badge-app"); if (b) { const n = nNovos + nConferir; b.textContent = n; b.style.display = n ? "inline-block" : "none"; }
  renderPedidos(); renderClientes();
}

const ROTULO = { nova: "Novo", andamento: "Em atendimento", concluida: "Concluído" };
const COR = { nova: "badge-arquivado", andamento: "badge-suspenso", concluida: "badge-ativo" };

function renderPedidos() {
  const el = $("app-pedidos"); if (!el) return;
  const lista = PEDIDOS.filter(p => filtro === "todos" || p.status !== "concluida");
  if (!lista.length) { el.innerHTML = '<p class="hint" style="padding:0.5rem 0">' + (filtro === "todos" ? "Nenhum pedido recebido ainda." : "Nenhum pedido em aberto.") + "</p>"; return; }
  const dis = podeMexer() ? "" : " disabled";
  el.innerHTML = lista.map(p => {
    const st = p.status || "nova";
    const zap = p.telefone ? linkZap(p.telefone, "Olá, " + String(p.nome || "").split(" ")[0] + "! Aqui é da Bergamini Advocacia, sobre o seu pedido de atendimento pelo aplicativo (" + (p.assunto || "") + "). ") : "";
    return '<div class="app-card' + (st === "nova" ? " app-novo" : "") + '">' +
      '<div class="app-card-topo"><div><strong>' + esc(p.nome) + "</strong> · " + esc(p.assunto) +
      '<div class="app-meta">' + esc(fmtQuando(p.criadoEm)) + " · prefere: " + esc(p.contato || "—") + "</div></div>" +
      '<span class="badge-status ' + (COR[st] || "") + '">' + esc(ROTULO[st] || st) + "</span></div>" +
      '<p class="app-msg">' + esc(p.mensagem) + "</p>" +
      '<div class="app-contatos">' +
        (zap ? '<a href="' + esc(zap) + '" target="_blank" rel="noopener">WhatsApp ' + esc(fmtTel(p.telefone)) + "</a>" : "") +
        (p.telefone ? '<a href="tel:' + (ehIntl(p.telefone) ? "+" : "+55") + so(p.telefone) + '">Ligar</a>' : "") +
        (p.email ? '<a href="mailto:' + esc(p.email) + "?subject=" + encodeURIComponent("Seu pedido de atendimento - Bergamini Advocacia") + '">' + esc(p.email) + "</a>" : "") +
      "</div>" +
      '<label class="app-rot" for="resp-' + p.id + '">Resposta que o cliente vê no aplicativo</label>' +
      '<textarea class="form-control" rows="2" id="resp-' + p.id + '"' + dis + ' placeholder="Ex.: Recebemos seu pedido. Vamos ligar amanhã às 10h.">' + esc(p.resposta || "") + "</textarea>" +
      '<div class="app-acoes"><select class="form-control" id="st-' + p.id + '"' + dis + ">" +
        ["nova", "andamento", "concluida"].map(k => '<option value="' + k + '"' + (k === st ? " selected" : "") + ">" + ROTULO[k] + "</option>").join("") +
      '</select><button class="btn-gold" type="button" onclick="JPApp.salvarPedido(\'' + p.id + '\')"' + dis + ">Salvar</button></div>" +
      (p.respondidoEm ? '<div class="app-meta">Atualizado em ' + esc(fmtQuando(p.respondidoEm)) + (p.respondidoPor ? " por " + esc(p.respondidoPor) : "") + "</div>" : "") +
      "</div>";
  }).join("");
}

function clientePorCpf(cpf) {
  return CACHE.clientes.find(c => so(c.doc) === so(cpf)) || null;
}

function renderClientes() {
  const el = $("app-clientes"); if (!el) return;
  if (!CLIENTES_APP.length) { el.innerHTML = '<p class="hint" style="padding:0.5rem 0">Nenhum cliente se cadastrou no aplicativo ainda.</p>'; return; }
  const dis = podeMexer() ? "" : " disabled";
  const contaCpf = {}; CLIENTES_APP.forEach(c => { contaCpf[c.cpf] = (contaCpf[c.cpf] || 0) + 1; });
  const opcoes = sel => '<option value="">— escolha o cliente —</option>' + CACHE.clientes.slice()
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"))
    .map(c => '<option value="' + esc(c.id) + '"' + (c.id === sel ? " selected" : "") + ">" + esc(c.nome) + (c.doc ? " — " + esc(c.doc) : "") + "</option>").join("");
  el.innerHTML = CLIENTES_APP.map(c => {
    const ligado = c.clienteId ? CACHE.clientes.find(x => x.id === c.clienteId) : null;
    const sugerido = clientePorCpf(c.cpf);
    let situacao;
    if (c.verificado) {
      const n = ligado ? listaProcessos(ligado).length : 0;
      situacao = '<div class="app-ok">Liberado: ligado a <strong>' + esc(ligado ? ligado.nome : "(cliente excluído)") + "</strong> · " + n + " processo(s) aparecem no aplicativo.</div>" +
        '<div class="app-acoes"><button class="btn-secondary" type="button" onclick="JPApp.bloquear(\'' + c.uid + '\')"' + dis + ">Desfazer liberação</button></div>";
    } else {
      situacao = '<div class="app-pend">Aguardando conferência. ' +
        (sugerido ? "O CPF bate com o cliente <strong>" + esc(sugerido.nome) + "</strong>." : "Nenhum cliente da carteira tem este CPF.") + "</div>" +
        '<div class="app-acoes"><select class="form-control" id="lig-' + c.uid + '"' + dis + ">" + opcoes(sugerido ? sugerido.id : "") + "</select>" +
        '<button class="btn-gold" type="button" onclick="JPApp.liberar(\'' + c.uid + '\')"' + dis + ">Liberar processos</button></div>" +
        (sugerido ? "" : '<div class="app-acoes"><button class="btn-secondary" type="button" onclick="JPApp.cadastrarCliente(\'' + c.uid + '\')"' + (PERM.incluir ? "" : " disabled") + ">Cadastrar como novo cliente da carteira</button></div>");
    }
    return '<div class="app-card"><div class="app-card-topo"><div><strong>' + esc(c.nome) + "</strong>" +
      '<div class="app-meta">Cadastrado em ' + esc(fmtQuando(c.criadoEm)) + "</div></div>" +
      '<span class="badge-status ' + (c.verificado ? "badge-ativo" : "badge-suspenso") + '">' + (c.verificado ? "Liberado" : "Conferir") + "</span></div>" +
      '<div class="app-dados"><span>CPF: <code>' + esc(fmtCPF(c.cpf)) + "</code>" + (contaCpf[c.cpf] > 1 ? ' <strong style="color:#c81e1e">(CPF usado em mais de uma conta)</strong>' : "") + "</span>" +
      "<span>Telefone: " + esc(fmtTel(c.telefone)) + (c.telefone ? ' · <a href="' + esc(linkZap(c.telefone, "")) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") + "</span>" +
      "<span>E-mail: " + esc(c.email) + "</span><span>Endereço: " + esc(textoEndereco(c.endereco)) + "</span></div>" +
      situacao + "</div>";
  }).join("");
}

/* ---------------- Ações ---------------- */
const quem = () => (auth.currentUser && auth.currentUser.email) || "";

async function salvarPedido(id) {
  if (!podeMexer()) return;
  try {
    await updateDoc(doc(db, "app_solicitacoes", id), {
      status: $("st-" + id).value, resposta: $("resp-" + id).value.trim(),
      respondidoEm: serverTimestamp(), respondidoPor: quem()
    });
  } catch (e) { alert("Não foi possível salvar: " + (e.code || e.message)); }
}

async function liberar(uid) {
  const sel = $("lig-" + uid), clienteId = sel ? sel.value : "";
  if (!clienteId) { alert("Escolha a qual cliente da carteira este cadastro pertence."); return; }
  const c = CLIENTES_APP.find(x => x.uid === uid), cli = CACHE.clientes.find(x => x.id === clienteId);
  if (!c || !cli) return;
  if (so(cli.doc) !== so(c.cpf) && !confirm("Atenção: o CPF do cadastro no aplicativo (" + fmtCPF(c.cpf) + ") é diferente do CPF/CNPJ do cliente " + cli.nome + " (" + (cli.doc || "sem documento") + ").\n\nLiberar mesmo assim? Esta pessoa vai ver os processos de " + cli.nome + ".")) return;
  try {
    await updateDoc(doc(db, "app_clientes", uid), { verificado: true, clienteId, liberadoEm: serverTimestamp(), liberadoPor: quem() });
  } catch (e) { alert("Não foi possível liberar: " + (e.code || e.message)); }
}

async function bloquear(uid) {
  if (!confirm("Desfazer a liberação? O cliente deixa de ver os processos no aplicativo (continua podendo pedir atendimento).")) return;
  try { await updateDoc(doc(db, "app_clientes", uid), { verificado: false, clienteId: "", liberadoEm: null, liberadoPor: quem() }); }
  catch (e) { alert("Não foi possível alterar: " + (e.code || e.message)); }
}

// Nome e endereço sempre em MAIÚSCULA (mesmo que o cliente tenha digitado em minúscula)
function maiuscApp(x) {
  const M = s => typeof s === "string" ? s.toLocaleUpperCase("pt-BR") : s;
  if (x.nome) x.nome = M(x.nome);
  if (x.endereco && typeof x.endereco === "object") {
    const e = Object.assign({}, x.endereco);
    ["rua", "complemento", "bairro", "cidade", "uf"].forEach(k => { if (e[k]) e[k] = M(e[k]); });
    x.endereco = e;
  } else if (typeof x.endereco === "string") x.endereco = M(x.endereco);
  return x;
}

async function cadastrarCliente(uid) {
  const c = CLIENTES_APP.find(x => x.uid === uid); if (!c || !PERM.incluir) return;
  if (!confirm("Cadastrar " + c.nome + " na Carteira de Clientes com os dados do aplicativo e liberar os processos?")) return;
  const novo = {
    id: "cli-" + Date.now(), nome: c.nome, doc: fmtCPF(c.cpf), telefone: fmtTel(c.telefone),
    email: c.email || "", semEmail: false, nascimento: "", endereco: textoEndereco(c.endereco)
  };
  saveStoredClientes([novo].concat(getStoredClientes()));
  try { await updateDoc(doc(db, "app_clientes", uid), { verificado: true, clienteId: novo.id, liberadoEm: serverTimestamp(), liberadoPor: quem() }); }
  catch (e) { alert("Cliente cadastrado, mas não foi possível liberar: " + (e.code || e.message)); }
}

function copiarLink() {
  const url = "https://bergaminiadvocacia.com.br/app/";
  const ok = () => alert("Link copiado: " + url + "\n\nEnvie ao cliente pelo WhatsApp. Ao abrir no celular, ele pode instalar o aplicativo.");
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, () => prompt("Copie o link:", url));
  else prompt("Copie o link:", url);
}

/* ---------------- Processos de cada cliente liberado ---------------- */
function listaProcessos(cli) {
  return CACHE.processos
    .filter(p => p.cliente === cli.nome && p.consultaPublica !== false && so(p.cnj).length >= 7)
    .map(p => {
      const comPrazo = (p.temPrazo !== undefined ? !!p.temPrazo && !!p.prazo : !!p.prazo) && !p.prazoCumprido;
      const a = p.audiencia || {};
      const comAud = !!p.temAudiencia && !!a.data && !a.cumprido;
      return {
        numero: so(p.cnj), area: p.area || "", status: p.status || "",
        assunto: p.assunto || "", reu: p.reu || "",
        resultado: p.resultado || "", andamento: p.resultado ? (p.obs || "") : "",
        prazo: comPrazo ? { data: p.prazo, descricao: p.prazoDesc || "" } : null,
        audiencia: comAud ? { data: a.data, hora: a.hora || "", tipo: a.tipo || "", modo: a.modo || "",
          comarca: a.comarca || "", vara: a.vara || "", local: a.local || "" } : null
      };
    })
    .sort((x, y) => x.numero.localeCompare(y.numero));
}

function agendarSinc(prontos) {
  if (prontos !== undefined) processosProntos = !!prontos;
  if (ativo) render();
  clearTimeout(timer);
  timer = setTimeout(sincronizar, 1500);
}

async function sincronizar() {
  if (!ativo || !carregouApp || !processosProntos || !podeMexer()) return;
  if (sincronizando) { deNovo = true; return; }
  sincronizando = true;
  try {
    const atual = new Map();
    (await getDocs(collection(db, "app_processos"))).forEach(d => atual.set(d.id, d.data()));
    const uids = new Set();
    for (const c of CLIENTES_APP) {
      uids.add(c.uid);
      const cli = c.verificado && c.clienteId ? CACHE.clientes.find(x => x.id === c.clienteId) : null;
      const ja = atual.get(c.uid);
      if (!cli) { if (ja) await deleteDoc(doc(db, "app_processos", c.uid)); continue; }
      const lista = listaProcessos(cli);
      if (!ja || estavel(ja.processos || []) !== estavel(lista)) {
        await setDoc(doc(db, "app_processos", c.uid), { processos: lista, atualizadoEm: hojeStr() });
      }
    }
    for (const uid of atual.keys()) if (!uids.has(uid)) await deleteDoc(doc(db, "app_processos", uid));
  } catch (e) { console.warn("Sincronização do Aplicativo do Cliente:", e); }
  sincronizando = false;
  if (deNovo) { deNovo = false; agendarSinc(); }
}

function filtrar(v) { filtro = v; renderPedidos(); }

window.JPApp = { iniciar, parar, agendarSinc, salvarPedido, liberar, bloquear, cadastrarCliente, copiarLink, filtrar };
if (window.JP_ENTROU) { iniciar(); agendarSinc(window.JP_PRONTO); }
