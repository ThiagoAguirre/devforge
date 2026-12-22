import type { IconName } from '../components/Icon'

export interface GuideTopic {
  id: string
  icon: IconName
  title: string
  /** O que é, para quem nunca usou */
  what: string
  /** O que dá para fazer */
  can: string[]
  tip?: string
  /** Onde fica: na tela inicial, dentro de um projeto ou nos dois */
  where: 'home' | 'project' | 'both'
}

const GROUPS = [
  {
    title: 'Projeto',
    topics: [
      {
        id: 'overview',
        icon: 'overview',
        title: 'Visão geral',
        what: 'O resumo da pasta que você abriu. O DevForge lê os arquivos e descobre a linguagem, a arquitetura, o banco, os containers e os comandos para rodar.',
        can: [
          'Rodar o projeto com um clique, sem decorar comandos.',
          'Ver o que está de pé no Docker.',
          'Perguntar sobre o projeto para a IA instalada no seu computador.'
        ],
        tip: 'Nada roda sozinho: tudo espera o seu clique.',
        where: 'project'
      },
      {
        id: 'editor',
        icon: 'file',
        title: 'Código',
        what: 'Um editor completo dentro do app, feito com a mesma peça que o VS Code usa. Mostra todos os arquivos do projeto.',
        can: [
          'Abrir, editar, criar, renomear e apagar arquivos.',
          'Achar um arquivo pelo nome com Ctrl+P, ou um texto no projeto inteiro com Ctrl+Shift+F.',
          'Ver em cores o que mudou desde o último commit.',
          'Usar o terminal embaixo do código com Ctrl+J.'
        ],
        tip: 'Ctrl+S salva. Uma bolinha ao lado do nome mostra que falta salvar.',
        where: 'project'
      },
      {
        id: 'terminal',
        icon: 'terminal',
        title: 'Terminal',
        what: 'A linha de comando do seu sistema, já aberta na pasta do projeto.',
        can: [
          'Digitar qualquer comando.',
          'Acompanhar os programas que você iniciou na Visão geral.',
          'Conversar com o Claude Code ou o Codex, se estiverem instalados.'
        ],
        tip: 'Trocar de tela não encerra o que está rodando.',
        where: 'project'
      },
      {
        id: 'git',
        icon: 'branch',
        title: 'Git, GitHub e GitLab',
        what: 'O Git guarda cada versão dos seus arquivos. Um commit é uma foto do projeto, e uma branch é uma linha de trabalho separada. O GitHub e o GitLab guardam essas versões na internet, para trabalhar em equipe.',
        can: [
          'Ver linha por linha o que mudou e fazer commits.',
          'Criar e trocar de branch, e ver o histórico.',
          'Baixar e enviar commits.',
          'Abrir pull requests ou merge requests e acompanhar as verificações.'
        ],
        tip: 'Descartar uma alteração não tem volta, por isso o app sempre pergunta.',
        where: 'project'
      },
      {
        id: 'environments',
        icon: 'key',
        title: 'Variáveis',
        what: 'Variáveis de ambiente são as configurações que mudam de um lugar para outro, como o endereço do banco. Elas ficam em arquivos .env.',
        can: [
          'Comparar todos os arquivos .env lado a lado.',
          'Descobrir o que falta em produção antes de publicar.',
          'Acrescentar os nomes que faltam, sem valor.'
        ],
        tip: 'Os valores nunca aparecem nesta tela. Só os nomes, e se estão preenchidos.',
        where: 'project'
      }
    ]
  },
  {
    title: 'Dados',
    topics: [
      {
        id: 'database',
        icon: 'database',
        title: 'Banco de dados',
        what: 'Onde o sistema guarda as informações. Aqui você consulta e altera bancos PostgreSQL, MySQL e MariaDB, e consulta MongoDB.',
        can: [
          'Escrever consultas e guardar as favoritas.',
          'Editar, acrescentar e remover linhas direto na tabela.',
          'Ver o diagrama das tabelas e como elas se ligam.',
          'Fazer backup e restaurar.'
        ],
        tip: 'As alterações na tabela só vão para o banco quando você clica em Salvar.',
        where: 'both'
      },
      {
        id: 'redis',
        icon: 'redis',
        title: 'Redis',
        what: 'Um banco em memória, muito rápido, usado como cache: guarda respostas prontas para não calcular tudo de novo.',
        can: [
          'Procurar chaves pelo nome.',
          'Ver o tipo, o conteúdo e quanto tempo falta para cada chave expirar.'
        ],
        where: 'both'
      },
      {
        id: 'kafka',
        icon: 'kafka',
        title: 'Kafka',
        what: 'Um correio entre sistemas. Um programa publica mensagens em um tópico, e outros leem quando puderem.',
        can: [
          'Ver tópicos, mensagens e grupos que estão atrasados.',
          'Criar tópicos e publicar mensagens de teste.',
          'Aprender com lições e um simulador, sem instalar nada.'
        ],
        where: 'both'
      },
      {
        id: 'http',
        icon: 'code',
        title: 'Cliente HTTP',
        what: 'Um jeito de chamar uma API sem escrever um programa: você monta o pedido e vê a resposta.',
        can: [
          'Enviar GET, POST e outros, com cabeçalhos e corpo.',
          'Guardar as requisições e usar variáveis como {{base}}.',
          'Colar um comando curl para importar.'
        ],
        tip: 'As requisições ficam cifradas, porque costumam ter tokens.',
        where: 'both'
      }
    ]
  },
  {
    title: 'Infraestrutura',
    topics: [
      {
        id: 'docker',
        icon: 'docker',
        title: 'Docker',
        what: 'O Docker roda programas em caixas isoladas, os containers. Assim o banco e a API funcionam igual em qualquer computador.',
        can: [
          'Ligar, parar e ver os registros de cada container.',
          'Subir o ambiente inteiro do Docker Compose.',
          'Abrir um terminal dentro de um container.',
          'Cuidar de imagens, volumes e redes.'
        ],
        tip: 'Precisa do Docker instalado e aberto.',
        where: 'both'
      },
      {
        id: 'aws',
        icon: 'cloud',
        title: 'AWS',
        what: 'A nuvem da Amazon. Esta tela mostra o que existe na sua conta, sem mudar nada.',
        can: [
          'Listar servidores, funções, bancos, filas e arquivos.',
          'Ver métricas e registros de cada serviço.',
          'Consultar o custo do mês.'
        ],
        tip: 'Usa as credenciais que já estão no seu computador. Cada consulta de custo é cobrada pela AWS: US$ 0,01.',
        where: 'both'
      }
    ]
  },
  {
    title: 'Arquitetura',
    topics: [
      {
        id: 'architecture',
        icon: 'architecture',
        title: 'Arquiteturas',
        what: 'O desenho de como as partes de um sistema se encaixam. Você pode ter quantos diagramas quiser.',
        can: [
          'Desenhar com os ícones oficiais da AWS, em blocos ou em casos de uso.',
          'Começar de um modelo pronto ou descrever para a IA.',
          'Simular carga e ver onde o sistema trava.',
          'Exportar como imagem, Mermaid, Docker Compose ou Terraform.'
        ],
        tip: 'O diagrama é salvo sozinho enquanto você desenha.',
        where: 'both'
      }
    ]
  },
  {
    title: 'Aprender',
    topics: [
      {
        id: 'concepts',
        icon: 'book',
        title: 'Conceitos',
        what: 'Explicações curtas de arquitetura, padrões e boas práticas, com listas do que conferir.',
        can: ['Ler cada assunto com exemplos.', 'Marcar o que o seu projeto já cumpre.'],
        where: 'both'
      }
    ]
  },
  {
    title: 'Aplicativo',
    topics: [
      {
        id: 'backup',
        icon: 'disk',
        title: 'Backup do app',
        what: 'Um arquivo com o que você guardou no DevForge: projetos, conexões, diagramas, favoritas e requisições.',
        can: [
          'Levar tudo para outro computador.',
          'Proteger o arquivo com uma senha e incluir as senhas das conexões.',
          'Ver o que há no arquivo antes de importar.'
        ],
        tip: 'Os arquivos dos seus projetos não entram: eles continuam nas pastas deles.',
        where: 'home'
      }
    ]
  }
] as const satisfies { title: string; topics: GuideTopic[] }[]

export const GUIDE: { title: string; topics: GuideTopic[] }[] = GROUPS

export const findTopic = (id: string): GuideTopic | undefined =>
  GUIDE.flatMap((group) => group.topics).find((topic) => topic.id === id)
