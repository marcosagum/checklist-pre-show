# Checklist Operacional · Farmasi Arena

Checklist de pré-show: modelo fixo editável e um checklist por show, com status (feito, não feito, N/A) e observações.

- `public/pagina.html`: a página inteira (funciona aqui e também como artifact no claude.ai).
- `server.js`: servidor sem dependências (Node 20). Guarda tudo em `DADOS_DIR/checklists.json` e faz uma cópia por dia em `DADOS_DIR/copias` (últimas 30).
- `inicial.json`: dados usados só na primeira vez que o servidor sobe com o volume vazio.

## Coolify
- Build pack: Dockerfile. Porta: 3000.
- Volume persistente montado em `/app/dados` (sem ele os checklists somem a cada deploy).
- Variável `SENHA`: senha da equipe. Só marca itens (Feito, Não feito, N/A) e escreve observações.
- Variável `SENHA_ADMIN`: senha de administrador. Cria e exclui checklists, edita itens e o modelo, marca como concluído. Sem ela, a `SENHA` continua dando acesso total.

## Rodar no computador
`SENHA=equipe SENHA_ADMIN=admin node server.js` e abrir http://localhost:3000

## Modelos de montagem
Aba "Montagens": cada modelo tem nome, nível (0 a 3), fotos, lista de grades/material (tipo, ferro ou inox, com ou sem capa, quantidade) e o desenho na planta: grade (linha), baia de grade (corredor de dois toques, com largura ajustável), pranchão e recolha de alimento (adesivos), cada marcação com quantidade e observação (a soma pode ir para a quantidade do material). Os pórticos são fixos da casa: marcados uma vez por nível (config/fixos) e mostrados em todas as montagens. A planta abre em tela cheia, com zoom por botão, dois dedos ou Ctrl + rolagem. Um item do checklist pode ser ligado a um modelo (em "Editar itens" ou na aba Modelo); no show, o item mostra "Ver montagem" e o quadro "Material do show" soma tudo. A quantidade pode ser ajustada só para um show.

Cada show tem uma área própria para o **mapa das barricadas**, que muda a cada evento e não tem ligação com os modelos de montagem. É o arquivo pronto que chega da produção, em PDF (até 25 MB) ou imagem. Fica em `checklists/<id>.mapas` e o arquivo em `DADOS_DIR/mapas`. Só o administrador envia ou tira; a equipe só abre.

Fotos, plantas e mapas ficam em `DADOS_DIR/fotos`, `DADOS_DIR/plantas` e `DADOS_DIR/mapas`, no volume, e só abrem com senha. **Nunca coloque plantas, fotos ou mapas no repositório**, que é público. Só o administrador envia ou muda.

## Sem sinal

Dentro da arena o sinal cai. Por isso a página funciona assim no celular:

- **Marcar item, observação do item e observações gerais** feitas sem sinal ficam guardadas no aparelho e são enviadas sozinhas quando o sinal volta. Uma faixa no pé da tela mostra quantas estão esperando.
- **A página abre sem sinal**, com a última cópia dos dados que aquele aparelho recebeu (`public/sw.js` guarda a página; os dados ficam no `localStorage`). Plantas, fotos e mapas já abertos naquele aparelho também ficam guardados.
- **O que é do administrador** (criar, editar itens, concluir, enviar foto ou mapa) continua precisando de internet e avisa na hora.
- Se dois aparelhos marcarem o mesmo item, vale o que chegar por último ao servidor.
- "Sair" apaga do aparelho a cópia dos dados e dos arquivos.

Teste de ponta a ponta (Edge sem janela, derruba o servidor para imitar a falta de sinal): `node testes/sinal-fraco.mjs`.

## Quem marcou e a que horas

Na primeira entrada o aparelho pergunta o nome da pessoa e guarda (`localStorage`, chave `ck-nome`). Cada marcação grava `por` (nome) e `em` (hora) em `estado.<item>`, e o item mostra "Feito · João · 16h42". O nome é declarado pela própria pessoa, não é uma senha. Se uma marcação feita sem sinal chegar depois de outra mais nova no mesmo item, o servidor mantém a mais nova.
