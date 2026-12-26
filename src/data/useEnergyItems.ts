import { withHobbies, type EnergyDef } from '../health/checks'
import { ENERGY_ITEMS_CHANGED, listItems, peekItems } from './energyItems'
import { HOBBIES_CHANGED, listHobbies, peekHobbies } from './hobbies'
import { useSaved } from './useSaved'

/** The Life energy items with the hobbies behind the Hobbies check. Never waited for: the device copy shows at once. */
export function useEnergyItems(today: string): { items: EnergyDef[]; error: string } {
  const itemsS = useSaved(peekItems, listItems, today, [ENERGY_ITEMS_CHANGED])
  const hobbiesS = useSaved(peekHobbies, listHobbies, today, [HOBBIES_CHANGED])
  return { items: withHobbies(itemsS.data ?? peekItems(), hobbiesS.data ?? []), error: itemsS.error || hobbiesS.error }
}
