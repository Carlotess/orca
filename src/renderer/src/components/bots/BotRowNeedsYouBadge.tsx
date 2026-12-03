import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useListedBotItemsNeedingOwner } from '@/lib/bot-catalog'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import { usePublishedBotNeedsYou } from './bot-needs-you-published'

/** The bot's Needs you count beside its name, only above zero; from what its row already holds, so it reads nothing. */
export function BotRowNeedsYouBadge({ bot }: { bot: Bot }): React.JSX.Element | null {
  const t = useTranslate()
  const published = usePublishedBotNeedsYou(bot)
  const listed = useListedBotItemsNeedingOwner(bot)
  const count = published ?? listed ?? 0
  if (count <= 0) {
    return null
  }
  const label = t('bots.hover.needsYouHeading', '{{count}} things need you', {
    count,
    defaultValue_one: '1 thing needs you'
  })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-3xs leading-none font-medium text-primary-foreground tabular-nums"
        >
          {count}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
