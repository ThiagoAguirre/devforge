import type { AgentId } from './types'

export interface AiQuestion {
  projectId: string
  agent: AgentId
  /** 'sql' pede só uma consulta, usando as tabelas da conexão */
  mode: 'chat' | 'sql'
  text: string
  connectionId?: string
  history: { question: string; answer: string }[]
}

export interface AiAnswer {
  text: string
}
