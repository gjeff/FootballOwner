import { inject, provide, ref, type ComputedRef, type InjectionKey, type Ref } from 'vue'

/** Whether the section around a component is open, so slow contents can wait until they are seen. */
export const SECTION_OPEN: InjectionKey<ComputedRef<boolean>> = Symbol('sectionOpen')

// One open section per screen: a screen calls provideAccordion() and every
// CollapsibleSection below it shares the same open slot.
const KEY: InjectionKey<Ref<string | null>> = Symbol('accordion')

export function provideAccordion(initial: string | null = null): Ref<string | null> {
  const openId = ref<string | null>(initial)
  provide(KEY, openId)
  return openId
}

export function injectAccordion(): Ref<string | null> | null {
  return inject(KEY, null)
}
