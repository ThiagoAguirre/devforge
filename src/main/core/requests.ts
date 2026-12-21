import { UserError } from './errors'

/** Pedidos demorados que a tela pode cancelar. */
export class Requests {
  private readonly active = new Map<string, AbortController>()

  async run<T>(id: string, action: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController()
    this.active.set(id, controller)
    try {
      return await action(controller.signal)
    } catch (error) {
      if (controller.signal.aborted) throw new UserError('Cancelado.')
      throw error
    } finally {
      this.active.delete(id)
    }
  }

  cancel(id: string): void {
    this.active.get(id)?.abort()
  }

  cancelAll(): void {
    for (const controller of this.active.values()) controller.abort()
  }
}
