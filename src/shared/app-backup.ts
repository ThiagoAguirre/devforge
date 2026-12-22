/** Quanto de cada coisa há no arquivo, e quanto disso já existe aqui. */
export interface BackupCount {
  total: number
  existing: number
}

export interface BackupSummary {
  projects: BackupCount
  connections: BackupCount
  diagrams: BackupCount
  favorites: BackupCount
  requests: BackupCount
  /** Conexões cuja senha está no arquivo */
  passwords: number
  /** Projetos cuja pasta não existe neste computador */
  missingFolders: string[]
}

export interface ChosenBackup {
  file: string
  /** Protegido por senha: só abre com ela */
  sealed: boolean
  createdAt: string
}

export const MIN_BACKUP_PASSWORD = 8
