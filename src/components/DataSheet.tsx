import { useEffect, useRef, useState } from 'react'
import { errorText, useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { CodedError } from '../lib/errors'
import { jobKey, readSpreadsheet, type Field, type SheetImport } from '../lib/importSheet'
import {
  ALL_KEYS,
  EXTENDED_BACKUP_KEYS,
  CALENDAR_KEY,
  CRITERIA_KEY,
  DISCOVER_PREFS_KEY,
  EVENTS_KEY,
  FEEDBACK_KEY,
  LEADS_KEY,
  MARKET_KEY,
  OPPORTUNITIES_KEY,
  parseJobs,
  PROFILE_KEY,
  readKey,
  STORAGE_KEY,
  STRATEGY_KEY,
  removeKey,
  writeKey,
} from '../lib/storage'
import { flushCloud } from '../cloud/sync'
import { CloudSection } from './CloudSection'
import { MarketSection } from './MarketSection'
import { AiModeBadge } from './ui/AiModeBadge'
import { useAssistant } from '../assistant/context'
import { CalendarSection } from './CalendarSection'
import { MARKETS } from '../lib/markets'
import { useMarket } from '../market/context'
import { STAGE_META } from '../lib/stages'
import type { Job, JobInput } from '../types/job'
import { Spinner } from './ui/Button'
import { Icon, type IconName } from './ui/Icon'
import { Segmented } from './ui/Segmented'
import { Group, NavButton, Sheet } from './ui/Sheet'
import { StageDot } from './ui/StageDot'

interface DataSheetProps {
  jobs: Job[]
  onImport: (rows: JobInput[]) => void
  onClose: () => void
  onOpenAssistant?: () => void
  /** Open scrolled to this part, e.g. 'cloud' from the empty-device prompt. */
  focus?: 'cloud'
}

const BACKUP_APP = 'ym-job-board'

function ActionRow({ icon, label, detail, onClick, danger }: { icon: IconName; label: string; detail: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3.5 border-b border-black/[0.06] px-4 py-2.5 text-left transition-colors last:border-0 hover:bg-black/[0.025]"
    >
      <span className={`grid size-8 shrink-0 place-items-center rounded-[9px] ${danger ? 'bg-[#fbefee] text-[#d70015]' : 'bg-[#f5f5f7] text-ink-2'}`}>
        <Icon name={icon} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[14px] ${danger ? 'text-[#d70015]' : 'text-ink'}`}>{label}</span>
        <span className="block text-[12px] text-ink-3">{detail}</span>
      </span>
    </button>
  )
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  URL.revokeObjectURL(url)
}

export function DataSheet({ jobs, onImport, onClose, onOpenAssistant, focus }: DataSheetProps) {
  useEffect(() => {
    if (focus === 'cloud') setTimeout(() => document.getElementById('cloud-sync')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250)
  }, [focus])
  const assistant = useAssistant()
  const { t, lang, setLang } = useI18n()
  const { market } = useMarket()
  const sheetRef = useRef<HTMLInputElement>(null)
  const jsonRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<SheetImport | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)

  // Duplicates are checked across every country.
  const existing = new Set(jobs.map(jobKey))
  const fresh = preview ? preview.rows.filter((r) => !existing.has(jobKey(r))) : []

  const pickSheet = async (file: File) => {
    setBusy(true)
    setError('')
    try {
      setPreview(await readSpreadsheet(file, market, t('source.imported')))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const exportBackup = () => {
    const backup = {
      app: BACKUP_APP,
      version: 2,
      exportedAt: new Date().toISOString(),
      jobs: readKey(STORAGE_KEY) ?? [],
      profile: readKey(PROFILE_KEY) ?? null,
      leads: readKey(LEADS_KEY) ?? [],
      market: readKey(MARKET_KEY) ?? null,
      events: readKey(EVENTS_KEY) ?? [],
      opportunities: readKey(OPPORTUNITIES_KEY) ?? null,
      searchStrategy: readKey(STRATEGY_KEY) ?? null,
      searchFeedback: readKey(FEEDBACK_KEY) ?? [],
      discoverPrefs: readKey(DISCOVER_PREFS_KEY) ?? null,
      calendar: readKey(CALENDAR_KEY) ?? null,
      criteria: readKey(CRITERIA_KEY) ?? '',
      // v2: Career Brain, Goals and Interview data, by storage key (only keys that exist).
      data: Object.fromEntries(EXTENDED_BACKUP_KEYS.flatMap((k) => (readKey(k) === undefined ? [] : [[k, readKey(k)]]))),
    }
    download(`ym-job-board-${backup.exportedAt.slice(0, 10)}.json`, JSON.stringify(backup, null, 2), 'application/json')
  }

  const restoreBackup = async (file: File) => {
    setError('')
    try {
      const data = JSON.parse(await file.text())
      // Accept a full backup, or a bare array of jobs.
      const backup = Array.isArray(data) ? { app: BACKUP_APP, jobs: data } : data
      if (backup?.app !== BACKUP_APP) throw new CodedError('not_backup')
      const restored = parseJobs(backup.jobs)
      if (!confirm(t('data.restoreConfirm', { n: restored.length }))) return
      writeKey(STORAGE_KEY, restored)
      if (backup.profile) writeKey(PROFILE_KEY, backup.profile)
      if (Array.isArray(backup.leads)) writeKey(LEADS_KEY, backup.leads)
      if (backup.market && typeof backup.market === 'object') writeKey(MARKET_KEY, backup.market)
      if (Array.isArray(backup.events)) writeKey(EVENTS_KEY, backup.events)
      if (Array.isArray(backup.opportunities)) writeKey(OPPORTUNITIES_KEY, backup.opportunities)
      if (backup.searchStrategy && typeof backup.searchStrategy === 'object') writeKey(STRATEGY_KEY, backup.searchStrategy)
      if (Array.isArray(backup.searchFeedback)) writeKey(FEEDBACK_KEY, backup.searchFeedback)
      if (backup.discoverPrefs && typeof backup.discoverPrefs === 'object') writeKey(DISCOVER_PREFS_KEY, backup.discoverPrefs)
      if (backup.calendar && typeof backup.calendar === 'object') writeKey(CALENDAR_KEY, backup.calendar)
      if (backup.criteria !== undefined) writeKey(CRITERIA_KEY, backup.criteria)
      // v2 sections; v1 backups have none, and absent keys leave current data untouched.
      const extended = backup.data && typeof backup.data === 'object' ? (backup.data as Record<string, unknown>) : {}
      for (const k of EXTENDED_BACKUP_KEYS) if (extended[k] !== undefined && extended[k] !== null) writeKey(k, extended[k])
      void flushCloud().finally(() => location.reload())
    } catch (e) {
      setError(e instanceof SyntaxError ? t('err.not_json') : errorText(e, t))
    }
  }

  const clearAll = () => {
    if (!confirmClear) return setConfirmClear(true)
    ALL_KEYS.forEach((k) => removeKey(k))
    // With cloud sync on, the removal is uploaded too, so other devices are cleared as well.
    void flushCloud().finally(() => location.reload())
  }

  if (preview) {
    const mapped = Object.entries(preview.mapping) as Array<[Field, string]>
    return (
      <Sheet
        onClose={onClose}
        labelledBy="import-title"
        nav={[
          <NavButton key="l" onClick={() => setPreview(null)}>{t('import.back')}</NavButton>,
          <h2 key="c" id="import-title" className="text-[15px] font-semibold text-ink">
            {t('import.title')}
          </h2>,
          <NavButton key="r"
            strong
            disabled={!fresh.length}
            onClick={() => {
              onImport(fresh)
              onClose()
            }}
          >
            {fresh.length ? t('import.import', { n: fresh.length }) : t('paste.import')}
          </NavButton>,
        ]}
      >
        <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
          <p className="px-1 text-[13px] leading-relaxed text-ink-2">
            <b className="font-medium text-ink">{preview.fileName}</b> → {MARKETS[market].label[lang]} · {t('import.sheet', { name: preview.sheetName })} ·{' '}
            {t('import.rows', { n: preview.rows.length })}
            {preview.rows.length - fresh.length > 0 && <> · {t('import.dupes', { n: preview.rows.length - fresh.length })}</>}
            {preview.skipped > 0 && <> · {t('import.ignored', { n: preview.skipped })}</>}
          </p>
          <Group title={t('import.columns')}>
            {mapped.map(([field, header]) => (
              <div key={field} className="flex min-h-10 items-center justify-between border-b border-black/[0.06] px-4 text-[13px] last:border-0">
                <span className="text-ink">{t(`field.${field}` as MessageKey)}</span>
                <span className="text-ink-3">{header}</span>
              </div>
            ))}
          </Group>
          <Group title={t('import.firstN', { k: Math.min(fresh.length, 6), n: fresh.length })}>
            {fresh.slice(0, 6).map((r, i) => (
              <div key={i} className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4 py-2 last:border-0">
                <StageDot stage={r.status} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-ink">{r.company}</p>
                  <p className="truncate text-[12px] text-ink-3">{[r.role, r.location].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="text-[12px] text-ink-3">{STAGE_META[r.status].label[lang]}</span>
              </div>
            ))}
            {!fresh.length && <p className="px-4 py-4 text-[13px] text-ink-3">{t('import.nothing')}</p>}
          </Group>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="data-title"
      nav={[
        <span key="l" />,
        <h2 key="c" id="data-title" className="text-[15px] font-semibold text-ink">
          {t('data.title')}
        </h2>,
        <NavButton key="r" strong onClick={onClose}>
          {t('modal.done')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <input
          ref={sheetRef}
          type="file"
          accept=".xlsx,.xls,.csv,.tsv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void pickSheet(f)
            e.target.value = ''
          }}
        />
        <input
          ref={jsonRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void restoreBackup(f)
            e.target.value = ''
          }}
        />
        <Group title={t('data.language')} footer={t('data.languageFooter')}>
          <div className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="flex items-center gap-3.5 text-[14px] text-ink">
              <span className="grid size-8 place-items-center rounded-[9px] bg-[#f5f5f7] text-ink-2">
                <Icon name="globe" className="size-4" />
              </span>
              {t('data.language')}
            </span>
            <Segmented
              label={t('data.language')}
              size="sm"
              value={lang}
              onChange={setLang}
              options={[
                { value: 'zh', label: '中文' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>
        </Group>
        <div id="cloud-sync" className="scroll-mt-4">
          <CloudSection />
        </div>
        <Group title={t('ai.title')} footer={t('d.ai.demoHint')}>
          <div className="px-4 py-3">
            <AiModeBadge className="text-[13.5px] text-ink" />
          </div>
        </Group>
        {onOpenAssistant && (
          <Group title={t('aa.title')} footer={t('aa.settingsHint')}>
            <ActionRow icon="clipboard" label={t('aa.open')} detail={`${assistant.extension ? t('aa.installed', { v: assistant.extension.version }) : t('aa.notDetected')} · ${t(`aa.status.${assistant.status}` as MessageKey)}`} onClick={onOpenAssistant} />
          </Group>
        )}
        <MarketSection />
        <CalendarSection />
        <Group title={t('data.import')} footer={t('data.importFooter')}>
          <ActionRow icon="upload" label={t('data.importSheet')} detail=".xlsx, .xls, .csv" onClick={() => sheetRef.current?.click()} />
        </Group>
        {busy && (
          <p className="flex items-center gap-2 px-1 text-[13px] text-ink-2">
            <Spinner className="text-ink-3" /> {t('data.reading')}
          </p>
        )}
        {error && <p className="px-1 text-[13px] text-[#a2524b]">{error}</p>}
        <Group title={t('data.backup')} footer={t('data.backupFooter')}>
          <ActionRow
            icon="download"
            label={t('data.export')}
            detail={jobs.length === 1 ? t('data.applicationsOne') : t('data.applications', { n: jobs.length })}
            onClick={exportBackup}
          />
          <ActionRow icon="database" label={t('data.restore')} detail={t('data.restoreDetail')} onClick={() => jsonRef.current?.click()} />
        </Group>
        <Group>
          <ActionRow
            icon="trash"
            danger
            label={confirmClear ? t('data.clearConfirm') : t('data.clear')}
            detail={t('data.clearDetail')}
            onClick={clearAll}
          />
        </Group>
      </div>
    </Sheet>
  )
}
