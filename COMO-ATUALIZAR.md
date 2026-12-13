# Como aplicar esta atualização (13/12/2026)

O site, a Área Interna e o aplicativo (https://bergaminiadvocacia.com.br/app/) já estão no ar.
Faltam 2 passos manuais, feitos uma vez só.

## 1. Regras do banco (Firebase) — OBRIGATÓRIO para o aplicativo funcionar
1. Abra https://console.firebase.google.com e entre com a conta dona do projeto **bergamini-advogado**.
2. Menu **Firestore Database** > aba **Regras**.
3. Apague tudo e cole o conteúdo do arquivo `automacao/firestore.rules` deste repositório.
4. Clique em **Publicar**.

## 2. Automação de e-mails (Google Apps Script)
Faça na conta **contato.bergaminiadvocacia@gmail.com** (é por ela que os e-mails saem).
1. Abra https://script.google.com > projeto JurisPro > arquivo `Codigo.gs`.
2. Apague tudo e cole o novo `automacao/Codigo.gs`. Salve (Ctrl+S).
3. Em **Configurações do projeto** (engrenagem), marque "Mostrar arquivo de manifesto appsscript.json";
   abra `appsscript.json`, apague tudo e cole o novo `automacao/appsscript.json`. Salve.
4. Escolha a função `instalar` > Executar > autorize.
5. Escolha `testarAniversario` > Executar: chega no e-mail do escritório um exemplo da mensagem de aniversário.
6. Escolha `diagnostico` > Executar: o e-mail mostra por qual conta os e-mails saem.

O que passa a acontecer todo dia ~7h: agenda do dia, lembretes de audiência, busca no DJEN
(OAB/RJ 182.124, nome dos clientes com CPF cadastrado e o seu nome) e feliz aniversário
para os clientes com e-mail e data de nascimento cadastrados.
