// Copia para o app os ícones oficiais da AWS usados no catálogo, sem alterar nenhum.
//
// 1. Baixe e extraia o pacote de https://aws.amazon.com/architecture/icons/
// 2. node scripts/import-aws-icons.mjs <pasta extraída>
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Código do serviço em services.ts e nome do arquivo no pacote
const NAMES = {
  ec2: 'Amazon-EC2',
  lambda: 'AWS-Lambda',
  'app-runner': 'AWS-App-Runner',
  beanstalk: 'AWS-Elastic-Beanstalk',
  batch: 'AWS-Batch',
  fargate: 'AWS-Fargate',
  ecs: 'Amazon-Elastic-Container-Service',
  eks: 'Amazon-Elastic-Kubernetes-Service',
  ecr: 'Amazon-Elastic-Container-Registry',
  cloudfront: 'Amazon-CloudFront',
  route53: 'Amazon-Route-53',
  'api-gateway': 'Amazon-API-Gateway',
  alb: 'Elastic-Load-Balancing_Application-Load-Balancer',
  nlb: 'Elastic-Load-Balancing_Network-Load-Balancer',
  vpc: 'Amazon-Virtual-Private-Cloud',
  appsync: 'AWS-AppSync',
  rds: 'Amazon-RDS',
  aurora: 'Amazon-Aurora',
  dynamodb: 'Amazon-DynamoDB',
  documentdb: 'Amazon-DocumentDB',
  elasticache: 'Amazon-ElastiCache',
  memorydb: 'Amazon-MemoryDB',
  opensearch: 'Amazon-OpenSearch-Service',
  redshift: 'Amazon-Redshift',
  s3: 'Amazon-Simple-Storage-Service',
  efs: 'Amazon-EFS',
  sqs: 'Amazon-Simple-Queue-Service',
  sns: 'Amazon-Simple-Notification-Service',
  eventbridge: 'Amazon-EventBridge',
  'step-functions': 'AWS-Step-Functions',
  kinesis: 'Amazon-Kinesis-Data-Streams',
  msk: 'Amazon-Managed-Streaming-for-Apache-Kafka',
  mq: 'Amazon-MQ',
  ses: 'Amazon-Simple-Email-Service',
  bedrock: 'Amazon-Bedrock',
  sagemaker: 'Amazon-SageMaker-AI',
  athena: 'Amazon-Athena',
  glue: 'AWS-Glue',
  cognito: 'Amazon-Cognito',
  iam: 'AWS-Identity-and-Access-Management',
  waf: 'AWS-WAF',
  'secrets-manager': 'AWS-Secrets-Manager',
  kms: 'AWS-Key-Management-Service',
  cloudwatch: 'Amazon-CloudWatch',
  'x-ray': 'AWS-X-Ray',
  cloudtrail: 'AWS-CloudTrail',
  cloudformation: 'AWS-CloudFormation'
}

// Molduras de nuvem, região e rede, do grupo "Architecture-Group-Icons"
const GROUPS = {
  cloud: 'AWS-Cloud-logo',
  account: 'AWS-Account',
  region: 'Region',
  vpc: 'Virtual-private-cloud-VPC',
  'public-subnet': 'Public-subnet',
  'private-subnet': 'Private-subnet',
  'auto-scaling': 'Auto-Scaling-group',
  'data-center': 'Corporate-data-center'
}

const source = process.argv[2]
if (!source) {
  console.error('Uso: node scripts/import-aws-icons.mjs <pasta extraída>')
  process.exit(1)
}

// "Arch_AWS-Lambda_64.svg" vira "awslambda". Serviços vêm em 64 px e recursos em 48 px.
const plain = (name) => name.replace(/[^a-z0-9]/gi, '').toLowerCase()
const [services, groups] = [new Map(), new Map()]
for (const path of readdirSync(source, { recursive: true })) {
  if (path.includes('__MACOSX')) continue
  const file = join(source, path)
  const service = /^(?:Arch_(.+)_64|Res_(.+)_48)\.svg$/.exec(basename(path))
  if (service) services.set(plain(service[1] ?? service[2]), file)
  const group = path.includes('Group-Icons') && /^(.+)_32\.svg$/.exec(basename(path))
  if (group) groups.set(plain(group[1]), file)
}

const missing = []
function copy(names, found, folder) {
  const target = fileURLToPath(new URL(`../src/renderer/src/assets/${folder}/`, import.meta.url))
  mkdirSync(target, { recursive: true })
  for (const [id, name] of Object.entries(names)) {
    const file = found.get(plain(name))
    if (file) copyFileSync(file, join(target, `${id}.svg`))
    else missing.push(`${id} (${name})`)
  }
}
copy(NAMES, services, 'aws')
copy(GROUPS, groups, 'aws-groups')

const total = Object.keys(NAMES).length + Object.keys(GROUPS).length
console.log(`${total - missing.length} ícones copiados.`)
if (missing.length > 0) {
  console.error(`Não encontrei no pacote: ${missing.join(', ')}`)
  process.exitCode = 1
}
