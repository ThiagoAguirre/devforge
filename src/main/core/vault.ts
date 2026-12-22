import { safeStorage } from 'electron'

/** Cifra no cofre do sistema, ou devolve null se não houver um cofre de verdade. */
export async function seal(text: string): Promise<Buffer | null> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
  const sealed = await safeStorage.encryptStringAsync(text)
  // No Linux sem cofre, o Electron cifra com uma chave fixa e pública, marcada como v10
  const fixedKey = process.platform === 'linux' && sealed.subarray(0, 3).toString() === 'v10'
  return fixedKey ? null : sealed
}

export const unseal = async (sealed: Uint8Array): Promise<string> =>
  (await safeStorage.decryptStringAsync(Buffer.from(sealed))).result

/** O que for guardado agora continua valendo depois de fechar o app. */
export const hasVault = async (): Promise<boolean> => (await seal('teste')) !== null
