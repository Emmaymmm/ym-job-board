import type { StageId, StageMeta } from '../types/job'

// Class strings are written out in full so Tailwind can detect them.
export const STAGES: readonly StageMeta[] = [
  { id: 'wishlist', label: { en: 'To Apply', zh: '待投递' }, dot: 'bg-[#b7a8e0]', tint: 'bg-[#f4f1fb]', text: 'text-[#6b5ba8]' },
  { id: 'preparing', label: { en: 'Preparing', zh: '准备中' }, dot: 'bg-[#a9b4c2]', tint: 'bg-[#f1f3f6]', text: 'text-[#5b6675]' },
  { id: 'applied', label: { en: 'Applied', zh: '已投递' }, dot: 'bg-[#8fb4e3]', tint: 'bg-[#eef4fc]', text: 'text-[#3f6fa8]' },
  { id: 'oa', label: { en: 'Assessment', zh: '笔试测评' }, dot: 'bg-[#e8c27a]', tint: 'bg-[#fcf6ea]', text: 'text-[#94701f]' },
  { id: 'interviewing', label: { en: 'Interviewing', zh: '面试中' }, dot: 'bg-[#7fc7c9]', tint: 'bg-[#ebf7f7]', text: 'text-[#2d7a7c]' },
  { id: 'offer', label: { en: 'Offer', zh: 'Offer' }, dot: 'bg-[#8fd3a8]', tint: 'bg-[#edf8f1]', text: 'text-[#2f7d4f]' },
  { id: 'rejected', label: { en: 'Rejected', zh: '未通过' }, dot: 'bg-[#e3a5a0]', tint: 'bg-[#fbefee]', text: 'text-[#a2524b]' },
]

export const STAGE_META = Object.fromEntries(STAGES.map((s) => [s.id, s])) as Record<StageId, StageMeta>

export const isStageId = (value: unknown): value is StageId =>
  typeof value === 'string' && value in STAGE_META
