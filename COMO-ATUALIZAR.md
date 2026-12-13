# Como aplicar esta atualização — Aplicativo do Cliente (12/12/2026)

O aplicativo fica em **https://bergaminiadvocacia.com.br/app/** (grátis, sem loja de aplicativos).
O cliente abre o link no celular e toca em "Instalar" (Android) ou em
Compartilhar > "Adicionar à Tela de Início" (iPhone).

## 1. Regras do banco (Firebase) — OBRIGATÓRIO
Sem este passo o aplicativo não consegue salvar cadastros nem pedidos.
1. Abra https://console.firebase.google.com > projeto **bergamini-advogado**.
2. Menu **Firestore Database** > aba **Regras**.
3. Apague tudo e cole o conteúdo do arquivo `automacao/firestore.rules` deste repositório.
4. Clique em **Publicar**.

## 2. Aviso por e-mail de novos pedidos (opcional, recomendado)
1. Abra https://script.google.com > projeto JurisPro > arquivo `Codigo.gs`.
2. Apague tudo e cole o novo `automacao/Codigo.gs`. Salve (Ctrl+S).
3. Escolha a função `ativarAvisoCadastro` > Executar.
A cada 5 minutos chega um e-mail para cada novo pedido de atendimento e cada novo cadastro no aplicativo.

## Como usar no dia a dia
- Área Interna > aba **Aplicativo do Cliente**: lá aparecem os pedidos de atendimento
  (responda e mude a situação; o cliente vê a resposta no aplicativo) e os clientes cadastrados.
- Para o cliente ver os processos: confira o CPF e clique em **Liberar processos**.
  Aparecem só os processos marcados "Mostrar na Consulta Processual do site", com as mesmas
  informações da consulta (situação, prazo em aberto e audiência).
