import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getHelpTopic } from '@/help/topics'
import { settingsStorage } from '@/services/settingsStorage'

export const useHelpStore = defineStore('help', () => {
    const currentId = ref<string | null>(null)
    const pageIndex = ref(0)
    const seen = ref<string[]>([])
    const queue = ref<string[]>([]) // tutorials waiting for the current one to close

    let loading: Promise<void> | null = null
    function ensureLoaded() {
        if (!loading) {
            loading = settingsStorage.load().then((s) => {
                seen.value = s.seenHelp
            })
        }
        return loading
    }

    const topic = computed(() => (currentId.value ? getHelpTopic(currentId.value) : null))
    const page = computed(() => topic.value?.pages[pageIndex.value] ?? null)
    const isFirst = computed(() => pageIndex.value === 0)
    const isLast = computed(() => !topic.value || pageIndex.value >= topic.value.pages.length - 1)

    /** Opens a topic from the menu. Falls back to the general topic if this one has no help yet. */
    function open(id: string) {
        const resolved = getHelpTopic(id) ? id : 'welcome'
        if (!getHelpTopic(resolved)) return
        currentId.value = resolved
        pageIndex.value = 0
    }

    /** Opens a topic automatically, but only the first time and only if nothing else is showing. */
    async function showOnce(id: string) {
        await ensureLoaded()
        if (!getHelpTopic(id) || seen.value.includes(id) || currentId.value === id || queue.value.includes(id)) return
        if (currentId.value) {
            queue.value.push(id)
            return
        }
        currentId.value = id
        pageIndex.value = 0
    }

    function next() {
        if (!isLast.value) pageIndex.value++
    }

    function prev() {
        if (pageIndex.value > 0) pageIndex.value--
    }


    async function close() {
        const id = currentId.value
        currentId.value = null
        pageIndex.value = 0
        if (!id) return
        await ensureLoaded()

        const firstTime = !seen.value.includes(id)
        if (firstTime) seen.value = [...seen.value, id]

        // Open the next waiting tutorial, skipping any already seen
        let nextId = queue.value.shift()
        while (nextId !== undefined && (seen.value.includes(nextId) || !getHelpTopic(nextId))) {
            nextId = queue.value.shift()
        }
        if (nextId !== undefined) {
            currentId.value = nextId
            pageIndex.value = 0
        }

        if (firstTime) await settingsStorage.save({ seenHelp: seen.value })
    }

    /** Dev tool: forget which tutorials have been seen, as if it were a first-time load. */
    async function resetSeen() {
        queue.value = []
        await ensureLoaded()
        seen.value = []
        await settingsStorage.save({ seenHelp: [] })
    }

    return { topic, page, pageIndex, isFirst, isLast, open, showOnce, next, prev, close, resetSeen }
})
