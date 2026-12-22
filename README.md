# DevForge

App de desktop para desenvolvedores: projetos, bancos, Docker, arquitetura e ambientes num lugar só.

## Área de trabalho

Na tela inicial, use **Abrir pasta** para acessar um projeto e **Nova conexão** para cadastrar um banco, Kafka ou AWS. **Ctrl+K** busca nos dois. O menu lateral pode ser recolhido e, em janelas estreitas, já abre só com ícones.

- **Guia** explica cada tela. A explicação também aparece na primeira visita, e o botão **Como funciona** a traz de volta.
- **SQL** permite filtrar o esquema, abrir abas, guardar consultas favoritas e exportar resultados em CSV ou JSON. Ao abrir uma tabela, dá para editar, acrescentar e remover linhas. Também há backup, restauração e o diagrama das tabelas. Use **Ctrl+Enter** para executar a seleção ou a consulta.
- **Código** abre os arquivos do projeto em um editor completo, com o Monaco, o mesmo do VS Code. **Ctrl+P** abre pelo nome, **Ctrl+Shift+F** busca em tudo e **Ctrl+J** mostra o terminal. Extensões do VS Code não funcionam nele.
- **Git** mostra o que mudou, faz commits, cuida das branches e troca commits com o servidor. Com um token, lista e abre pull requests do GitHub e merge requests do GitLab, com as verificações e as issues.
- **Variáveis** compara os arquivos `.env` do projeto e aponta o que falta em cada um.
- **Arquiteturas** exporta o desenho como imagem, Mermaid, Docker Compose ou Terraform.
- **Backup** leva projetos, conexões, diagramas, favoritas e requisições para outro computador.
- **Redis** permite salvar perfis sem senha e consultar chaves, tipo, TTL e prévias dos valores.
- **Cliente HTTP** envia requisições e guarda uma lista por projeto, com variáveis como `{{base}}`. Cole um comando curl no endereço para importar.
- **Docker** reúne métricas e controles de containers, imagens, redes, volumes e builds. Em **Compose** você sobe, para e derruba o ambiente inteiro, e em **Terminal** abre um shell dentro do container. Confira o contexto ativo antes de excluir recursos.
- **AWS** lista EC2, ECS, Lambda, RDS, DynamoDB, S3, SQS, SNS, API Gateway, CloudFront e grupos de logs, com a métrica das últimas 24 horas e as linhas da última hora.
- **MongoDB** aceita o endereço completo do Atlas (`mongodb+srv`) colado no campo Servidor, e **Kafka** aceita login PLAIN ou SCRAM e TLS.

## Rodar

Precisa do Node.js 22.24 ou mais novo. No Linux, também de `python3`, `make` e `g++`, para compilar o terminal.

```bash
npm install
npm run dev
```

O Docker é opcional: sem ele, o app abre e avisa que não conseguiu ler os containers. O módulo Git precisa do Git instalado. Para usar a IA, instale o Claude Code (`claude`) ou o Codex (`codex`).

## Comandos

| Comando               | O que faz                             |
| --------------------- | ------------------------------------- |
| `npm run dev`         | Abre o app em modo de desenvolvimento |
| `npm run typecheck`   | Confere os tipos                      |
| `npm test`            | Executa os testes                     |
| `npm run lint`        | Roda o linter                         |
| `npm run build:win`   | Gera o instalador do Windows          |
| `npm run build:linux` | Gera o AppImage e o .deb              |

## Como o app se organiza

**Conexões** abrem direto, sem projeto: PostgreSQL, MySQL, MongoDB, Kafka e AWS.

**Projetos** são pastas. Você escolhe a pasta e o app descobre o banco, os containers, a arquitetura, os ambientes e como rodar. Nada sobe sozinho: os comandos ficam prontos para clicar.

A barra lateral da tela inicial também leva a Redis, Docker, Arquiteturas, Conceitos e às lições de Kafka, que funcionam sem projeto. As redes ficam dentro de Docker.

## Estrutura

```
src/
├── main/              processo principal (Node)
│   ├── core/          banco local, erros e pedidos canceláveis
│   ├── ipc/           valida cada pedido da tela e entrega ao módulo certo
│   └── modules/       connections, projects, terminal, database, docker,
│                      architecture, kafka, aws, http, redis, git, forge (GitHub e
│                      GitLab), environments, app-backup, ai e settings
├── preload/           única ponte entre a tela e o processo principal
├── renderer/src/
│   ├── screens/       Início, Conexão e Projeto
│   ├── modules/       banco, Docker, Kafka etc., usados dentro das telas
│   ├── components/    peças reutilizadas
│   ├── content/       textos: guia, conceitos, modelos de arquitetura e lições de Kafka
│   └── lib/           funções sem tela
└── shared/            contrato (api.ts) e tipos usados nos dois lados
```

Cada módulo separa `domain` (regras puras), `application` (casos de uso) e `infra` (disco, Docker, processos), criando só as camadas de que precisa.

## Decisões

- **A tela não acessa o computador.** Ela só usa `window.devforge`, definido em `src/shared/api.ts`. Para criar uma função nova, declare lá e o TypeScript mostra o que falta.
- **SQLite embutido (`node:sqlite`)** em vez de `better-sqlite3`: já vem no Electron e não precisa ser compilado em cada máquina.
- **Os comandos de "Como rodar" são textos fixos do app**, em `run-commands.ts`. Nada escrito nos arquivos do projeto vira linha de comando.
- **Senhas de banco são cifradas pelo cofre do sistema** e nunca voltam para a tela. Sem cofre, valem só até fechar o app.
- **Conexão somente leitura é garantida pelo banco**, com uma transação `READ ONLY` e um comando por vez.
- **MongoDB é só leitura.** O editor recebe um JSON com `collection` e `filter`, ou `collection` e `pipeline`.
- **As perguntas à IA usam o agente instalado**, sem permissão para editar arquivos. Vão junto o resumo do projeto e, no editor SQL, os nomes das tabelas e colunas. Dados das tabelas não são enviados.
- **O app não guarda chaves da AWS.** Usa os perfis que já existem no computador.
- **A tela nunca recebe a senha do Kafka.** Ela pede pela conexão salva, e o processo principal junta a senha.
- **As requisições HTTP são salvas cifradas**, porque endereços, cabeçalhos e corpos costumam ter tokens. Sem cofre, valem só até fechar o app.
- **Derrubar um Compose nunca apaga volumes**, então os dados dos bancos ficam.
- **Variáveis do Docker Compose sem valor no arquivo**, como `${DB_SENHA}`, não viram senha: o formulário abre para a pessoa completar.
- **Cores, espaços e cantos ficam em `assets/tokens.css`**, com um bloco por tema. Os outros arquivos de estilo só usam essas variáveis.
- **Os valores dos arquivos `.env` não saem do processo principal.** A tela recebe só o nome de cada variável e se ela tem valor.
- **O backup do banco usa as ferramentas do próprio banco** (`pg_dump`, `mysqldump`, `mongodump`), do container que publica a porta ou instaladas no computador.
- **O backup do app sem senha não leva senhas nem requisições HTTP.** Com senha, o arquivo inteiro é cifrado (scrypt e AES-256-GCM). Tokens do GitHub e do GitLab nunca entram.
- **O Git roda sem shell e com o login que já existe no computador.** O token do GitHub ou do GitLab serve só para a API do servidor dele.
- **O código gerado de um diagrama é um ponto de partida.** O Compose serve para desenvolver, e o Terraform lista o que ficou para fazer à mão.

Os dados do app ficam em `%APPDATA%\devforge\devforge.db` no Windows e em `~/.config/devforge/devforge.db` no Linux.

## Ideias para depois

- Kafka com login da AWS (MSK IAM) e certificado próprio
- Aceitar certificados de desenvolvimento no cliente HTTP
- Assistente para criar índices a partir do EXPLAIN
- Gerar o Docker Compose a partir de um diagrama

## Diagramas

Em **Arquiteturas**, cada projeto guarda quantos diagramas você quiser, de três tipos: **arquitetura AWS**, **arquitetura de software** e **casos de uso**. Em **Novo diagrama** você começa por um modelo, por uma descrição para a IA, por um texto Mermaid, pelos arquivos do projeto ou em branco, e vê a prévia antes de criar.

- **Editor:** arraste ou clique nas peças da paleta, puxe de qualquer lado de uma peça até outra para ligar e dê dois cliques para trocar o nome. Grupos (conta, região, VPC, sub-rede, módulo) levam junto o que está dentro. Há desfazer, copiar, colar, organizar sozinho e exportar em PNG, SVG e Mermaid. Tudo é salvo sozinho.
- **Casos de uso:** cada caso guarda objetivo, pré-condições, fluxo principal, alternativas e regras, e pode apontar as peças de outro diagrama que o atendem. A **Conferência** avisa sobre atores sem caso, casos sem ator e ligações inválidas.
- **IA:** a descrição vai para o Claude Code ou Codex instalado, em uma pasta sem o projeto. O editor funciona sem IA.

Remover um projeto do DevForge apaga também os diagramas e as requisições HTTP dele.

Os serviços usam os [ícones oficiais da AWS](https://aws.amazon.com/architecture/icons/), sem alterações. Eles pertencem à AWS e servem para desenhar arquiteturas; o DevForge não é um produto da AWS. Para atualizar, baixe e extraia o pacote e rode `node scripts/import-aws-icons.mjs <pasta extraída>`.

## Simulador de carga

Em **Arquiteturas → Simulador de carga**, escolha um ou dois diagramas AWS salvos e compare. Os cálculos funcionam sem IA e sem credenciais AWS.

- **Premissas** compartilha a frequência e as horas de carga entre A e B. Cada ligação multiplica o fluxo de origem. Caminhos convergentes somam demanda. Para representar 80% de acertos de cache, use uma chamada ao cache e 0,2 ao banco por leitura. Ciclos ativos precisam ser desfeitos ou representados pela média de chamadas.
- **Comparação** usa 10, 100, 1.000 e 10.000 usuários ativos. A demanda de entrada por segundo é usuários × requisições por minuto por usuário / 60. O limite efetivo de cada serviço é o menor entre op/s, vCPU × 1000 / ms de CPU e MiB livres × 1000 / (MiB por operação × duração em ms). CPU e RAM zeradas desativam as respectivas restrições.
- O tempo aproximado soma, por operação, duração / (1 − utilização), ponderada por chamadas por requisição, inclusive filas e ramos paralelos tratados como trabalho serial. Ao saturar, deixa de haver estimativa estável. O custo soma valores fixos e demanda oferecida × segundos mensais × tarifa por milhão / 1.000.000.

Todos os números iniciais são ilustrativos por categoria. Informe tarifas e medições próprias. O modelo não prevê rajadas, tempos de rede, latência p95, escalonamento automático, quotas ou fatura real. Não provisiona recursos nem gera tráfego de teste.
