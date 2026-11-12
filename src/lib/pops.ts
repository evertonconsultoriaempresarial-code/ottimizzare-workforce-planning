import { publicEnv } from './env'
import { requireSupabase } from './supabase'

// Espelham supabase/functions/upload-pop/handler.ts (validação prévia no cliente, PRS)
export const MAX_FILE_BYTES = 50 * 1024 * 1024
export const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx']
export const ACCEPT_ATTR = ALLOWED_EXTENSIONS.map((e) => '.' + e).join(',')

export type Sector = { id: string; name: string; company_id: string; label: string }
export type Pop = { id: string; title: string; sector_id: string; storage_path: string; created_at: string }

/** Setores visíveis (RLS). Para o Master, o rótulo inclui a empresa. */
export async function listSectors(isMaster: boolean): Promise<Sector[]> {
  const supabase = requireSupabase()
  const { data, error } = await supabase.from('sectors').select('id, name, company_id').order('name')
  if (error) throw error
  let companyName = new Map<string, string>()
  if (isMaster && data.length) {
    const res = await supabase.from('companies').select('id, name')
    if (res.error) throw res.error
    companyName = new Map(res.data.map((c) => [c.id, c.name]))
  }
  return data
    .map((s) => ({ ...s, label: isMaster ? `${companyName.get(s.company_id) ?? '—'} · ${s.name}` : s.name }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
}

export async function listPops(): Promise<Pop[]> {
  const { data, error } = await requireSupabase()
    .from('pops')
    .select('id, title, sector_id, storage_path, created_at')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

/** Nome do arquivo exibido: último trecho do caminho, sem o prefixo aleatório. */
export function displayFileName(storagePath: string): string {
  return (storagePath.split('/').pop() ?? '').replace(/^[0-9a-f]{8}-/, '')
}

export function fileProblem(file: File): string | null {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : ''
  if (!ALLOWED_EXTENSIONS.includes(ext)) return `Tipo de arquivo não permitido. Use: ${ALLOWED_EXTENSIONS.join(', ').toUpperCase()}`
  if (file.size === 0) return 'O arquivo está vazio'
  if (file.size > MAX_FILE_BYTES) return `Arquivo acima do tamanho permitido (máx. ${MAX_FILE_BYTES / 1024 / 1024} MB)`
  return null
}

export type UploadResult = { ok: true; pop: Pop } | { ok: false; message: string; fields?: Record<string, string> }

/**
 * Envia para a Edge Function upload-pop. Usa XMLHttpRequest (e não
 * functions.invoke/fetch) para ter progresso real do upload.
 */
export async function uploadPop(
  input: { sectorId: string; title: string; file: File },
  onProgress: (fraction: number) => void,
): Promise<UploadResult> {
  const { data } = await requireSupabase().auth.getSession()
  const token = data.session?.access_token
  if (!token) return { ok: false, message: 'Sessão expirada. Entre novamente.' }

  const form = new FormData()
  form.set('sector_id', input.sectorId)
  form.set('title', input.title)
  form.set('file', input.file)

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${publicEnv.supabaseUrl}/functions/v1/upload-pop`)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('apikey', publicEnv.supabaseAnonKey)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => {
      let body: { pop?: Pop; message?: string; fields?: Record<string, string> } = {}
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        /* resposta não-JSON */
      }
      if (xhr.status === 201 && body.pop) resolve({ ok: true, pop: body.pop })
      else if (xhr.status === 413) resolve({ ok: false, message: body.message ?? 'Arquivo acima do tamanho permitido' })
      else resolve({ ok: false, message: body.message ?? 'Falha no upload do arquivo', fields: body.fields })
    }
    xhr.onerror = () => resolve({ ok: false, message: 'Falha no upload do arquivo — verifique sua conexão' })
    xhr.send(form)
  })
}

/** Link temporário (60 s) para baixar o arquivo do bucket privado. */
export async function downloadUrl(pop: Pop): Promise<string> {
  const { data, error } = await requireSupabase()
    .storage.from('pops')
    .createSignedUrl(pop.storage_path, 60, { download: displayFileName(pop.storage_path) })
  if (error || !data) throw error ?? new Error('sem URL')
  return data.signedUrl
}

/**
 * Exclui o registro e depois o arquivo. Se a remoção do arquivo falhar, sobra
 * só um arquivo sem registro (invisível no app) — nunca um registro sem arquivo.
 */
export async function deletePop(pop: Pop): Promise<void> {
  const supabase = requireSupabase()
  const { error } = await supabase.from('pops').delete().eq('id', pop.id)
  if (error) throw error
  const { error: storageError } = await supabase.storage.from('pops').remove([pop.storage_path])
  if (storageError) console.warn('POP excluído, mas o arquivo ficou no Storage:', pop.storage_path, storageError)
}
