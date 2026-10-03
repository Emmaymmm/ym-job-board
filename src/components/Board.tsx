import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useState } from 'react'
import { isStageId, STAGES } from '../lib/stages'
import type { Job, StageId } from '../types/job'
import { Column } from './Column'
import { JobCardView } from './JobCard'

interface BoardProps {
  jobs: Job[]
  onAdd: (stage: StageId) => void
  onOpen: (job: Job) => void
  onMove: (id: string, stage: StageId) => void
}

export function Board({ jobs, onAdd, onOpen, onMove }: BoardProps) {
  const [active, setActive] = useState<Job | null>(null)
  const sensors = useSensors(
    // A small travel threshold keeps a plain click free to open the card.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  )

  const handleStart = ({ active }: DragStartEvent) => {
    setActive(jobs.find((j) => j.id === active.id) ?? null)
  }

  const handleEnd = ({ active, over }: DragEndEvent) => {
    setActive(null)
    if (over && isStageId(over.id)) onMove(String(active.id), over.id)
  }

  return (
    <DndContext sensors={sensors} onDragStart={handleStart} onDragEnd={handleEnd} onDragCancel={() => setActive(null)}>
      <div className="flex min-h-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-8 sm:snap-none sm:px-8">
        {STAGES.map((stage) => (
          <Column
            key={stage.id}
            stage={stage}
            jobs={jobs.filter((j) => j.status === stage.id)}
            onAdd={onAdd}
            onOpen={onOpen}
            onMove={onMove}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }}>
        {active && <JobCardView job={active} lifted />}
      </DragOverlay>
    </DndContext>
  )
}
