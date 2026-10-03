import { useDroppable } from '@dnd-kit/core'
import { useI18n } from '../i18n/context'
import { cn } from '../lib/format'
import type { Job, StageId, StageMeta } from '../types/job'
import { JobCard } from './JobCard'
import { Icon } from './ui/Icon'
import { StageDot } from './ui/StageDot'

interface ColumnProps {
  stage: StageMeta
  jobs: Job[]
  onAdd: (stage: StageId) => void
  onOpen: (job: Job) => void
  onMove: (id: string, stage: StageId) => void
}

export function Column({ stage, jobs, onAdd, onOpen, onMove }: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id })
  const { t, lang } = useI18n()
  const label = stage.label[lang]

  return (
    <section className="flex w-[300px] shrink-0 snap-start flex-col sm:w-[284px]" aria-label={label}>
      <header className="group flex items-center gap-2 px-2 pb-3">
        <StageDot stage={stage.id} className="size-2.5" />
        <h2 className="text-[13px] font-semibold tracking-[-0.005em] text-ink">{label}</h2>
        <span className="rounded-full bg-black/[0.05] px-1.5 py-px text-[11px] font-medium text-ink-2 tabular-nums">
          {jobs.length}
        </span>
        <button
          type="button"
          onClick={() => onAdd(stage.id)}
          aria-label={t('column.add', { stage: label })}
          className="ml-auto grid size-6 place-items-center rounded-full text-ink-3 opacity-0 transition-all duration-200 group-hover:opacity-100 hover:bg-black/5 hover:text-ink focus-visible:opacity-100"
        >
          <Icon name="plus" className="size-3.5" />
        </button>
      </header>

      <div
        ref={setNodeRef}
        className={cn(
          'flex min-h-[160px] flex-1 flex-col gap-2.5 overflow-y-auto rounded-3xl p-2 transition-all duration-300',
          isOver ? cn(stage.tint, 'ring-1 ring-black/[0.06]') : 'bg-black/[0.025]',
        )}
      >
        {jobs.map((job) => (
          <JobCard key={job.id} job={job} onOpen={onOpen} onMove={onMove} />
        ))}
        {jobs.length === 0 && (
          <button
            type="button"
            onClick={() => onAdd(stage.id)}
            className={cn(
              'flex h-24 items-center justify-center rounded-2xl border border-dashed text-[12px] transition-all duration-300',
              isOver
                ? 'border-transparent text-ink-2'
                : 'border-black/[0.08] text-ink-3 hover:border-black/15 hover:text-ink-2',
            )}
          >
            {isOver ? t('column.release') : t('column.empty')}
          </button>
        )}
      </div>
    </section>
  )
}
