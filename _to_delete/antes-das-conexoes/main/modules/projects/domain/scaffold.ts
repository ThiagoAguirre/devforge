import { stringify } from 'yaml'
import { DATABASES, STACKS, type DatabaseId, type NewProjectInput } from '../../../../shared/types'

/** Nome do arquivo que o agente lê para saber o que construir. */
export const BRIEF_FILE = 'DEVFORGE.md'

interface DatabaseTemplate {
  image: string
  port: number
  volume: string
  environment: Record<string, string>
  url: string
}

// Credenciais só de desenvolvimento: o container escuta apenas em 127.0.0.1.
const TEMPLATES: Record<DatabaseId, DatabaseTemplate> = {
  postgres: {
    image: 'postgres:16',
    port: 5432,
    volume: '/var/lib/postgresql/data',
    environment: { POSTGRES_USER: 'dev', POSTGRES_PASSWORD: 'dev', POSTGRES_DB: 'app' },
    url: 'postgresql://dev:dev@localhost:5432/app'
  },
  mysql: {
    image: 'mysql:8.4',
    port: 3306,
    volume: '/var/lib/mysql',
    environment: {
      MYSQL_ROOT_PASSWORD: 'dev',
      MYSQL_USER: 'dev',
      MYSQL_PASSWORD: 'dev',
      MYSQL_DATABASE: 'app'
    },
    url: 'mysql://dev:dev@localhost:3306/app'
  },
  mongo: {
    image: 'mongo:8',
    port: 27017,
    volume: '/data/db',
    environment: { MONGO_INITDB_ROOT_USERNAME: 'dev', MONGO_INITDB_ROOT_PASSWORD: 'dev' },
    url: 'mongodb://dev:dev@localhost:27017/app?authSource=admin'
  }
}

const labelOf = <T extends string>(list: { id: T; label: string }[], id: T): string =>
  list.find((item) => item.id === id)?.label ?? id

/** Arquivos iniciais de um projeto novo, como caminho relativo -> conteúdo. */
export function scaffoldFiles(input: NewProjectInput): Record<string, string> {
  const template = TEMPLATES[input.database]
  const stack = labelOf(STACKS, input.stack)
  const database = labelOf(DATABASES, input.database)

  const compose = stringify({
    services: {
      [input.database]: {
        image: template.image,
        restart: 'unless-stopped',
        environment: template.environment,
        ports: [`127.0.0.1:${template.port}:${template.port}`],
        volumes: [`db-data:${template.volume}`]
      }
    },
    volumes: { 'db-data': {} }
  })

  return {
    [BRIEF_FILE]: `# ${input.name}

${input.description}

## Decisões já tomadas

- Stack: ${stack}
- Banco: ${database}, já configurado em \`docker-compose.yml\`
- Arquitetura: monólito modular, um módulo por assunto do negócio
- Ambientes: \`.env.dev\`, \`.env.staging\` e \`.env.production\`

## Como construir

1. Antes de escrever código, apresente os módulos que pretende criar e espere aprovação.
2. Crie a base da stack nesta pasta, mantendo os arquivos que já existem.
3. Separe regra de negócio de framework e banco dentro de cada módulo.
4. Cubra as regras de negócio com testes.
5. Escreva no README como instalar, rodar e testar.
`,
    'README.md': `# ${input.name}\n\n${input.description}\n\n## Subir o banco\n\n\`\`\`bash\ndocker compose up -d\n\`\`\`\n`,
    'docker-compose.yml': compose,
    '.gitignore': '.env\n.env.*\n!.env.example\nnode_modules/\nvendor/\ntarget/\n.venv/\ndist/\n',
    '.env.example': 'APP_ENV=\nDATABASE_URL=\n',
    '.env.dev': `APP_ENV=dev\nDATABASE_URL=${template.url}\n`,
    '.env.staging': 'APP_ENV=staging\nDATABASE_URL=\n',
    '.env.production': 'APP_ENV=production\nDATABASE_URL=\n'
  }
}
