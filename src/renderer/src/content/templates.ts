import type { ArchitectureGraph, NodeKind } from '../../../shared/architecture'

export interface ArchitectureTemplate {
  id: string
  name: string
  summary: string
  useWhen: string
  avoidWhen: string
  graph: ArchitectureGraph
}

/** Atalho: caixas como "id: [tipo, nome]" e setas como "a>b" ou "a>b:texto". */
function graph(nodes: Record<string, [NodeKind, string]>, edges: string[]): ArchitectureGraph {
  return {
    nodes: Object.entries(nodes).map(([id, [kind, label]]) => ({ id, kind, label })),
    edges: edges.map((edge) => {
      const [path, label] = edge.split(':')
      const [from, to] = path.split('>')
      return label ? { from, to, label } : { from, to }
    })
  }
}

export const TEMPLATES: ArchitectureTemplate[] = [
  {
    id: 'aws-containers',
    name: 'AWS · API em containers',
    summary:
      'O balanceador distribui as requisições entre tarefas do ECS Fargate. O RDS guarda os dados e o ElastiCache acelera leituras.',
    useWhen: 'Serviços HTTP com carga contínua e imagens Docker.',
    avoidWhen: 'Uma função curta sob demanda já atende ao tráfego.',
    graph: graph(
      {
        web: ['client', 'Cliente'],
        alb: ['external', 'AWS ALB'],
        api: ['service', 'ECS Fargate'],
        db: ['database', 'Amazon RDS'],
        cache: ['cache', 'ElastiCache']
      },
      ['web>alb:HTTPS', 'alb>api', 'api>db', 'api>cache']
    )
  },
  {
    id: 'aws-files',
    name: 'AWS · Processamento de arquivos',
    summary:
      'Uploads no S3 geram eventos no SQS. Uma função Lambda processa a fila e registra o resultado.',
    useWhen: 'Importações assíncronas com picos e novas tentativas.',
    avoidWhen: 'O cliente precisa do resultado na mesma requisição.',
    graph: graph(
      {
        web: ['client', 'Aplicativo'],
        files: ['external', 'Amazon S3'],
        queue: ['queue', 'Amazon SQS'],
        worker: ['service', 'AWS Lambda'],
        db: ['database', 'DynamoDB'],
        dlq: ['queue', 'SQS · Falhas']
      },
      ['web>files:upload', 'files>queue:evento', 'queue>worker', 'worker>db', 'queue>dlq:falhas']
    )
  },
  {
    id: 'layers',
    name: 'Em camadas (MVC)',
    summary:
      'Cada pedido desce por controller, serviço e repositório. É o ponto de partida de Laravel, CakePHP, Django e Spring.',
    useWhen: 'CRUDs, sistemas internos e produtos no começo, com um time pequeno.',
    avoidWhen:
      'As regras de negócio cresceram e os serviços viraram arquivos enormes que se chamam entre si.',
    graph: graph(
      {
        web: ['client', 'Navegador'],
        controller: ['module', 'Controllers'],
        service: ['module', 'Serviços'],
        repository: ['module', 'Repositórios'],
        db: ['database', 'Banco']
      },
      ['web>controller', 'controller>service', 'service>repository', 'repository>db']
    )
  },
  {
    id: 'modular',
    name: 'Monólito modular',
    summary:
      'Uma aplicação só, dividida por assunto do negócio. Um módulo fala com o outro por uma interface pública, nunca pelas tabelas dele.',
    useWhen:
      'A maioria dos produtos. Tem a simplicidade de um deploy só e deixa a porta aberta para separar um módulo depois.',
    avoidWhen: 'Partes do sistema precisam escalar ou ser publicadas por times bem independentes.',
    graph: graph(
      {
        web: ['client', 'Cliente'],
        api: ['service', 'API'],
        orders: ['module', 'Pedidos'],
        payments: ['module', 'Pagamentos'],
        stock: ['module', 'Estoque'],
        db: ['database', 'Banco']
      },
      [
        'web>api',
        'api>orders',
        'api>payments',
        'api>stock',
        'orders>payments',
        'orders>stock',
        'payments>db',
        'stock>db',
        'orders>db'
      ]
    )
  },
  {
    id: 'clean',
    name: 'Clean Architecture',
    summary:
      'As regras de negócio ficam no centro e não conhecem framework, banco nem tela. Toda dependência aponta para dentro.',
    useWhen: 'Regras complexas, vida longa e necessidade de testar o negócio sem subir banco.',
    avoidWhen: 'O sistema é quase só cadastro: as camadas viram repasse de dados sem ganho.',
    graph: graph(
      {
        web: ['module', 'Web e controllers'],
        gateways: ['module', 'Repositórios concretos'],
        usecases: ['module', 'Casos de uso'],
        entities: ['module', 'Entidades'],
        db: ['database', 'Banco']
      },
      ['web>usecases', 'gateways>usecases:implementa', 'usecases>entities', 'gateways>db']
    )
  },
  {
    id: 'hexagonal',
    name: 'Hexagonal (portas e adaptadores)',
    summary:
      'O núcleo define portas, que são interfaces. Cada tecnologia entra por um adaptador que pode ser trocado.',
    useWhen: 'Há várias entradas (HTTP, fila, linha de comando) ou integrações que mudam.',
    avoidWhen: 'Existe uma entrada e um banco, e nada indica que isso vá mudar.',
    graph: graph(
      {
        http: ['module', 'Adaptador HTTP'],
        consumer: ['module', 'Adaptador de fila'],
        core: ['module', 'Núcleo'],
        dbAdapter: ['module', 'Adaptador do banco'],
        payAdapter: ['module', 'Adaptador de pagamento'],
        db: ['database', 'Banco'],
        gateway: ['external', 'Gateway de pagamento']
      },
      [
        'http>core:porta de entrada',
        'consumer>core',
        'core>dbAdapter:porta de saída',
        'core>payAdapter',
        'dbAdapter>db',
        'payAdapter>gateway'
      ]
    )
  },
  {
    id: 'microservices',
    name: 'Microsserviços',
    summary:
      'Serviços pequenos, cada um com seu banco e seu deploy, atrás de um gateway que recebe os pedidos.',
    useWhen: 'Vários times precisam publicar sem esperar uns pelos outros e já há boa operação.',
    avoidWhen:
      'O time é pequeno. Rede, observabilidade e dados distribuídos custam mais do que o problema original.',
    graph: graph(
      {
        web: ['client', 'Cliente'],
        gateway: ['service', 'API Gateway'],
        orders: ['service', 'Pedidos'],
        payments: ['service', 'Pagamentos'],
        stock: ['service', 'Estoque'],
        ordersDb: ['database', 'Banco de pedidos'],
        paymentsDb: ['database', 'Banco de pagamentos'],
        stockDb: ['database', 'Banco de estoque']
      },
      [
        'web>gateway',
        'gateway>orders',
        'gateway>payments',
        'gateway>stock',
        'orders>ordersDb',
        'payments>paymentsDb',
        'stock>stockDb'
      ]
    )
  },
  {
    id: 'events',
    name: 'Orientada a eventos',
    summary:
      'Quem faz algo publica um evento; quem se interessa reage no seu tempo. O publicador não conhece os consumidores.',
    useWhen: 'Um fato dispara várias reações, há picos de carga ou o histórico precisa ser relido.',
    avoidWhen:
      'A pessoa precisa da resposta na hora. Tudo passa a ser eventualmente consistente e mais difícil de rastrear.',
    graph: graph(
      {
        api: ['service', 'Pedidos'],
        kafka: ['queue', 'Kafka'],
        stock: ['service', 'Estoque'],
        email: ['service', 'E-mails'],
        analytics: ['service', 'Relatórios'],
        db: ['database', 'Banco de pedidos']
      },
      ['api>db', 'api>kafka:pedido.criado', 'kafka>stock', 'kafka>email', 'kafka>analytics']
    )
  },
  {
    id: 'cqrs',
    name: 'CQRS',
    summary:
      'Separa o modelo que grava do modelo que lê. A leitura usa uma cópia já montada do jeito que a tela precisa.',
    useWhen: 'Lê-se muito mais do que se grava, ou as consultas cruzam dados demais.',
    avoidWhen: 'O mesmo modelo atende bem os dois lados. Duas cópias podem divergir.',
    graph: graph(
      {
        web: ['client', 'Cliente'],
        commands: ['service', 'Comandos'],
        queries: ['service', 'Consultas'],
        writeDb: ['database', 'Banco de escrita'],
        events: ['queue', 'Eventos'],
        projector: ['service', 'Projetor'],
        readDb: ['database', 'Banco de leitura']
      },
      [
        'web>commands:grava',
        'web>queries:lê',
        'commands>writeDb',
        'commands>events',
        'events>projector',
        'projector>readDb',
        'queries>readDb'
      ]
    )
  },
  {
    id: 'serverless',
    name: 'Serverless na AWS',
    summary:
      'Funções sob demanda atrás de um gateway, com serviços gerenciados para dados, arquivos e filas.',
    useWhen: 'Carga irregular, tarefas curtas e pouca vontade de cuidar de servidor.',
    avoidWhen: 'Carga alta e constante, processos longos ou exigência de resposta sempre rápida.',
    graph: graph(
      {
        web: ['client', 'Cliente'],
        gateway: ['external', 'API Gateway'],
        api: ['service', 'Lambda da API'],
        dynamo: ['database', 'DynamoDB'],
        sqs: ['queue', 'SQS'],
        worker: ['service', 'Lambda de tarefas'],
        s3: ['external', 'S3']
      },
      ['web>gateway', 'gateway>api', 'api>dynamo', 'api>sqs', 'sqs>worker', 'worker>s3']
    )
  }
]
