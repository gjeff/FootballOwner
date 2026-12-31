import { rosterRows, type RosterSide } from '@/engine/scouting/rosterView'
import { evaluatorsOf } from '@/engine/scouting/perception'
import type { Evaluator } from '@/types/scouting'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { AdvanceOutcome, AdvanceRequest } from '@/types/calendar'
import type { Franchise, GameState } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'
import { createNewGame } from '@/engine/league/newGame'
import { setTeamIdentity, type TeamIdentity } from '@/engine/league/existingLeague'
import { confirmTeamDirection, raiseTeamDirection, teamDirectionOf } from '@/engine/league/teamDirection'
import { advance as advanceEngine } from '@/engine/phases/advance'
import { payDownStadium, refinanceStadium } from '@/engine/stadium/loans'
import { relocate, type MovePlan } from '@/engine/relocation/move'
import { expandLeague, type ExpansionPlan } from '@/engine/expansion/found'
import { protectPlayers } from '@/engine/expansion/protect'
import { saveStorage } from '@/services/saveStorage'
import { acknowledgeNews as acknowledge } from '@/engine/events/engine'
import { readNews as markRead, tellRealLife, tickerStories } from '@/engine/news/realLife'
import type { NewsItem } from '@/types/events'
import type { PolicyKey } from '@/types/finance'
import { projectFinances } from '@/engine/finance/projection'
import { projectLeague } from '@/engine/finance/league/projection'
import { leagueAveragePolicies } from '@/engine/finance/policies'
import { resetPolicies, respondToMediaOpportunity, setPolicy } from '@/engine/finance/edit'
import { applyProject, sellNamingRights, type StadiumProject } from '@/engine/stadium/stadium'
import { replaceFranchise, respondToLeagueMedia, setFootballEducation as setEducation, setLeagueMarketing, shrinkLeague } from '@/engine/finance/league/edit'
import { dropSettledMediaDecisions } from '@/engine/finance/decisions'
import { editCampPlan } from '@/engine/season/trainingCamp'
import { leagueAverageSettings, resetTeamSettings as resetSettings, setTeamAllocation as setAllocation, setTeamSetting as setSetting, type AllocationKey, type SliderKey } from '@/engine/league/teamSettings'
import type { RuleId, RuleValue, TeamSettings } from '@/types/game'
import { cancelPendingRule as cancelRule, clearPendingRules as clearRules, setPendingRule as setRule } from '@/engine/rules/edit'
import { validatePending } from '@/engine/rules/validate'
import { acceptProposal as acceptRuleProposal, rejectProposal as rejectRuleProposal } from '@/engine/rules/proposals'
import { offerPackage } from '@/engine/labor/strikes'
import type { PendingRuleChange } from '@/types/game'
import { dismissForUser, hireFromShortlist } from '@/engine/staff/hiring'
import { refreshAcquisitionDecision, resolveAcquisition } from '@/engine/acquisition/market'
import { resolveCut } from '@/engine/acquisition/cuts'
import { acceptDeal as acceptDealIn, type Deal } from '@/engine/acquisition/requests'
import { editPlayer as editPlayerIn, type PlayerEdit } from '@/engine/players/edit'
import { resolveTrade } from '@/engine/acquisition/trades'

// The one place game state lives in the UI. The engine is pure (state in, state out), so the
// state is held in a shallowRef and replaced whole: no deep reactive proxies reach the engine,
// and every change is a single assignment that also gets saved.

export const useGameStore = defineStore('game', () => {
  const state = shallowRef<GameState | null>(null)
  const hasSave = ref(false)
  const busy = ref(false)
  const quiet = ref(false)
  const lastOutcome = shallowRef<AdvanceOutcome | null>(null)

  const isLoaded = computed(() => state.value !== null)

  /** The loaded game. Only for screens behind the router's needsGame guard. */
  const game = computed(() => {
    if (!state.value) throw new Error('No game loaded')
    return state.value
  })
  const userFranchise = computed<Franchise>(() => game.value.franchises.find((f) => f.id === game.value.userFranchiseId)!)

  async function checkSave() {
    hasSave.value = await saveStorage.exists()
  }

  async function continueGame(): Promise<boolean> {
    if (state.value) return true
    const loaded = await saveStorage.load()
    state.value = loaded
    return loaded !== null
  }

  async function commit(next: GameState) {
    state.value = next
    await saveStorage.save(next)
    hasSave.value = true
  }

  async function newGame(config: NewGameConfig, seed?: number) {
    lastOutcome.value = null
    await commit(opening(createNewGame(config, seed)))
  }

  /** A game opens with a real-life story on the ticker, and Team Settings as the first decision. */
  const opening = (s: GameState) => raiseTeamDirection(tellRealLife(s, s.clock.date))

  /** Continue an Existing League (Jeff, Dec 14): the prepared league with the player's franchise claimed. */
  async function startClaimed(claimed: GameState) {
    lastOutcome.value = null
    await commit(opening(claimed))
  }

  /**
   * Let the "Working…" overlay (shown while busy) reach the screen before long engine work
   * blocks the page: two animation frames. Its delayed fade-in runs off the main thread.
   */
  const painted = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))

  /** `quiet`: the screen says it is working itself, so the overlay stays away. */
  async function advance(request: AdvanceRequest, { quiet: silent = false } = {}): Promise<AdvanceOutcome | null> {
    if (!state.value || busy.value) return null
    busy.value = true
    quiet.value = silent
    try {
      await painted()
      const { state: next, outcome } = advanceEngine(state.value, request)
      lastOutcome.value = outcome
      if (next !== state.value) await commit(next)
      return outcome
    } finally {
      busy.value = false
      quiet.value = false
    }
  }

  /** A change while a control moves: applied at once, saved when the control is released (save()). */
  function update(edit: (s: GameState) => GameState) {
    if (state.value) state.value = edit(state.value)
  }
  /** A change that is saved right away. An owner action: may run engine work (a market resuming, the Draft), so it shows Working… if slow. */
  async function apply(edit: (s: GameState) => GameState) {
    if (!state.value || busy.value) return
    busy.value = true
    try {
      await painted()
      if (state.value) await commit(edit(state.value))
    } finally {
      busy.value = false
    }
  }
  async function save() {
    if (state.value) await commit(state.value)
  }

  const year = computed(() => state.value?.clock.leagueYear ?? null)
  const phase = computed(() => state.value?.clock.phase ?? null)

  // ---- Team Settings ----
  const userTeamSettings = computed(() => (state.value ? userFranchise.value.settings : null))
  const leagueSettings = computed(() => (state.value ? leagueAverageSettings(state.value) : null))
  const setTeamSetting = (key: SliderKey, value: number) => update((s) => setSetting(s, s.userFranchiseId, key, value))
  const setTeamAllocation = (key: AllocationKey, value: number) => update((s) => setAllocation(s, s.userFranchiseId, key, value))
  /** A new game's first step is still open: Team Settings before any hiring (Jeff, Dec 15). */
  const settingUp = computed(() => !!state.value && !!teamDirectionOf(state.value))
  const finishSetup = () => apply(confirmTeamDirection)
  const resetTeamSettings = (keys: (keyof TeamSettings)[]) => apply((s) => resetSettings(s, s.userFranchiseId, keys))

  // ---- Training Camp ----
  const setCampPlan = (change: Parameters<typeof editCampPlan>[1]) => update((s) => editCampPlan(s, change))

  // ---- Roster (Player Attributes §8): perceptions only ----
  const hasRoster = computed(() => !!state.value?.players.some((p) => p.teamId === state.value!.userFranchiseId))
  const rosterFor = (who: Evaluator, side: RosterSide = 'off') => (state.value ? rosterRows(state.value, state.value.userFranchiseId, who, side) : [])
  const rosterEvaluators = computed(() => (state.value ? evaluatorsOf(state.value, state.value.userFranchiseId) : []))

  // ---- Franchise finances ----
  const userFinances = computed(() => (state.value ? (state.value.finances[state.value.userFranchiseId] ?? null) : null))
  /** Derived from current state, so these update live while a slider moves. */
  const leagueProjection = computed(() => (state.value ? projectLeague(state.value) : null))
  const userProjection = computed(() => (state.value ? projectFinances(state.value, state.value.userFranchiseId, undefined, leagueProjection.value) : null))
  const franchiseProjections = computed(() => {
    const s = state.value
    if (!s) return {}
    return Object.fromEntries(s.franchises.map((t) => [t.id, projectFinances(s, t.id, undefined, leagueProjection.value)]))
  })
  const leaguePolicies = computed(() => (state.value ? leagueAveragePolicies(state.value) : null))
  const setFinancePolicy = (key: PolicyKey, value: number) => update((s) => setPolicy(s, s.userFranchiseId, key, value))
  const resetFinancePolicies = (keys: PolicyKey[]) => apply((s) => resetPolicies(s, s.userFranchiseId, keys))
  // Stadium & Facilities (§4): projects at the Start of League Year, and naming rights.
  /** Mascot, abbreviation and colors from Team Settings (Jeff, Dec 14), or another club's, name included (Dec 28). */
  const setIdentity = (identity: TeamIdentity, teamId?: string) => apply((s) => setTeamIdentity(s, teamId ?? s.userFranchiseId, identity))
  /** Edit Player (Jeff, Dec 28): name and picture. Returns the news story of a new name. */
  async function editPlayer(playerId: string, edit: PlayerEdit): Promise<NewsItem | null> {
    if (!state.value) return null
    const r = editPlayerIn(state.value, playerId, edit)
    await commit(r.state)
    return r.story
  }
  const stadiumProject = (p: StadiumProject) => apply((s) => applyProject(s, s.userFranchiseId, p))
  /** A club to another city (Jeff, Dec 31). The owner decides for the whole league. */
  const relocateTeam = (plan: MovePlan) => apply((s) => relocate(s, plan))
  /** New clubs join the league (Jeff, Dec 31). */
  const addClubs = (plan: ExpansionPlan) => apply((s) => expandLeague(s, plan))
  const protectRoster = (ids: string[]) => apply((s) => protectPlayers(s, ids))
  const refinanceStadiumDebt = () => apply((s) => refinanceStadium(s, s.userFranchiseId))
  const payDownStadiumLoan = (amount: number) => apply((s) => payDownStadium(s, s.userFranchiseId, amount))
  const sellStadiumNaming = () => apply((s) => sellNamingRights(s, s.userFranchiseId))
  /** Accept an offer, or pass null to decline. Closes its decision. */
  const respondToMedia = (opportunityId: string, offerId: string | null) =>
    apply((s) => dropSettledMediaDecisions(respondToMediaOpportunity(s, s.userFranchiseId, opportunityId, offerId)))

  // ---- League finances ----
  const leagueFinances = computed(() => state.value?.leagueFinances ?? null)
  const setLeagueMarketingBudget = (value: number) => update((s) => setLeagueMarketing(s, value))
  const setFootballEducation = (value: number) => update((s) => setEducation(s, value))
  const respondToLeagueMediaOffer = (opportunityId: string, proposalId: string | null) =>
    apply((s) => dropSettledMediaDecisions(respondToLeagueMedia(s, opportunityId, proposalId)))
  /** The commissioner's call on a failed AI franchise. Closes its decision. */
  const resolveFailure = (teamId: string, choice: 'shrink' | 'replace') =>
    apply((s) => (choice === 'shrink' ? shrinkLeague(s, teamId) : replaceFranchise(s, teamId)))

  // ---- League Rules ----
  /** Problems with the pending batch, recomputed as it changes. */
  const ruleIssues = computed(() => (state.value ? validatePending(state.value) : []))
  const setPendingRule = (id: RuleId, value: RuleValue) => apply((s) => setRule(s, id, value))
  const cancelPendingRule = (id: RuleId) => apply((s) => cancelRule(s, id))
  const clearPendingRules = () => apply(clearRules)
  const acceptProposal = (id: string) => apply((s) => acceptRuleProposal(s, id))
  const rejectProposal = (id: string) => apply((s) => rejectRuleProposal(s, id))
  /** Offer a strike concession package; true if the players accepted it. */
  async function offerStrikePackage(changes: PendingRuleChange[]): Promise<boolean> {
    if (!state.value) return false
    const { state: next, accepted } = offerPackage(state.value, changes)
    await commit(next)
    return accepted
  }

  // ---- Staff (General Management & Coaching §12-§14) ----
  /** Hire one of a vacancy's shortlisted candidates at his firm demand. Closes the decision. */
  const hireStaff = (decisionId: string, candidateId: string) => apply((s) => hireFromShortlist(s, decisionId, candidateId))
  /** Dismiss one of the owner's employees, paying severance. */
  const dismissStaff = (personId: string) => apply((s) => dismissForUser(s, personId))

  // ---- Personnel (Player Acquisition §4-§9) ----
  /** Take one of a decision's firm alternatives (null declines, or Auto-fill on an optional founding pick). The market carries on. */
  const choosePlayer = (decisionId: string, playerId: string | null) =>
    apply((s) => (s.decisions.find((d) => d.id === decisionId)?.kind === 'importantRelease' ? (playerId ? resolveCut(s, decisionId, playerId) : s) : resolveAcquisition(s, decisionId, playerId)))

  /** Rebuild a Free Agency or Draft choice if the owner changed his Team Settings since it was raised (Jeff, Dec 18). */
  async function refreshDecision(decisionId: string) {
    if (!state.value || busy.value) return
    if (refreshAcquisitionDecision(state.value, decisionId) === state.value) return
    await apply((s) => refreshAcquisitionDecision(s, decisionId))
  }

  /** Accept a deal from an owner request at its terms; false if it can no longer be made. */
  async function acceptDeal(deal: Deal): Promise<boolean> {
    if (!state.value) return false
    const r = acceptDealIn(state.value, deal)
    if (r.ok) await commit(r.state)
    return r.ok
  }
  /** Answer a trade decision: one of its trades (by index), or none. */
  const chooseTrade = (decisionId: string, index: number | null) => apply((s) => resolveTrade(s, decisionId, index))

  // ---- News (Events & News §24) ----
  const news = computed(() => state.value?.events.news ?? [])
  const innovationHistory = computed(() => state.value?.events.innovationHistory ?? [])
  /** The dialog waiting to be acknowledged, oldest first. */
  const pendingDialog = computed<NewsItem | null>(() => {
    const s = state.value
    const id = s?.events.dialogQueue[0]
    return (id && s?.events.news.find((n) => n.id === id)) || null
  })
  /** Outside news for the ticker (Jeff, Dec 15): league news is on the review screen. */
  const ticker = computed<NewsItem[]>(() => (state.value ? tickerStories(state.value) : []))
  /** The player opened a story: it leaves the ticker. */
  async function readNews(id: string) {
    const s = state.value
    const next = s && markRead(s, id)
    if (next && next !== s) await commit(next)
  }
  /** Acknowledge an optional decision (e.g. a catastrophic injury) so it stops showing. */
  async function dismissDecision(id: string) {
    if (state.value) await commit({ ...state.value, decisions: state.value.decisions.filter((d) => d.id !== id) })
  }

  async function acknowledgeNews(id: string) {
    if (state.value) await commit(acknowledge(state.value, id))
  }

  /** Leave to the Entry screen. Everything is already saved after each change. */
  function unload() {
    state.value = null
    lastOutcome.value = null
  }

  return {
    state, hasSave, busy, quiet, lastOutcome, isLoaded, game, userFranchise, checkSave, continueGame, newGame, startClaimed, advance, unload,
    news, innovationHistory, pendingDialog, ticker, readNews, acknowledgeNews, dismissDecision,
    update, apply, save, year, phase,
    userTeamSettings, leagueSettings, setTeamSetting, setTeamAllocation, resetTeamSettings, settingUp, finishSetup, setCampPlan,
    hasRoster, rosterFor, rosterEvaluators,
    userFinances, leagueProjection, userProjection, franchiseProjections, leaguePolicies,
    setFinancePolicy, resetFinancePolicies, respondToMedia, stadiumProject, sellStadiumNaming, refinanceStadiumDebt, relocateTeam, addClubs, protectRoster, payDownStadiumLoan, setIdentity, editPlayer,
    leagueFinances, setLeagueMarketingBudget, setFootballEducation, respondToLeagueMediaOffer, resolveFailure,
    hireStaff, dismissStaff, choosePlayer, refreshDecision, acceptDeal, chooseTrade,
    ruleIssues, setPendingRule, cancelPendingRule, clearPendingRules, acceptProposal, rejectProposal, offerStrikePackage,
  }
})
