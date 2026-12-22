/** Onde o simulador AWS de cada projeto fica guardado. null é a tela inicial. */
export const studioKey = (projectId: string | null): string =>
  'devforge.aws.v1.' + (projectId ?? 'local')

export function forgetStudio(projectId: string): void {
  try {
    localStorage.removeItem(studioKey(projectId))
  } catch {
    // Sem armazenamento local, não há o que apagar
  }
}
