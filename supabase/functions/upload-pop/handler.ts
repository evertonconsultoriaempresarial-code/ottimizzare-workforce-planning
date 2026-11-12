// upload-pop — lógica da Edge Function (docs/FUNCTIONS.md, PRS RS-09).
// Recebe o arquivo do POP de um setor, salva no bucket privado "pops" em
// <company_id>/<sector_id>/<arquivo> e cria a linha em pops.
//
// Todas as operações rodam com o JWT de quem chamou (não com service role):
// o RLS de sectors/pops e as policies do bucket valem em cada passo.

import { corsHeaders, fail, json } from '../_shared/http.ts'

export const MAX_FILE_BYTES = 50 * 1024 * 1024 // igual ao file_size_limit do bucket pops
export const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx'] as const
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Sector = { id: string; company_id: string }
export type Pop = { id: string; title: string; sector_id: string; storage_path: string; created_at: string }

export interface Deps {
  /** Valida o JWT do chamador. null = token inválido. */
  getCaller(authorization: string): Promise<{ userId: string } | null>
  /** Busca o setor com o RLS do chamador: null se não existe ou não é acessível. */
  findSector(authorization: string, sectorId: string): Promise<Sector | null>
  uploadObject(authorization: string, path: string, data: Uint8Array, contentType: string): Promise<void>
  removeObject(authorization: string, path: string): Promise<void>
  insertPop(authorization: string, row: { company_id: string; sector_id: string; title: string; storage_path: string }): Promise<Pop>
  /** Prefixo aleatório do nome do arquivo (injetável para testes). */
  randomId?(): string
  log?(message: string, error?: unknown): void
}

type Upload = { sectorId: string; title: string; fileName: string; contentType: string; data: Uint8Array }

/** Nome seguro para chave do Storage: sem acentos/espaços, extensão preservada. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : ''
  const stem = (dot > 0 ? base.slice(0, dot) : base)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'pop'
  return ext ? `${stem}.${ext}` : stem
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function decodeBase64(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64.replace(/^data:[^,]*,/, ''))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

/** Lê multipart/form-data (sector_id, title, file) ou JSON com file_base64. */
async function readUpload(req: Request): Promise<Upload | { error: Response }> {
  const type = req.headers.get('Content-Type') ?? ''
  const bad = (m: string, fields?: Record<string, string>) => ({ error: fail(400, 'invalid_input', m, fields ? { fields } : {}) })

  if (type.includes('multipart/form-data')) {
    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return bad('Formulário de upload inválido')
    }
    const file = form.get('file')
    if (!file || typeof file === 'string') return bad('Selecione o arquivo do POP', { file: 'Selecione o arquivo do POP' })
    return {
      sectorId: String(form.get('sector_id') ?? ''),
      title: String(form.get('title') ?? ''),
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      data: new Uint8Array(await file.arrayBuffer()),
    }
  }

  if (type.includes('application/json')) {
    let b: Record<string, unknown>
    try {
      b = (await req.json()) as Record<string, unknown>
    } catch {
      return { error: fail(400, 'invalid_json', 'Corpo da requisição inválido') }
    }
    const data = typeof b.file_base64 === 'string' ? decodeBase64(b.file_base64) : null
    if (!data || data.length === 0) return bad('Arquivo ausente ou inválido', { file: 'Arquivo ausente ou inválido' })
    return {
      sectorId: String(b.sector_id ?? ''),
      title: String(b.title ?? ''),
      fileName: String(b.file_name ?? ''),
      contentType: String(b.content_type ?? 'application/octet-stream'),
      data,
    }
  }

  return { error: fail(415, 'unsupported_media_type', 'Envie multipart/form-data ou JSON') }
}

export function createHandler(deps: Deps) {
  const log = deps.log ?? (() => {})
  const randomId = deps.randomId ?? (() => crypto.randomUUID().slice(0, 8))

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
    if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST')

    // 1. Autenticação
    const authorization = req.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) return fail(401, 'unauthorized', 'Faça login para continuar')
    const caller = await deps.getCaller(authorization)
    if (!caller) return fail(401, 'unauthorized', 'Sessão inválida ou expirada')

    // 2. Tamanho antes de ler o corpo (base64 ocupa ~4/3 do arquivo)
    const length = Number(req.headers.get('Content-Length') ?? 0)
    if (length > Math.ceil(MAX_FILE_BYTES * 1.4) + 64 * 1024) return tooLarge()

    // 3. Leitura e validação
    const upload = await readUpload(req)
    if ('error' in upload) return upload.error
    const fields: Record<string, string> = {}
    const title = upload.title.trim()
    if (!title) fields.title = 'Informe o título do POP'
    else if (title.length > 200) fields.title = 'Título muito longo (máx. 200 caracteres)'
    if (!UUID_RE.test(upload.sectorId)) fields.sector_id = 'Selecione o setor'
    const ext = extensionOf(upload.fileName)
    if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number]))
      fields.file = `Tipo de arquivo não permitido. Use: ${ALLOWED_EXTENSIONS.join(', ').toUpperCase()}`
    else if (upload.data.length === 0) fields.file = 'O arquivo está vazio'
    if (Object.keys(fields).length) return fail(400, 'invalid_input', 'Verifique os campos destacados', { fields })
    if (upload.data.length > MAX_FILE_BYTES) return tooLarge()

    // 4. O setor precisa ser visível ao chamador (própria empresa ou Master).
    //    Setor de outra empresa responde igual a inexistente (não vaza existência).
    let sector: Sector | null
    try {
      sector = await deps.findSector(authorization, upload.sectorId)
    } catch (e) {
      log('findSector falhou', e)
      return fail(500, 'sector_lookup_failed', 'Não foi possível validar o setor')
    }
    if (!sector) return fail(404, 'sector_not_found', 'Setor não encontrado')

    // 5. Storage: <company_id>/<sector_id>/<prefixo>-<nome>
    const storagePath = `${sector.company_id}/${sector.id}/${randomId()}-${safeFileName(upload.fileName)}`
    try {
      await deps.uploadObject(authorization, storagePath, upload.data, upload.contentType)
    } catch (e) {
      log('uploadObject falhou', e)
      return fail(502, 'upload_failed', 'Falha no upload do arquivo')
    }

    // 6. Linha em pops (compensa removendo o arquivo)
    try {
      const pop = await deps.insertPop(authorization, {
        company_id: sector.company_id,
        sector_id: sector.id,
        title,
        storage_path: storagePath,
      })
      return json(201, { pop })
    } catch (e) {
      log('insertPop falhou', e)
      try {
        await deps.removeObject(authorization, storagePath)
      } catch (e2) {
        log('compensação falhou — arquivo órfão no Storage: ' + storagePath, e2)
      }
      return fail(500, 'pop_failed', 'Falha ao registrar o POP')
    }
  }
}

const tooLarge = () =>
  fail(413, 'file_too_large', `Arquivo acima do tamanho permitido (máx. ${MAX_FILE_BYTES / 1024 / 1024} MB)`)
