# DevForge

App de desktop para desenvolvedores: projetos, bancos, Docker, arquitetura e ambientes num lugar só.

## Área de trabalho

![Área de trabalho com dados de demonstração](docs/inicio.png)

Use **Ctrl+K** (⌘K no macOS) para buscar ferramentas, pastas e conexões. Use as setas e Enter para abrir um resultado. Com **Nova conexão**, escolha [o tipo de serviço](docs/conexoes.png). A coluna **Vínculo** identifica o projeto de cada banco ou mostra **Avulsa**. Use a estrela para fixar projetos e bancos, e **Testar** para verificar a conexão sem abrir o editor. O último projeto tem atalhos para o terminal e o Docker.

- **[Bancos de dados](docs/sql.png)** — escolha a conexão antes de carregar o esquema. Busque por tabela, coleção ou coluna. Ctrl+Enter executa a seleção ou a consulta. Use **＋** para abrir outra consulta. Ordene pelo cabeçalho e filtre os resultados antes de exportar em CSV. A exportação inclui somente as linhas carregadas e visíveis, com limite de 500 por consulta. As abas duram enquanto a conexão permanece aberta. Abra um projeto para usar o assistente de SQL.
- **[Redis](docs/redis.png)** — use uma instância standalone. Configure servidor, porta, banco e TLS. Use `*` ou um padrão como `sessao:*`. A varredura SCAN pode retornar páginas vazias antes de terminar. Consulte tipo, TTL e os primeiros 4 KiB de strings. Também há prévias de listas, hashes, conjuntos e conjuntos ordenados. Salve perfis por projeto ou na área avulsa. Chaves binárias não são suportadas. Não há comandos de escrita nem persistência da senha.
- **Docker** — filtre os containers locais por nome, imagem, porta ou estado. Busque nas redes, imagens, volumes e logs. Dentro de um projeto o filtro inicial é o Compose da pasta.
- **[Kafka](docs/kafka.png) e [AWS](docs/aws.png)** — configurações independentes por projeto e na área avulsa. Filtre tópicos e mensagens ou encontre recursos da AWS por ID, serviço, nome e estado. O guia explica EC2, RDS, Lambda e S3 sem acessar a conta. Para consultar recursos selecione perfil e região. A consulta de custos é opcional.
- **Arquiteturas** — rascunho avulso com busca de modelos, cópia e download Mermaid (.mmd). Para detectar a estrutura do código, abra um projeto.

As capturas usam dados fictícios. Cada instalação mantém as conexões avulsas em um registro reservado no SQLite, sem acesso a pasta ou terminal.

## Rodar

Precisa do Node.js 22 ou mais novo. No Linux, também de `python3`, `make` e `g++`, para compilar o terminal.

```bash
npm install
npm run dev
```

O Docker é opcional: sem ele, o app abre e avisa que não conseguiu ler os containers. Para construir projetos com um agente, instale o Claude Code (`claude`) ou o Codex (`codex`).

## Comandos

| Comando               | O que faz                             |
| --------------------- | ------------------------------------- |
| `npm run dev`         | Abre o app em modo de desenvolvimento |
| `npm test`            | Testa SQLite, projetos, busca e Redis sem serviços externos |
| `npm run typecheck`   | Confere os tipos                      |
| `npm run lint`        | Roda o linter                         |
| `npm run build:win`   | Gera o instalador do Windows          |
| `npm run build:linux` | Gera o AppImage e o .deb              |

## O que tem em cada projeto

| Módulo      | O que faz                                                                             |
| ----------- | ------------------------------------------------------------------------------------- |
| Visão geral | Estado do banco, containers, arquitetura e ambientes, e perguntas à IA                |
| Terminal    | Terminal comum, Claude Code e Codex                                                   |
| Banco       | PostgreSQL, MySQL e MongoDB: tabelas, editor de consultas e IA que escreve a consulta |
| Docker      | Containers, logs, imagens e volumes                                                   |
| Redes       | Quais containers estão em cada rede, com IP e portas                                  |
| Arquitetura | Diagrama do que existe, rascunho editável e modelos prontos                           |
| Conceitos   | Resumos e checklists, com o progresso salvo por projeto                               |
| Kafka       | Tópicos, mensagens e atraso dos grupos, mais uma trilha com simulador                 |
| AWS         | EC2, RDS, Lambda e S3, métricas de 24 horas e custo do mês. Só leitura                |

## Estrutura

```
src/
├── main/              processo principal (Node)
│   ├── core/          banco local, erros e pedidos canceláveis
│   ├── ipc/           valida cada pedido da tela e entrega ao módulo certo
│   └── modules/       projects, terminal, database, docker, architecture,
│                      kafka, aws, ai e settings
├── preload/           única ponte entre a tela e o processo principal
├── renderer/src/
│   ├── screens/       telas; as de dentro do projeto ficam em screens/project
│   ├── components/    peças reutilizadas
│   ├── content/       textos: conceitos, modelos de arquitetura e lições de Kafka
│   └── lib/           funções sem tela
└── shared/            contrato (api.ts) e tipos usados nos dois lados
```

Cada módulo separa `domain` (regras puras), `application` (casos de uso) e `infra` (disco, Docker, processos), criando só as camadas de que precisa.

## Decisões

- **A tela não acessa o computador.** Ela só usa `window.devforge`, definido em `src/shared/api.ts`. Para criar uma função nova, declare lá e o TypeScript mostra o que falta.
- **SQLite embutido (`node:sqlite`)** em vez de `better-sqlite3`: já vem no Electron e não precisa ser compilado em cada máquina.
- **A descrição do projeto vai para o `DEVFORGE.md`**, e o agente recebe só a ordem de ler esse arquivo. Nada digitado na tela vira linha de comando.
- **Senhas de banco são cifradas pelo cofre do sistema** e nunca voltam para a tela. Sem cofre, valem só até fechar o app.
- **Conexão somente leitura é garantida pelo banco**, com uma transação `READ ONLY` e um comando por vez.
- **MongoDB é só leitura.** O editor recebe um JSON com `collection` e `filter`, ou `collection` e `pipeline`.
- **As perguntas à IA usam o agente instalado**, sem permissão para editar arquivos. Vão junto o resumo do projeto e, no editor SQL, os nomes das tabelas e colunas. Dados das tabelas não são enviados.
- **O app não guarda chaves da AWS.** Usa os perfis que já existem no computador.
- **Kafka só sem senha**, como o de desenvolvimento.
- **Ambientes são lidos pelo nome dos arquivos `.env`.** O conteúdo nunca é aberto.

Os dados do app ficam em `%APPDATA%\devforge\devforge.db` no Windows e em `~/.config/devforge/devforge.db` no Linux.

## Ideias para depois

- Kafka com senha e TLS
- Assistente para criar índices a partir do EXPLAIN
- Gerar o Docker Compose a partir do rascunho de arquitetura
