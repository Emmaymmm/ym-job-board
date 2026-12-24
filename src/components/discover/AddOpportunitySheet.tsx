import { useState, type ReactNode } from 'react'
import { useI18n } from '../../i18n/context'
import { cn } from '../../lib/format'
import { MARKET_IDS, MARKETS, type Market } from '../../lib/markets'
import { findDuplicate, inferSource, newOpportunity, type Opportunity, type OpportunityDraft } from '../../lib/opportunities'
import { SOURCE_KINDS, type SourceKind } from '../../lib/schemas'
import { Icon } from '../ui/Icon'
import { Segmented } from '../ui/Segmented'
import { Group, NavButton, Sheet } from '../ui/Sheet'
import { kindLabel } from './labels'

export type AddMode = 'paste' | 'link' | 'manual'

interface AddOpportunitySheetProps {
  initialMode: AddMode
  market: Market
  existing: Opportunity[]
  onAdd: (opp: Opportunity) => void
  onViewExisting: (id: string) => void
  onClose: () => void
}

const CITY = /(上海|北京|深圳|杭州|广州|成都|南京|苏州|武汉|西安|Shanghai|Beijing|Shenzhen|Hangzhou|Guangzhou|Kuala Lumpur|Petaling Jaya|Cyberjaya|Penang|Johor Bahru|Singapore|新加坡|Remote|远程)/i
const SALARY = /(\d+(?:\.\d+)?\s*[-–~至]\s*\d+(?:\.\d+)?\s*[kK万](?:\s*[·x×]\s*\d+\s*薪)?|RM\s?[\d,]+(?:\s*[-–]\s*(?:RM\s?)?[\d,]+)?|MYR\s?[\d,]+(?:\s*[-–]\s*[\d,]+)?|(?:SGD|S\$)\s?[\d,]+(?:\s*[-–]\s*(?:SGD|S\$)?\s?[\d,]+)?)/
/** Menu text that comes along when a whole career page is copied. */
const NAV = /^(?:\*\s*)?\[?(?:careers?|home|jobs?|job details?|early careers.*|apply(?: now)?|login|sign in|menu|search|share|back)\]?(?:\(.*\))?$/i

/** Best-effort guesses from pasted text; the user confirms every field. */
function guessFromJd(jd: string, fallbackMarket: Market): Partial<OpportunityDraft> {
  const lines = jd.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !NAV.test(l))
  const labelled = (re: RegExp) => lines.map((l) => l.match(re)?.[1]?.trim()).find(Boolean) ?? ''
  const title = labelled(/^(?:job title|title|position|职位(?:名称)?|岗位(?:名称)?)\s*[:：]\s*(.+)$/i) || (lines[0] && lines[0].length <= 60 ? lines[0] : '')
  const company = labelled(/^(?:company|公司(?:名称)?|employer)\s*[:：]\s*(.+)$/i) || (lines[1] && lines[1].length <= 40 && !SALARY.test(lines[1]) ? lines[1] : '')
  const location = jd.match(CITY)?.[1] ?? ''
  const cjk = (jd.match(/[一-鿿]/g) ?? []).length
  const market: Market = /kuala|penang|cyberjaya|petaling|johor|malaysia|singapore|新加坡|SGD|RM\s?\d|MYR/i.test(jd) ? 'my' : cjk > 30 ? 'cn' : fallbackMarket
  return { title, company, location, salary: jd.match(SALARY)?.[1] ?? '', market }
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-4 px-4 not-last:border-b not-last:border-black/[0.06]">
      <span className="w-24 shrink-0 text-[14px] text-ink">{label}</span>
      {children}
    </label>
  )
}
const input = 'min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none'

/** Add an opportunity found elsewhere — a pasted JD, a link, or typed in. */
export function AddOpportunitySheet({ initialMode, market, existing, onAdd, onViewExisting, onClose }: AddOpportunitySheetProps) {
  const { t, lang } = useI18n()
  const [mode, setMode] = useState<AddMode>(initialMode)
  const [touched, setTouched] = useState(false)
  const [dupIgnored, setDupIgnored] = useState(false)
  const [d, setD] = useState<OpportunityDraft>({
    market,
    title: '',
    company: '',
    location: '',
    salary: '',
    source: market === 'cn' ? 'boss' : 'linkedin',
    sourceUrl: '',
    postedDate: '',
    jd: '',
    notes: '',
  })
  const set = <K extends keyof OpportunityDraft>(k: K, v: OpportunityDraft[K]) => {
    // A whole posting pasted into a one-line field belongs in the JD.
    if ((k === 'title' || k === 'company') && typeof v === 'string' && v.length > 150) {
      setD((x) => ({ ...x, jd: x.jd || v }))
      return
    }
    if (k === 'title' || k === 'company') setTouched(true)
    setDupIgnored(false)
    setD((x) => ({ ...x, [k]: v }))
  }

  const setJd = (jd: string) =>
    setD((x) => {
      if (mode !== 'paste' || touched) return { ...x, jd }
      const g = guessFromJd(jd, market)
      return { ...x, jd, title: g.title ?? x.title, company: g.company ?? x.company, location: g.location || x.location, salary: g.salary || x.salary, market: g.market ?? x.market }
    })

  const setUrl = (sourceUrl: string) =>
    setD((x) => {
      const source = inferSource(sourceUrl)
      const urlMarket: Market | null = /zhipin|xiaohongshu|xhslink/i.test(sourceUrl) ? 'cn' : /jobstreet|hiredly|\.my\b/i.test(sourceUrl) ? 'my' : null
      return { ...x, sourceUrl, source: sourceUrl ? source : x.source, market: urlMarket ?? x.market }
    })

  const valid = !!d.title.trim() && !!d.company.trim()
  const dup = valid ? findDuplicate(d, existing) : undefined
  const blocked = !!dup && !dupIgnored

  const submit = () => {
    if (!valid || blocked) return
    onAdd(newOpportunity({ ...d, title: d.title.trim(), company: d.company.trim(), location: d.location.trim(), jd: d.jd.trim(), notes: d.notes.trim() }, 'manual'))
  }

  const jdBox = (
    <Group title={t('d.f.jd')} footer={mode === 'paste' ? t('d.add.pasteHint') : undefined}>
      <textarea
        autoFocus={mode === 'paste'}
        rows={mode === 'paste' ? 9 : 5}
        value={d.jd}
        onChange={(e) => setJd(e.target.value)}
        placeholder={t('d.detail.jdPh')}
        className="block w-full resize-y bg-transparent px-4 py-3 text-[13px] leading-relaxed text-ink placeholder:text-ink-3/70 focus:outline-none"
      />
    </Group>
  )

  return (
    <Sheet
      onClose={onClose}
      labelledBy="add-opp-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="add-opp-title" className="text-[15px] font-semibold text-ink">
          {t('d.addSheet.title')}
        </h2>,
        <NavButton key="r" strong disabled={!valid || blocked} onClick={submit}>
          {t('modal.add')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        <div className="flex justify-center">
          <Segmented<AddMode>
            label={t('d.mode.label')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'paste', label: t('d.mode.paste') },
              { value: 'link', label: t('d.mode.link') },
              { value: 'manual', label: t('d.mode.manual') },
            ]}
          />
        </div>

        {mode === 'paste' && jdBox}
        {mode === 'link' && (
          <Group footer={t('d.add.linkHint')}>
            <Row label={t('d.f.sourceUrl')}>
              <input autoFocus className={input} inputMode="url" autoCapitalize="off" spellCheck={false} placeholder="https://…" value={d.sourceUrl} onChange={(e) => setUrl(e.target.value)} />
            </Row>
          </Group>
        )}

        {dup && (
          <div className={cn('flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_0_0_1px_rgba(0,0,0,0.06)]', dupIgnored && 'opacity-60')}>
            <Icon name="warning" className="size-4 shrink-0 text-ink-2" />
            <span className="min-w-0 flex-1 text-[13px] text-ink">{t('d.dup.title', { name: `${dup.company} — ${dup.title}` })}</span>
            <button type="button" onClick={() => onViewExisting(dup.id)} className="text-[13px] font-medium text-[#0071e3]">
              {t('d.dup.view')}
            </button>
            {!dupIgnored && (
              <button type="button" onClick={() => setDupIgnored(true)} className="text-[13px] font-medium text-ink-2 hover:text-ink">
                {t('d.dup.add')}
              </button>
            )}
          </div>
        )}

        <Group>
          <Row label={t('d.f.title')}>
            <input autoFocus={mode === 'manual'} className={input} value={d.title} placeholder={t('ph.role')} onChange={(e) => set('title', e.target.value)} />
          </Row>
          <Row label={t('modal.company')}>
            <input className={input} value={d.company} placeholder={t('ph.company')} onChange={(e) => set('company', e.target.value)} />
          </Row>
          <div className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4">
            <span className="w-24 shrink-0 text-[14px] text-ink">{t('modal.market')}</span>
            <div className="ml-auto">
              <Segmented label={t('modal.market')} size="sm" value={d.market} onChange={(m) => set('market', m)} options={MARKET_IDS.map((m) => ({ value: m, label: MARKETS[m].label[lang] }))} />
            </div>
          </div>
          <Row label={t('modal.location')}>
            <input className={input} value={d.location} placeholder={t('ph.location')} onChange={(e) => set('location', e.target.value)} />
          </Row>
          <Row label={t('d.f.source')}>
            <select value={d.source} onChange={(e) => set('source', e.target.value as SourceKind)} className="ml-auto bg-transparent py-2.5 text-right text-[14px] text-ink focus:outline-none">
              {SOURCE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k, t)}
                </option>
              ))}
            </select>
          </Row>
          {mode !== 'link' && (
            <Row label={t('d.f.sourceUrl')}>
              <input className={input} inputMode="url" autoCapitalize="off" spellCheck={false} placeholder="https://…" value={d.sourceUrl} onChange={(e) => setUrl(e.target.value)} />
            </Row>
          )}
          <Row label={t('d.f.posted')}>
            <input
              type="date"
              className="ml-auto bg-transparent py-2.5 text-[14px] text-ink focus:outline-none [&::-webkit-calendar-picker-indicator]:ml-1.5 [&::-webkit-calendar-picker-indicator]:opacity-40"
              value={d.postedDate}
              onChange={(e) => set('postedDate', e.target.value)}
            />
          </Row>
        </Group>

        {mode !== 'paste' && jdBox}

        <Group title={t('modal.notes')}>
          <textarea
            rows={2}
            value={d.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder={t('ph.notes')}
            className="block w-full resize-none bg-transparent px-4 py-3 text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
          />
        </Group>
      </div>
    </Sheet>
  )
}
