import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import type { AwsSettings } from '../../../../shared/aws'
import { UserError } from '../../../core/errors'

interface ClientConfig {
  region: string
  credentials: ReturnType<typeof fromNodeProviderChain>
  maxAttempts: number
}

/** As chaves são lidas do próprio computador a cada uso; o app não guarda nenhuma. */
export const config = ({ profile, region }: AwsSettings): ClientConfig => ({
  region,
  credentials: fromNodeProviderChain(profile ? { profile } : {}),
  maxAttempts: 2
})

export function explain(error: unknown): string {
  const { name, message } = error as Error
  if (/CredentialsProviderError|TokenProviderError/.test(name)) {
    return /sso/i.test(message)
      ? 'O login SSO expirou. Rode "aws sso login" no terminal.'
      : 'Não encontrei credenciais. Rode "aws configure" no terminal.'
  }
  if (/AccessDenied|Unauthorized|NotAuthorized/i.test(name)) return 'Sem permissão para ler.'
  if (/InvalidClientTokenId|SignatureDoesNotMatch|ExpiredToken|AuthFailure/.test(name)) {
    return 'As credenciais são inválidas ou expiraram.'
  }
  if (/ENOTFOUND|ECONNREFUSED|TimeoutError/.test(`${name} ${message}`)) {
    return 'Não consegui falar com a AWS. Confira a internet e a região.'
  }
  return message || name
}

export async function orExplain<T>(action: Promise<T>): Promise<T> {
  try {
    return await action
  } catch (error) {
    throw new UserError(explain(error))
  }
}
