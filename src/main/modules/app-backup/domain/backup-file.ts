import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { UserError } from '../../../core/errors'

/** Mude quando um arquivo novo não puder ser lido pelas versões antigas. */
const FORMAT = 1
// Cada tentativa de adivinhar a senha custa 128 MB de memória
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }
const HEADER = Buffer.from(`devforge:${FORMAT}`)

interface Sealed {
  salt: string
  iv: string
  tag: string
  data: string
}

export type BackupFile = { app: 'devforge'; format: number; createdAt: string } & (
  { content: unknown } | { sealed: Sealed }
)

const keyFrom = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scrypt(password.normalize('NFC'), salt, 32, COST, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )

export async function writeBackup(content: unknown, password: string | null): Promise<string> {
  const head = { app: 'devforge' as const, format: FORMAT, createdAt: new Date().toISOString() }
  if (password === null) return JSON.stringify({ ...head, content }, null, 2)
  const [salt, iv] = [randomBytes(16), randomBytes(12)]
  const cipher = createCipheriv('aes-256-gcm', await keyFrom(password, salt), iv)
  cipher.setAAD(HEADER)
  const data = Buffer.concat([cipher.update(JSON.stringify(content), 'utf8'), cipher.final()])
  const sealed: Sealed = {
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  }
  return JSON.stringify({ ...head, sealed })
}

export function parseBackup(source: string): BackupFile {
  let file: Partial<BackupFile> | null
  try {
    file = JSON.parse(source)
  } catch {
    file = null
  }
  if (file?.app !== 'devforge' || !('content' in file || 'sealed' in file)) {
    throw new UserError('Este arquivo não é um backup do DevForge.')
  }
  if (typeof file.format !== 'number' || file.format > FORMAT) {
    throw new UserError('Este backup é de uma versão mais nova do DevForge. Atualize o app.')
  }
  return file as BackupFile
}

export async function openBackup(file: BackupFile, password: string | null): Promise<unknown> {
  if ('content' in file) return file.content
  if (!password) throw new UserError('Digite a senha deste backup.')
  try {
    const [salt, iv, tag, data] = [
      file.sealed.salt,
      file.sealed.iv,
      file.sealed.tag,
      file.sealed.data
    ].map((text) => Buffer.from(text, 'base64'))
    const decipher = createDecipheriv('aes-256-gcm', await keyFrom(password, salt), iv, {
      authTagLength: 16
    })
    decipher.setAAD(HEADER)
    decipher.setAuthTag(tag)
    return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'))
  } catch {
    throw new UserError('Senha errada, ou o arquivo está danificado.')
  }
}
