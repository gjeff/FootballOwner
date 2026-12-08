import type { Component } from 'vue'

export interface HelpPage {
  title?: string
  /** Plain text. An array becomes separate paragraphs. */
  body?: string | string[]
  /** Anything fancier: images, diagrams, a mini layout. Shown below the text. */
  component?: Component
  props?: Record<string, unknown>
}

export interface HelpTopic {
  title: string
  pages: HelpPage[]
}
