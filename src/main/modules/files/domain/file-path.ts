import { UserError } from '../../../core/errors'

const WINDOWS_FORBIDDEN = /[\\:*?"<>|]/

/**
 * Confere um caminho vindo da tela, sempre a partir da pasta do projeto. A pasta .git fica de
 * fora: mexer nela à mão pode estragar o repositório.
 */
export function checkPath(path: string, platform = process.platform): string {
  const parts = path.split('/')
  const strange = parts.some(
    (part) =>
      part === '' ||
      part === '.' ||
      part === '..' ||
      part.includes('\0') ||
      (platform === 'win32' && (WINDOWS_FORBIDDEN.test(part) || /[. ]$/.test(part)))
  )
  if (strange) throw new UserError('Esse nome não é aceito para um arquivo ou uma pasta.')
  if (parts.some((part) => part.toLowerCase() === '.git')) {
    throw new UserError('A pasta .git é do próprio Git e não pode ser alterada por aqui.')
  }
  return path
}
