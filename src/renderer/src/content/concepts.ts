export interface Concept {
  id: string
  title: string
  summary: string[]
  /** O id fica salvo no projeto: não reaproveite um id removido */
  checklist: { id: string; text: string }[]
}

/** Resumos e checklists escritos para o DevForge. Os livros citados são só a referência. */
export const CONCEPTS: Concept[] = [
  {
    id: 'clean-code',
    title: 'Código limpo',
    summary: [
      'Código é lido muito mais vezes do que é escrito. Limpo é o código que outra pessoa entende e altera sem medo.',
      'Bons nomes fazem a maior parte do trabalho. Se um nome precisa de um comentário para ser entendido, o nome está errado.',
      'Funções curtas ajudam quando cada uma conta um passo da história. Dividir só para diminuir o número de linhas espalha a lógica e atrapalha.'
    ],
    checklist: [
      { id: 'cc-names', text: 'Os nomes dizem a intenção, sem abreviações que só o autor entende' },
      { id: 'cc-one', text: 'Cada função faz uma coisa, em um só nível de detalhe' },
      {
        id: 'cc-args',
        text: 'As funções recebem poucos parâmetros e nenhum booleano que muda tudo'
      },
      { id: 'cc-comments', text: 'Os comentários explicam o porquê, não repetem o código' },
      { id: 'cc-errors', text: 'Nenhum erro é engolido em silêncio' },
      { id: 'cc-dead', text: 'Não há código morto nem trechos comentados' }
    ]
  },
  {
    id: 'professional',
    title: 'Postura profissional',
    summary: [
      'Inspirado em O Codificador Limpo: ser profissional é assumir responsabilidade pelo que se entrega, inclusive pelo que se promete.',
      'Estimativa não é compromisso. Estimativa é uma faixa com incerteza; compromisso é uma data que você garante.',
      'Dizer não cedo, com alternativas, ajuda mais do que um "vou tentar" que vira atraso.'
    ],
    checklist: [
      { id: 'pr-estimate', text: 'As estimativas são dadas como faixa, com o que pode dar errado' },
      { id: 'pr-early', text: 'Atrasos são avisados assim que aparecem, não na véspera' },
      { id: 'pr-done', text: 'O time combinou o que "pronto" significa' },
      { id: 'pr-tested', text: 'Nada é entregue sem ter sido testado por quem fez' },
      { id: 'pr-review', text: 'Todo código passa pela leitura de outra pessoa' }
    ]
  },
  {
    id: 'clean-architecture',
    title: 'Arquitetura limpa',
    summary: [
      'A regra central: dependências apontam para dentro. O negócio não importa nada do framework, do banco ou da tela.',
      'Boa arquitetura adia decisões. Se o negócio não conhece o banco, dá para testar sem ele e trocar depois.',
      'Quando o centro precisa de algo de fora, ele define a interface e a camada externa implementa.'
    ],
    checklist: [
      { id: 'ca-domain', text: 'As entidades não importam framework, ORM nem HTTP' },
      { id: 'ca-usecases', text: 'Cada caso de uso é fácil de achar pelo nome' },
      {
        id: 'ca-interfaces',
        text: 'O domínio define as interfaces que a infraestrutura implementa'
      },
      { id: 'ca-tests', text: 'As regras de negócio rodam em teste sem banco e sem rede' },
      {
        id: 'ca-structure',
        text: 'As pastas mostram do que o sistema trata, não só o framework usado'
      }
    ]
  },
  {
    id: 'solid',
    title: 'SOLID',
    summary: [
      'Responsabilidade única: um módulo tem um só motivo para mudar. Aberto e fechado: comportamento novo entra sem mexer no que funciona.',
      'Substituição: quem usa o tipo base não pode se surpreender com o derivado. Interfaces segregadas: ninguém depende de método que não usa.',
      'Inversão de dependência: regra importante não depende de detalhe; os dois dependem de uma abstração.'
    ],
    checklist: [
      { id: 'so-single', text: 'Dá para dizer o que cada classe faz sem usar "e"' },
      { id: 'so-switch', text: 'Um tipo novo não obriga a mexer em vários switch espalhados' },
      { id: 'so-liskov', text: 'Nenhuma subclasse lança "não suportado" em método herdado' },
      { id: 'so-inject', text: 'As dependências chegam por parâmetro, não são criadas lá dentro' }
    ]
  },
  {
    id: 'tests',
    title: 'Testes',
    summary: [
      'Teste bom falha quando o comportamento quebra e continua passando quando só a implementação muda.',
      'Muitos testes rápidos de regra, alguns de integração com banco real e poucos de ponta a ponta costumam dar o melhor retorno.',
      'Cobertura mostra o que não foi testado. Ela não prova que o resto está certo.'
    ],
    checklist: [
      { id: 'te-rules', text: 'As regras de negócio têm teste, incluindo os limites e os erros' },
      { id: 'te-bug', text: 'Cada bug corrigido ganhou um teste que o reproduz' },
      {
        id: 'te-independent',
        text: 'Os testes rodam em qualquer ordem, sem depender uns dos outros'
      },
      { id: 'te-ci', text: 'Os testes rodam sozinhos a cada push' },
      { id: 'te-flaky', text: 'Nenhum teste falha de vez em quando sem motivo' }
    ]
  },
  {
    id: 'api',
    title: 'APIs HTTP',
    summary: [
      'Uma API é um contrato. Depois que alguém usa, mudar um campo quebra gente que você não conhece.',
      'Use os códigos de status pelo que significam: 4xx é erro de quem chamou, 5xx é seu.',
      'Rede falha e o cliente tenta de novo. Operações que cobram ou criam algo precisam aguentar repetição.'
    ],
    checklist: [
      { id: 'ap-validate', text: 'Toda entrada é validada na borda, com mensagem clara' },
      { id: 'ap-errors', text: 'Os erros seguem um formato só em toda a API' },
      { id: 'ap-pages', text: 'Listas são paginadas e têm limite máximo' },
      { id: 'ap-idempotent', text: 'Pagamentos e criações aceitam chave de idempotência' },
      { id: 'ap-authz', text: 'Cada rota confere se a pessoa pode ver aquele registro' },
      { id: 'ap-docs', text: 'Existe documentação gerada ou testada junto com o código' }
    ]
  },
  {
    id: 'database',
    title: 'Banco de dados',
    summary: [
      'Restrições no banco (chave estrangeira, único, não nulo) valem mesmo quando o código tem bug.',
      'Índice acelera leitura e custa na escrita. Crie a partir das consultas reais, olhando o plano com EXPLAIN.',
      'Mudança de esquema em produção é feita em passos compatíveis: adiciona, migra os dados, troca o código e só então remove.'
    ],
    checklist: [
      { id: 'db-migrations', text: 'Todo o esquema nasce de migrações versionadas' },
      { id: 'db-constraints', text: 'As regras de integridade estão no banco, não só no código' },
      { id: 'db-indexes', text: 'As consultas mais usadas foram conferidas com EXPLAIN' },
      { id: 'db-n1', text: 'Nenhuma tela faz uma consulta por linha da lista' },
      { id: 'db-restore', text: 'O backup já foi restaurado de verdade em um teste' }
    ]
  },
  {
    id: 'delivery',
    title: 'Entrega e operação',
    summary: [
      'Configuração que muda entre ambientes fica fora do código, em variáveis. O mesmo pacote vai para staging e produção.',
      'Entregas pequenas e frequentes são mais fáceis de revisar, de testar e de desfazer.',
      'Se um problema acontece, os logs e métricas precisam responder o que quebrou, desde quando e para quem.'
    ],
    checklist: [
      { id: 'de-secrets', text: 'Nenhum segredo está no Git, nem no histórico' },
      { id: 'de-same', text: 'O mesmo pacote passa por staging antes de produção' },
      { id: 'de-rollback', text: 'Dá para voltar à versão anterior em minutos' },
      { id: 'de-logs', text: 'Os logs têm um identificador por pedido e nenhum dado pessoal' },
      { id: 'de-alerts', text: 'Alguém é avisado quando o sistema cai' },
      { id: 'de-deps', text: 'As dependências são atualizadas com frequência' }
    ]
  }
]
