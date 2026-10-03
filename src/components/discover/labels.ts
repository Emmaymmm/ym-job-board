import type { TFunction } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import type { Opportunity } from '../../lib/opportunities'
import type { SourceKind } from '../../lib/schemas'

export const kindLabel = (k: SourceKind, t: TFunction) => t(`d.kind.${k}` as MessageKey)
export const sourceLabel = (o: Pick<Opportunity, 'source' | 'sourceName'>, t: TFunction) => o.sourceName || kindLabel(o.source, t)
