import type { NewsItem, TickerKind } from '@/types/events'

const LABELS: Record<TickerKind, string> = {
  life: 'In Real Life',
  football: 'In Real-Life Football',
  changes: 'Football Changes',
  world: 'World News',
}

/** The heading over a ticker story; a look back adds its year ("In Real-Life Football, 1958"). */
export const tickerLabel = (n: NewsItem): string => (n.ticker ? `${LABELS[n.ticker]}${n.lookBack ? `, ${n.lookBack}` : ''}` : '')
