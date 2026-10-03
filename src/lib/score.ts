/** Pastel tone for a 0–100 fit score. */
export function scoreTone(score: number) {
  if (score >= 80) return { ring: '#6cc391', text: 'text-[#2f7d4f]', tint: 'bg-[#edf8f1]' }
  if (score >= 60) return { ring: '#7fb0e0', text: 'text-[#3f6fa8]', tint: 'bg-[#eef4fc]' }
  if (score >= 40) return { ring: '#e3b765', text: 'text-[#94701f]', tint: 'bg-[#fcf6ea]' }
  return { ring: '#e09a94', text: 'text-[#a2524b]', tint: 'bg-[#fbefee]' }
}

export const clampScore = (n: number) => Math.round(Math.min(100, Math.max(0, n)))
