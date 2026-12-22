export interface AiQuestion {
  /** Obrigatório no modo 'chat' */
  projectId: string | null
  /** 'sql' pede só uma consulta, usando as tabelas da conexão */
  mode: 'chat' | 'sql'
  text: string
  connectionId?: string
  history: { question: string; answer: string }[]
}

export interface AiAnswer {
  text: string
}
