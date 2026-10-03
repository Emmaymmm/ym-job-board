import { STAGE_META } from '../../lib/stages'
import { cn } from '../../lib/format'
import type { StageId } from '../../types/job'

export function StageDot({ stage, className }: { stage: StageId; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-full', STAGE_META[stage].dot, className)} />
}
