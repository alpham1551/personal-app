import { isIcon, type IconName } from '../ui/icons'

/** The icons the user can pick for a Life energy item (20.12), in the order the pop-up shows them. */
export const ITEM_ICONS: IconName[] = [
  'drop', 'lotus', 'sun', 'phone', 'chat', 'leaf', 'dumbbell', 'run', 'steps', 'bike', 'waves', 'energy',
  'book', 'journal', 'bulb', 'globe', 'music', 'laptop', 'glass', 'coffee', 'food', 'pill', 'tooth', 'heart',
  'bed', 'moon', 'clock', 'mail', 'wallet', 'people', 'star', 'camera', 'sparkle', 'target', 'smile', 'flame',
]

/** A saved icon name that this build does not know falls back to a star. */
export const iconOf = (name: string): IconName => (isIcon(name) ? name : 'star')
