// Spreadsheet import (Excel, CSV, Feishu/Lark exports). Column headers are
// matched against English and Chinese aliases; statuses are mapped to stages.
import type { JobInput, StageId } from '../types/job'
import { CodedError } from './errors'
import { normalizeUrl } from './format'
import type { Market } from './markets'

export type Field = 'company' | 'role' | 'location' | 'salary' | 'link' | 'status' | 'appliedDate' | 'notes' | 'jd' | 'source'

const ALIASES: Record<Field, string[]> = {
  company: ['company', 'company name', 'employer', 'organization', '公司', '公司名称', '企业', '企业名称', '单位'],
  role: ['role', 'position', 'title', 'job title', 'job', '岗位', '职位', '岗位名称', '职位名称', '投递岗位'],
  location: ['location', 'city', 'office', '地点', '城市', '工作地点', '工作城市', 'base', 'base地'],
  salary: ['salary', 'compensation', 'pay', '薪资', '薪酬', '工资', '待遇', '薪资范围'],
  link: ['link', 'url', 'jd link', 'job link', 'posting', '链接', '投递链接', '网申链接', '岗位链接', '官网', 'jd链接'],
  status: ['status', 'stage', 'progress', '状态', '进度', '当前状态', '投递状态', '当前进度'],
  appliedDate: ['applied date', 'date applied', 'applied', 'date', '投递日期', '投递时间', '申请日期', '日期'],
  notes: ['notes', 'note', 'remarks', 'comments', '备注', '说明'],
  jd: ['job description', 'description', 'requirements', 'jd', '岗位描述', '职位描述', '岗位要求', '任职要求', '岗位职责'],
  source: ['source', 'channel', '来源', '渠道', '投递渠道'],
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_\-:：/()（）*]/g, '')

function mapHeaders(headers: string[]): Partial<Record<Field, number>> {
  const map: Partial<Record<Field, number>> = {}
  const used = new Set<number>()
  const normalized = headers.map((h) => norm(String(h ?? '')))
  // Pass 1: exact alias matches. Pass 2: header contains an alias.
  for (const exact of [true, false]) {
    for (const field of Object.keys(ALIASES) as Field[]) {
      if (map[field] !== undefined) continue
      for (const alias of ALIASES[field].map(norm)) {
        const i = normalized.findIndex((h, idx) => !used.has(idx) && h && (exact ? h === alias : h.includes(alias)))
        if (i >= 0) {
          map[field] = i
          used.add(i)
          break
        }
      }
    }
  }
  return map
}

const STATUS_WORDS: Array<[StageId, string[]]> = [
  ['rejected', ['reject', 'declin', 'not selected', 'unsuccessful', '挂', '拒', '未通过', '淘汰', '感谢信', '凉']],
  ['offer', ['offer', '录用', '意向书', '签约', '已接受']],
  ['interviewing', ['interview', 'onsite', 'phone screen', '面试', '一面', '二面', '三面', '终面', 'hr面']],
  ['oa', ['assessment', 'online test', 'coding test', 'hackerrank', 'codesignal', '笔试', '测评', '测试', '机试']],
  ['applied', ['applied', 'submitted', 'in review', 'screening', '已投', '已申请', '简历筛选', '筛选', '投递成功', '审核']],
  ['wishlist', ['wish', 'to apply', 'saved', 'planned', 'interested', '待投', '未投', '想投', '准备']],
]

export function mapStatus(value: string): StageId | null {
  const v = value.trim().toLowerCase()
  if (!v) return null
  if (v === 'oa' || v.startsWith('oa ')) return 'oa'
  for (const [stage, words] of STATUS_WORDS) if (words.some((w) => v.includes(w))) return stage
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')

function toISODate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    // Excel serial date.
    const d = new Date(Math.round((value - 25569) * 86_400_000))
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const m = /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/.exec(String(value ?? ''))
  return m ? `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}` : ''
}

export interface SheetImport {
  fileName: string
  sheetName: string
  /** Which spreadsheet header fed each field. */
  mapping: Partial<Record<Field, string>>
  rows: JobInput[]
  skipped: number
}

export async function readSpreadsheet(file: File, market: Market, defaultSource = 'Imported'): Promise<SheetImport> {
  const XLSX = await import('xlsx')
  const isText = /\.(csv|tsv|txt)$/i.test(file.name)
  const workbook = isText
    ? XLSX.read(await file.text(), { type: 'string', cellDates: true })
    : XLSX.read(await file.arrayBuffer(), { cellDates: true })

  for (const sheetName of workbook.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: '', raw: true })
    // The header row is whichever of the top ten rows matches the most known
    // columns (so a title row like "岗位追踪表" above it is skipped).
    let best: { h: number; headers: string[]; map: Partial<Record<Field, number>>; score: number } | null = null
    for (let h = 0; h < Math.min(grid.length, 10); h++) {
      const headers = grid[h].map((c) => String(c ?? '').trim())
      const map = mapHeaders(headers)
      const score = Object.keys(map).length
      if ((map.company !== undefined || map.role !== undefined) && (!best || score > best.score)) best = { h, headers, map, score }
    }
    if (best) {
      const { h, headers, map } = best

      const cell = (row: unknown[], f: Field) => (map[f] === undefined ? '' : row[map[f]!])
      const text = (row: unknown[], f: Field) => String(cell(row, f) ?? '').trim()
      const rows: JobInput[] = []
      let skipped = 0
      for (const row of grid.slice(h + 1)) {
        const company = text(row, 'company')
        const role = text(row, 'role')
        if (!company && !role) {
          if (row.some((c) => String(c ?? '').trim())) skipped++
          continue
        }
        const status = mapStatus(text(row, 'status')) ?? (toISODate(cell(row, 'appliedDate')) ? 'applied' : 'wishlist')
        rows.push({
          company: company || '—',
          role: role || '—',
          location: text(row, 'location'),
          salary: text(row, 'salary'),
          link: normalizeUrl(text(row, 'link')),
          status,
          appliedDate: toISODate(cell(row, 'appliedDate')),
          notes: text(row, 'notes'),
          jd: text(row, 'jd'),
          source: text(row, 'source') || defaultSource,
          analysis: null,
          market,
        })
      }
      const mapping = Object.fromEntries(Object.entries(map).map(([f, i]) => [f, headers[i]])) as SheetImport['mapping']
      return { fileName: file.name, sheetName, mapping, rows, skipped }
    }
  }
  throw new CodedError('no_header')
}

/** Stable key for de-duplicating jobs and leads. */
export const jobKey = (j: { company: string; role: string }) => `${norm(j.company)}|${norm(j.role)}`
