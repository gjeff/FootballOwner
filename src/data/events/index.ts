import type { EventCatalog, EventDefinition, NewsGenerationProfile, NewsStoryDefinition, VariableRecord } from '@/types/events'
import discoveries from './discoveries.json'
import innovations from './innovations.json'
import league from './league.json'
import profiles from './newsProfiles.json'
import stories from './newsStories.json'
import variables from './variables.json'

// The Events catalog: plain JSON so it can later be replaced by a web service at game start.
// Saved games refer to definitions by id, so ids must stay stable (§35.3).

const definitions = [...innovations.definitions, ...discoveries.definitions, ...league.definitions] as unknown as EventDefinition[]

export const EVENT_CATALOG: EventCatalog = {
  definitions,
  profiles: profiles.profiles as unknown as NewsGenerationProfile[],
  stories: stories.stories as unknown as NewsStoryDefinition[],
  variables: variables.sources as unknown as Record<string, VariableRecord[]>,
}

const byId = new Map(definitions.map((d) => [d.id, d]))

export const getEventDefinition = (id: string): EventDefinition | undefined => byId.get(id)

/** Definitions whose Triggered eligibility follows the given event. */
export const followersOf = (id: string): EventDefinition[] => definitions.filter((d) => d.triggerData?.triggerEventId === id)
