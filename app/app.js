/* ============================================================
   Bergamini Advocacia — Aplicativo do Cliente (PWA)
   Usa o mesmo Firebase do site (firebase-config.js).
   Coleções usadas (regras em automacao/firestore.rules):
     app_clientes/{uid}     cadastro do cliente (só ele e o escritório leem)
     app_solicitacoes/{id}  pedidos de atendimento (cliente cria e lê os seus)
     app_processos/{uid}    processos do cliente, publicados pela Área Interna
                            depois que o escritório libera o cadastro
     consulta/{chave}       a mesma Consulta Processual do site
   ============================================================ */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, sendPasswordResetEmail, sendEmailVerification, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection,
  query, where, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ZAP = "5521999226406";
const $ = id => document.getElementById(id);
const so = t => String(t || "").replace(/\D/g, "");
const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dataBR = iso => { const p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : (iso || ""); };
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const dia = iso => iso ? DIAS[new Date(iso + "T12:00:00").getDay()] : "";
const fmtCNJ = n => { n = so(n); return n.length === 20 ? n.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, "$1-$2.$3.$4.$5.$6") : n; };
const cpfOculto = c => { c = so(c); return c.length === 11 ? "***." + c.slice(3, 6) + "." + c.slice(6, 9) + "-**" : "—"; };
// Telefone: brasileiro (DDD + número) ou de outro país, começando com + e o código do país
const ehIntl = t => /^\s*(\+|00)/.test(String(t || ""));
const fmtTel = t => {
  if (ehIntl(t)) return "+" + so(String(t).replace(/^\s*00/, ""));
  t = so(t); if (t.length === 11) return "(" + t.slice(0, 2) + ") " + t.slice(2, 7) + "-" + t.slice(7); if (t.length === 10) return "(" + t.slice(0, 2) + ") " + t.slice(2, 6) + "-" + t.slice(6); return t;
};
// Valor guardado: "+351912345678" (exterior) ou "21999998888" (Brasil)
const telGuardar = t => ehIntl(t) ? "+" + so(String(t).replace(/^\s*00/, "")).slice(0, 14) : so(t);
const telValido = t => { const d = so(String(t).replace(/^\s*00/, "")); return ehIntl(t) ? d.length >= 8 && d.length <= 14 : d.length === 10 || d.length === 11; };
const TEL_ERRO = "Informe o telefone com DDD. Se for de outro país, comece com + e o código do país (ex.: +351 912 345 678).";
const fmtCEP = c => { c = so(c).slice(0, 8); return c.length > 5 ? c.slice(0, 5) + "-" + c.slice(5) : c; };
const fmtQuando = t => { try { const d = t && t.toDate ? t.toDate() : null; return d ? d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "agora"; } catch (e) { return ""; } };

function cpfValido(c) {
  c = so(c);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}

function msg(id, texto, tipo) {
  const el = $(id); if (!el) return;
  el.textContent = texto || "";
  el.className = "msg" + (texto ? " " + (tipo || "info") : "");
}

function traduz(e) {
  const c = (e && e.code) || "";
  const m = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/wrong-password": "E-mail ou senha incorretos.",
    "auth/user-not-found": "E-mail ou senha incorretos.",
    "auth/invalid-login-credentials": "E-mail ou senha incorretos.",
    "auth/email-already-in-use": "Já existe cadastro com este e-mail. Toque em \"Entrar\" ou em \"Esqueci minha senha\".",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/invalid-email": "E-mail inválido.",
    "auth/missing-password": "Digite a senha.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
    "auth/network-request-failed": "Sem internet. Confira a conexão e tente de novo.",
    "auth/requires-recent-login": "Por segurança, saia, entre de novo e repita a operação.",
    "permission-denied": "O servidor recusou a operação. Tente de novo mais tarde ou fale com o escritório pelo WhatsApp.",
    "unavailable": "Sem internet. Confira a conexão e tente de novo."
  };
  return m[c] || "Não foi possível concluir agora. Tente de novo em instantes.";
}

/* ---------------- Firebase ---------------- */
const cfg = window.FIREBASE_CONFIG || {};
const app = initializeApp(cfg);
const auth = getAuth(app);
const db = getFirestore(app);

let USER = null, PERFIL = null, desligar = [];

/* ---------------- Navegação ---------------- */
const TELAS_APP = ["inicio", "atendimento", "processos", "perfil"];
function tela(id) {
  document.querySelectorAll(".tela").forEach(t => t.classList.toggle("ativa", t.id === id));
  const noApp = TELAS_APP.includes(id.replace("t-", ""));
  $("abas").classList.toggle("mostrar", noApp);
  document.querySelectorAll(".aba").forEach(b => b.classList.toggle("ativa", "t-" + b.dataset.aba === id));
  window.scrollTo(0, 0);
}
document.addEventListener("click", ev => {
  const a = ev.target.closest("[data-aba]"); if (a) { tela("t-" + a.dataset.aba); return; }
  const ir = ev.target.closest("[data-ir]"); if (ir) { tela(ir.dataset.ir); return; }
  const ab = ev.target.closest("[data-abrir]"); if (ab) { ev.preventDefault(); $("mod-" + ab.dataset.abrir).classList.add("aberto"); return; }
  const f = ev.target.closest("[data-fechar]"); if (f) { f.closest(".modal").classList.remove("aberto"); return; }
  if (ev.target.classList.contains("modal")) ev.target.classList.remove("aberto");
});

/* ---------------- Máscaras e CEP ---------------- */
function mascaras(pref) {
  const cpf = $(pref + "-cpf");
  if (cpf) cpf.addEventListener("input", () => {
    cpf.value = so(cpf.value).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  });
  const tel = $(pref + "-tel");
  tel.addEventListener("input", () => {
    if (ehIntl(tel.value)) { tel.value = "+" + tel.value.replace(/^\s*(\+|00)/, "").replace(/[^\d\s()-]/g, "").slice(0, 20); return; }
    const d = so(tel.value).slice(0, 11); tel.value = d.length >= 10 ? fmtTel(d) : d;
  });
  const cep = $(pref + "-cep");
  cep.addEventListener("input", async () => {
    cep.value = fmtCEP(cep.value);
    const d = so(cep.value); if (d.length !== 8) return;
    try {
      const r = await fetch("https://viacep.com.br/ws/" + d + "/json/");
      const j = await r.json(); if (j.erro) return;
      const p = (k, v) => { const el = $(pref + "-" + k); if (el && v && !el.value) el.value = v; };
      p("rua", j.logradouro); p("bairro", j.bairro); p("cidade", j.localidade); p("uf", j.uf);
      $(pref + "-num").focus();
    } catch (e) { /* sem CEP automático: a pessoa digita */ }
  });
  $(pref + "-uf").addEventListener("input", ev => { ev.target.value = ev.target.value.replace(/[^a-z]/gi, "").toUpperCase(); });
}
mascaras("c"); mascaras("x");

function maiuscPerfil(p) {
  const M = v => typeof v === "string" ? v.toLocaleUpperCase("pt-BR") : v;
  if (!p) return p;
  if (p.nome) p.nome = M(p.nome);
  if (p.endereco) { const e = Object.assign({}, p.endereco); ["rua", "numero", "complemento", "bairro", "cidade"].forEach(k => { e[k] = M(e[k]); }); p.endereco = e; }
  return p;
}
function lerEndereco(pref) {
  const g = k => $(pref + "-" + k).value.trim();
  const M = k => g(k).toLocaleUpperCase("pt-BR");
  return { cep: so(g("cep")), rua: M("rua"), numero: M("num"), complemento: M("compl"), bairro: M("bairro"), cidade: M("cidade"), uf: g("uf").toUpperCase() };
}
function textoEndereco(e) {
  e = e || {};
  return [[e.rua, e.numero].filter(Boolean).join(", "), e.complemento, e.bairro, [e.cidade, e.uf].filter(Boolean).join("/"), e.cep ? "CEP " + fmtCEP(e.cep) : ""].filter(Boolean).join(" · ");
}

/* ---------------- Entrar / cadastro ---------------- */
let completando = false, criando = false;

$("b-ir-cadastro").addEventListener("click", () => { modoCadastro(false); tela("t-cadastro"); });

$("f-entrar").addEventListener("submit", async ev => {
  ev.preventDefault();
  const email = $("e-email").value.trim().toLowerCase(), senha = $("e-senha").value;
  if (!email || !senha) { msg("m-entrar", "Preencha e-mail e senha.", "erro"); return; }
  const b = $("b-entrar"); b.disabled = true; msg("m-entrar", "Entrando...", "info");
  try { await signInWithEmailAndPassword(auth, email, senha); $("e-senha").value = ""; msg("m-entrar", ""); }
  catch (e) { msg("m-entrar", traduz(e), "erro"); }
  finally { b.disabled = false; }
});

$("b-esqueci").addEventListener("click", async () => {
  const email = $("e-email").value.trim().toLowerCase();
  if (!email) { msg("m-entrar", "Digite o seu e-mail no campo acima e toque de novo em \"Esqueci minha senha\".", "info"); $("e-email").focus(); return; }
  try { await sendPasswordResetEmail(auth, email); } catch (e) { if (e.code === "auth/invalid-email") { msg("m-entrar", traduz(e), "erro"); return; } }
  msg("m-entrar", "Se houver cadastro com este e-mail, enviamos um link para criar uma nova senha. Confira também a caixa de spam.", "ok");
});

function modoCadastro(completar) {
  completando = completar;
  $("cad-titulo").textContent = completar ? "Complete o seu cadastro" : "Criar cadastro";
  $("cad-email-bloco").style.display = completar ? "none" : "";
  $("cad-senha-bloco").style.display = completar ? "none" : "";
  $("cad-voltar").style.display = completar ? "none" : "";
  $("b-cadastrar").textContent = completar ? "Salvar cadastro" : "Criar cadastro";
  msg("m-cadastro", "");
}

$("f-cadastro").addEventListener("submit", async ev => {
  ev.preventDefault();
  const nome = $("c-nome").value.trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
  const cpf = so($("c-cpf").value), tel = telGuardar($("c-tel").value);
  const email = completando ? String((USER && USER.email) || "").toLowerCase() : $("c-email").value.trim().toLowerCase();
  const end = lerEndereco("c");
  const senha = $("c-senha").value, senha2 = $("c-senha2").value;
  const erro = t => { msg("m-cadastro", t, "erro"); };
  if (nome.split(" ").length < 2) return erro("Digite o nome completo.");
  if (!cpfValido(cpf)) return erro("CPF inválido. Confira os números.");
  if (!telValido($("c-tel").value)) return erro(TEL_ERRO);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro("Informe um e-mail válido.");
  if (!end.rua || !end.cidade) return erro("Informe o endereço e a cidade.");
  if (!completando) {
    if (senha.length < 6) return erro("A senha precisa ter pelo menos 6 caracteres.");
    if (senha !== senha2) return erro("As senhas não conferem.");
  }
  if (!$("c-aceite").checked) return erro("Para continuar, marque que concorda com o Aviso de Privacidade.");

  const b = $("b-cadastrar"); b.disabled = true; msg("m-cadastro", "Salvando...", "info");
  try {
    let user = USER;
    if (!completando) {
      criando = true;
      user = (await createUserWithEmailAndPassword(auth, email, senha)).user;
    }
    const perfil = {
      nome, cpf, telefone: tel, email, endereco: end,
      verificado: false, aceitePrivacidade: true,
      aceiteEm: serverTimestamp(), criadoEm: serverTimestamp()
    };
    await setDoc(doc(db, "app_clientes", user.uid), perfil);
    if (!completando) sendEmailVerification(user).catch(() => {});
    $("f-cadastro").reset();
    criando = false;
    await entrar(user);
  } catch (e) {
    criando = false;
    console.error(e);
    erro(traduz(e));
    // Conta criada mas o cadastro não gravou: na próxima entrada ele completa
    if (!completando && auth.currentUser) { USER = auth.currentUser; modoCadastro(true); }
  } finally { b.disabled = false; }
});

/* ---------------- Sessão ---------------- */
onAuthStateChanged(auth, async user => {
  if (criando) return;
  desligar.forEach(f => f()); desligar = [];
  USER = user; PERFIL = null;
  if (!user) { tela("t-entrar"); return; }
  await entrar(user);
});

async function entrar(user) {
  USER = user;
  try {
    const s = await getDoc(doc(db, "app_clientes", user.uid));
    if (!s.exists()) {
      modoCadastro(true); tela("t-cadastro");
      msg("m-cadastro", "Falta pouco: complete o seu cadastro para usar o aplicativo.", "info");
      return;
    }
    PERFIL = maiuscPerfil(s.data());
  } catch (e) {
    console.error(e);
    tela("t-entrar"); msg("m-entrar", traduz(e), "erro");
    return;
  }
  desligar.forEach(f => f()); desligar = [];
  desligar.push(onSnapshot(doc(db, "app_clientes", user.uid), s => { if (s.exists()) { PERFIL = maiuscPerfil(s.data()); mostrarPerfil(); mostrarResumo(); } }, () => {}));
  desligar.push(onSnapshot(query(collection(db, "app_solicitacoes"), where("uid", "==", user.uid)), s => {
    PEDIDOS = s.docs.map(d => Object.assign({ id: d.id }, d.data()))
      .sort((a, b) => ((b.criadoEm && b.criadoEm.toMillis ? b.criadoEm.toMillis() : Date.now()) - (a.criadoEm && a.criadoEm.toMillis ? a.criadoEm.toMillis() : Date.now())));
    mostrarPedidos(); mostrarResumo();
  }, e => console.warn("pedidos", e)));
  desligar.push(onSnapshot(doc(db, "app_processos", user.uid), s => {
    PROCESSOS = s.exists() ? (s.data().processos || []) : null;
    PROC_ATUALIZADO = s.exists() ? s.data().atualizadoEm : "";
    mostrarProcessos(); mostrarResumo();
  }, () => { PROCESSOS = null; mostrarProcessos(); }));
  mostrarPerfil(); mostrarProcessos(); mostrarResumo();
  const atual = document.querySelector(".tela.ativa");
  if (!atual || !TELAS_APP.includes(atual.id.replace("t-", ""))) tela("t-inicio");
}

/* ---------------- Início ---------------- */
let PEDIDOS = [], PROCESSOS = null, PROC_ATUALIZADO = "";
function mostrarResumo() {
  if (!PERFIL) return;
  $("ola").textContent = "Olá, " + String(PERFIL.nome || "").split(" ")[0] + "!";
  const abertos = PEDIDOS.filter(p => p.status !== "concluida").length;
  const respondidos = PEDIDOS.filter(p => p.resposta).length;
  const nProc = PROCESSOS ? PROCESSOS.length : 0;
  const proxima = (PROCESSOS || []).map(p => p.audiencia).filter(a => a && a.data >= hoje()).sort((a, b) => a.data.localeCompare(b.data))[0];
  let h = "<h3>Resumo</h3>";
  h += '<div class="dado"><span>Pedidos de atendimento em aberto</span><span><strong>' + abertos + "</strong></span></div>";
  if (respondidos) h += '<div class="dado"><span>Pedidos com resposta do escritório</span><span><strong>' + respondidos + "</strong></span></div>";
  h += '<div class="dado"><span>Processos acompanhados</span><span><strong>' + (PERFIL.verificado ? nProc : "—") + "</strong></span></div>";
  if (proxima) h += '<div class="dado"><span>Próxima audiência</span><span><strong>' + esc(dataBR(proxima.data)) + (proxima.hora ? " às " + esc(proxima.hora) : "") + "</strong></span></div>";
  if (!PERFIL.verificado) h += '<p class="aviso" style="margin:12px 0 0">Seu cadastro está sendo conferido pelo escritório. Assim que for liberado, seus processos aparecem aqui sozinhos.</p>';
  $("c-resumo").innerHTML = h;
}

/* ---------------- Atendimento ---------------- */
const ROT_STATUS = { nova: ["Recebido", "nova"], andamento: ["Em atendimento", "andamento"], concluida: ["Concluído", "concluida"] };
function mostrarPedidos() {
  const el = $("l-pedidos");
  if (!PEDIDOS.length) { el.innerHTML = '<p class="vazio">Nenhum pedido ainda.</p>'; return; }
  el.innerHTML = PEDIDOS.map(p => {
    const st = ROT_STATUS[p.status] || ROT_STATUS.nova;
    return '<div class="card pedido"><div class="topo-ped"><div><strong>' + esc(p.assunto) + '</strong><div class="dica">' + esc(fmtQuando(p.criadoEm)) + "</div></div>" +
      '<span class="selo ' + st[1] + '">' + st[0] + "</span></div>" +
      '<p style="white-space:pre-wrap;margin:10px 0 0;font-size:.95rem">' + esc(p.mensagem) + "</p>" +
      (p.resposta ? '<div class="resposta"><strong>Resposta do escritório:</strong>\n' + esc(p.resposta) + "</div>" : "") + "</div>";
  }).join("");
}

$("f-pedido").addEventListener("submit", async ev => {
  ev.preventDefault();
  if (!USER || !PERFIL) return;
  const texto = $("p-msg").value.trim();
  if (texto.length < 10) { msg("m-pedido", "Escreva um pouco mais sobre o que você precisa.", "erro"); $("p-msg").focus(); return; }
  const assunto = $("p-assunto").value, contato = $("p-contato").value;
  const b = $("b-pedido"); b.disabled = true; msg("m-pedido", "Enviando...", "info");
  try {
    await addDoc(collection(db, "app_solicitacoes"), {
      uid: USER.uid, nome: PERFIL.nome || "", telefone: PERFIL.telefone || "", email: PERFIL.email || "",
      assunto, mensagem: texto, contato, status: "nova", criadoEm: serverTimestamp()
    });
    $("p-msg").value = "";
    const zap = "https://wa.me/" + ZAP + "?text=" + encodeURIComponent(
      "Olá, sou " + PERFIL.nome + ". Acabei de enviar um pedido de atendimento pelo aplicativo (" + assunto + ").");
    $("m-pedido").className = "msg ok";
    $("m-pedido").innerHTML = "Pedido enviado! O escritório já recebeu e vai responder em breve." +
      '<a class="btn verde" style="margin-top:10px" target="_blank" rel="noopener" href="' + esc(zap) + '">Avisar também pelo WhatsApp (opcional)</a>';
  } catch (e) { console.error(e); msg("m-pedido", traduz(e), "erro"); }
  finally { b.disabled = false; }
});

/* ---------------- Processos ---------------- */
function linha(t, v) { return v ? "<dt>" + esc(t) + "</dt><dd>" + v + "</dd>" : ""; }
const ehLink = t => /^https?:\/\//i.test(String(t || "").trim());
function blocosProcesso(r) {
  const pr = r.prazo, au = r.audiencia && r.audiencia.data && r.audiencia.data >= hoje() ? r.audiencia : null;
  const local = au && au.local ? (ehLink(au.local) ? '<a href="' + esc(au.local.trim()) + '" target="_blank" rel="noopener noreferrer">Abrir link da sala virtual</a>' : esc(au.local)) : "";
  return (pr
    ? '<div class="bloco sim"><strong>Prazo em aberto</strong><dl>' + linha("Data", esc(dataBR(pr.data)) + " (" + esc(dia(pr.data)) + ")") + linha("Providência", esc(pr.descricao)) + "</dl></div>"
    : '<div class="bloco"><strong>Prazo:</strong> nenhum prazo em aberto.</div>') +
    (au
      ? '<div class="bloco sim"><strong>Audiência agendada</strong><dl>' +
        linha("Data", esc(dataBR(au.data)) + " (" + esc(dia(au.data)) + ")") + linha("Horário", esc(au.hora)) + linha("Tipo", esc(au.tipo)) +
        linha("Modalidade", esc(au.modo)) + linha("Comarca", esc(au.comarca)) + linha("Vara / Juízo", esc(au.vara)) + linha("Local", local) + "</dl></div>"
      : '<div class="bloco"><strong>Audiência:</strong> nenhuma audiência agendada.</div>');
}
function cartaoProcesso(numero, r) {
  return '<div class="card proc"><span class="dica">Processo</span><h3>' + esc(fmtCNJ(numero)) + "</h3>" +
    (r.area ? '<p class="area">' + esc(r.area) + "</p>" : "") +
    (r.assunto ? '<p class="area"><strong>Assunto:</strong> ' + esc(r.assunto) + "</p>" : "") +
    (r.reu ? '<p class="area"><strong>Contra:</strong> ' + esc(r.reu) + "</p>" : "") +
    (r.status ? '<span class="selo andamento">' + esc(r.status) + "</span>" : "") +
    (r.resultado ? '<div class="resultado' + (r.resultado === "Improcedente" ? " neg" : "") + '"><strong>Processo ' + esc(r.resultado) + "</strong>" +
      (r.andamento ? " – " + esc(r.andamento) : "") + "</div>" : "") +
    blocosProcesso(r) + "</div>";
}
function mostrarProcessos() {
  const el = $("l-processos");
  if (!PERFIL) { el.innerHTML = ""; return; }
  if (!PERFIL.verificado) {
    el.innerHTML = '<div class="card"><p class="aviso" style="margin:0">Seu cadastro está sendo conferido pelo escritório (é para garantir que só você veja os seus processos). Assim que for liberado, eles aparecem aqui automaticamente. Enquanto isso, você pode consultar pelo número do processo logo abaixo.</p></div>';
    return;
  }
  if (!PROCESSOS || !PROCESSOS.length) {
    el.innerHTML = '<div class="card"><p class="vazio" style="margin:0">Nenhum processo seu está disponível para consulta no momento. Se você tem um processo com o escritório, peça informações em "Atendimento".</p></div>';
    return;
  }
  el.innerHTML = PROCESSOS.map(p => cartaoProcesso(p.numero, p)).join("") +
    (PROC_ATUALIZADO ? '<p class="rodape" style="margin-top:0">Atualizado em ' + esc(dataBR(PROC_ATUALIZADO)) + "</p>" : "");
}

// Consulta pelo número: a mesma da página do site (número + 4 primeiros dígitos do CPF do cadastro)
async function chaveConsulta(numero, cpf4) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("jurispro-consulta|" + numero + "|" + cpf4));
  return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("");
}
const LS = "jp_app_consulta_tentativas";
const tentativas = () => { try { return JSON.parse(localStorage.getItem(LS)) || { n: 0, ate: 0 }; } catch (e) { return { n: 0, ate: 0 }; } };
const guardar = t => { try { localStorage.setItem(LS, JSON.stringify(t)); } catch (e) {} };

$("f-consulta").addEventListener("submit", async ev => {
  ev.preventDefault();
  $("r-consulta").innerHTML = "";
  const numero = so($("q-num").value);
  if (numero.length < 7) { msg("m-consulta", "Digite o número completo do processo.", "erro"); return; }
  if (!PERFIL || so(PERFIL.cpf).length < 4) { msg("m-consulta", "Seu cadastro está sem CPF.", "erro"); return; }
  const t = tentativas();
  if (t.ate > Date.now()) { msg("m-consulta", "Muitas tentativas. Tente de novo em " + Math.max(1, Math.ceil((t.ate - Date.now()) / 60000)) + " minuto(s).", "erro"); return; }
  $("q-num").value = fmtCNJ(numero);
  const b = $("b-consulta"); b.disabled = true; msg("m-consulta", "Consultando...", "info");
  try {
    const s = await getDoc(doc(db, "consulta", await chaveConsulta(numero, so(PERFIL.cpf).slice(0, 4))));
    if (!s.exists()) {
      t.n = (t.n || 0) + 1; if (t.n >= 5) { t.n = 0; t.ate = Date.now() + 15 * 60000; } guardar(t);
      msg("m-consulta", "Não encontramos este processo ligado ao seu CPF. Confira o número ou peça ajuda em \"Atendimento\".", "erro");
      return;
    }
    guardar({ n: 0, ate: 0 });
    msg("m-consulta", "");
    $("r-consulta").innerHTML = cartaoProcesso(numero, s.data()).replace('class="card proc"', 'class="proc" style="margin-top:14px"');
  } catch (e) { console.error(e); msg("m-consulta", traduz(e), "erro"); }
  finally { b.disabled = false; }
});

/* ---------------- Meus dados ---------------- */
function mostrarPerfil() {
  if (!PERFIL) return;
  const d = (t, v) => '<div class="dado"><span>' + esc(t) + "</span><span>" + esc(v || "—") + "</span></div>";
  $("d-perfil").innerHTML = d("Nome", PERFIL.nome) + d("CPF", cpfOculto(PERFIL.cpf)) + d("Telefone", fmtTel(PERFIL.telefone)) +
    d("E-mail", PERFIL.email) + d("Endereço", textoEndereco(PERFIL.endereco)) +
    d("Situação", PERFIL.verificado ? "Cadastro conferido pelo escritório" : "Aguardando conferência do escritório");
}

$("b-editar").addEventListener("click", () => {
  const e = PERFIL.endereco || {};
  $("x-nome").value = PERFIL.nome || ""; $("x-tel").value = fmtTel(PERFIL.telefone);
  $("x-cep").value = fmtCEP(e.cep); $("x-rua").value = e.rua || ""; $("x-num").value = e.numero || "";
  $("x-compl").value = e.complemento || ""; $("x-bairro").value = e.bairro || ""; $("x-cidade").value = e.cidade || ""; $("x-uf").value = e.uf || "";
  msg("m-editar", ""); $("mod-editar").classList.add("aberto");
});

$("f-editar").addEventListener("submit", async ev => {
  ev.preventDefault();
  const nome = $("x-nome").value.trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR"), tel = telGuardar($("x-tel").value), end = lerEndereco("x");
  if (nome.split(" ").length < 2) { msg("m-editar", "Digite o nome completo.", "erro"); return; }
  if (!telValido($("x-tel").value)) { msg("m-editar", TEL_ERRO, "erro"); return; }
  if (!end.rua || !end.cidade) { msg("m-editar", "Informe o endereço e a cidade.", "erro"); return; }
  const b = $("b-salvar"); b.disabled = true;
  try {
    await updateDoc(doc(db, "app_clientes", USER.uid), { nome, telefone: tel, endereco: end, atualizadoEm: serverTimestamp() });
    $("mod-editar").classList.remove("aberto");
  } catch (e) { msg("m-editar", traduz(e), "erro"); }
  finally { b.disabled = false; }
});

$("b-sair").addEventListener("click", async () => { if (confirm("Deseja sair do aplicativo?")) await signOut(auth); });

$("b-excluir").addEventListener("click", async () => {
  if (!confirm("Excluir a sua conta? Seu cadastro no aplicativo será apagado e você não poderá mais entrar com este e-mail. Os pedidos já enviados ficam guardados pelo escritório como registro do atendimento.")) return;
  try {
    const uid = USER.uid;
    desligar.forEach(f => f()); desligar = [];
    await deleteDoc(doc(db, "app_processos", uid)).catch(() => {});
    await deleteDoc(doc(db, "app_clientes", uid));
    await deleteUser(USER);
    alert("Conta excluída. Obrigado por usar o aplicativo.");
  } catch (e) {
    if (e.code === "auth/requires-recent-login") {
      alert("Por segurança, saia, entre de novo e repita a exclusão.");
      await signOut(auth);
    } else alert(traduz(e));
  }
});

/* ---------------- Instalar no celular ---------------- */
const instalado = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let pedidoInstalar = null;
function mostrarInstalar(html) {
  ["c-instalar-1", "c-instalar-2"].forEach(id => { const c = $(id); c.innerHTML = html; c.classList.add("mostrar"); });
}
if (!instalado && ios) {
  mostrarInstalar('<h3>Instale no seu iPhone</h3><p class="dica" style="font-size:.9rem">No Safari, toque no botão <strong>Compartilhar</strong> (quadrado com seta para cima) e depois em <strong>"Adicionar à Tela de Início"</strong>. O ícone da Bergamini Advocacia aparece junto com os seus aplicativos.</p>');
}
window.addEventListener("beforeinstallprompt", ev => {
  ev.preventDefault(); pedidoInstalar = ev;
  mostrarInstalar('<h3>Instale o aplicativo</h3><p class="dica">Fica com ícone na tela do celular, como os outros aplicativos. É grátis.</p><button class="btn ouro" type="button" data-instalar>Instalar no celular</button>');
});
document.addEventListener("click", async ev => {
  if (!ev.target.closest("[data-instalar]") || !pedidoInstalar) return;
  pedidoInstalar.prompt();
  await pedidoInstalar.userChoice.catch(() => {});
  pedidoInstalar = null;
  ["c-instalar-1", "c-instalar-2"].forEach(id => $(id).classList.remove("mostrar"));
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
