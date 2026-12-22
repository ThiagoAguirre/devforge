export interface RedisEndpoint {
  host: string
  port: number
  tls: boolean
  user: string
  password: string
  db: number
}
export type RedisProfile = Omit<RedisEndpoint, 'password'> & { name: string }
export interface KeyPage {
  cursor: string
  keys: string[]
  omitted: number
}
export interface KeyInfo {
  type: string
  ttl: number
  preview: string | null
  truncated: boolean
}
