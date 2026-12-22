import {
  HTTP_BODIES,
  HTTP_METHODS,
  type HttpMethod,
  type HttpPair,
  type HttpRequest
} from '../../../shared/http'

type CurlFields = Pick<HttpRequest, 'method' | 'url' | 'headers' | 'bodyType' | 'body'>

/** Separa como o terminal faria: aspas simples, duplas, $'…', escapes e quebras com barra. */
function words(command: string): string[] {
  const found: string[] = []
  let word: string | null = null
  const text = command.replace(/[\\^]\r?\n/g, ' ')
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const ansi = char === '$' && text[i + 1] === "'"
    if (char === "'" || char === '"' || ansi) {
      if (ansi) i++
      word ??= ''
      const quote = text[i]
      for (i++; i < text.length && text[i] !== quote; i++) {
        const escaped = text[i] === '\\' && (quote === '"' ? /["\\$`]/ : ansi ? /./ : null)
        if (escaped && escaped.test(text[i + 1] ?? '')) {
          i++
          const special = ansi ? { n: '\n', t: '\t', r: '\r' }[text[i]] : undefined
          word += special ?? text[i]
        } else word += text[i]
      }
    } else if (/\s/.test(char)) {
      if (word !== null) found.push(word)
      word = null
    } else {
      if (char === '\\' && i + 1 < text.length) i++
      word = (word ?? '') + text[i]
    }
  }
  if (word !== null) found.push(word)
  return found
}

const DATA = ['-d', '--data', '--data-raw', '--data-ascii', '--data-binary', '--json']
/** Opções com valor que não mudam a requisição daqui */
const IGNORED = ['-o', '--output', '-w', '--write-out', '-m', '--max-time', '--connect-timeout']

/** Lê um comando curl, como o que o navegador copia. null se não for um. */
export function parseCurl(command: string): CurlFields | null {
  const list = words(command.trim())
  if (!/^curl(\.exe)?$/.test(list[0] ?? '')) return null
  let method: string | null = null
  let url = ''
  const headers: HttpPair[] = []
  const data: string[] = []
  let json = false

  for (let i = 1; i < list.length; i++) {
    let option = list[i]
    let inline: string | null = null
    const joined = /^(--[\w-]+)=(.*)$/s.exec(option) ?? /^(-[XHdub])(.+)$/s.exec(option)
    if (joined) [, option, inline] = joined
    const value = (): string => inline ?? list[++i] ?? ''

    if (option === '-X' || option === '--request') method = value().toUpperCase()
    else if (option === '-H' || option === '--header') {
      const [name, ...rest] = value().split(':')
      headers.push({ name: name.trim(), value: rest.join(':').trim() })
    } else if (DATA.includes(option)) {
      json ||= option === '--json'
      data.push(value())
    } else if (option === '-u' || option === '--user') {
      const bytes = new TextEncoder().encode(value())
      headers.push({ name: 'Authorization', value: `Basic ${btoa(String.fromCharCode(...bytes))}` })
    } else if (option === '-b' || option === '--cookie') {
      headers.push({ name: 'Cookie', value: value() })
    } else if (option === '-A' || option === '--user-agent') {
      headers.push({ name: 'User-Agent', value: value() })
    } else if (option === '-I' || option === '--head') method ??= 'HEAD'
    else if (option === '--url') url = value()
    else if (IGNORED.includes(option)) value()
    else if (!option.startsWith('-')) url ||= option
  }

  const body = data.join('&')
  const type = headers.find((header) => header.name.toLowerCase() === 'content-type')?.value ?? ''
  const known = HTTP_METHODS.find((item) => item === method)
  return {
    method: known ?? (data.length > 0 ? 'POST' : 'GET'),
    url,
    headers,
    bodyType:
      data.length === 0
        ? 'none'
        : json || /json/i.test(type)
          ? 'json'
          : !type || /urlencoded/i.test(type)
            ? 'form'
            : 'text',
    body
  }
}

const quote = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`

const withoutBody: HttpMethod[] = ['GET', 'HEAD']

/** O comando equivalente, para colar em um terminal ou mandar para alguém. */
export function toCurl(request: CurlFields): string {
  const { method, url, bodyType, body } = request
  const hasBody = bodyType !== 'none' && !withoutBody.includes(method)
  const headers = request.headers.filter((header) => header.name.trim())
  const type = HTTP_BODIES.find((item) => item.id === bodyType)?.type
  if (hasBody && type && !headers.some((item) => item.name.toLowerCase() === 'content-type')) {
    headers.push({ name: 'Content-Type', value: type })
  }
  return [
    `curl ${method === 'HEAD' ? '--head' : `-X ${method}`} ${quote(url)}`,
    ...headers.map(({ name, value }) => `-H ${quote(`${name}: ${value}`)}`),
    ...(hasBody ? [`--data-raw ${quote(body)}`] : [])
  ].join(' \\\n  ')
}
