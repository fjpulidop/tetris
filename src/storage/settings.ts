/**
 * Player settings persisted in localStorage. Currently only the screen-shake
 * toggle (stored as "1"/"0"). Missing, invalid or unavailable storage falls
 * back to the default (shake ON); nothing here ever throws.
 *
 * Layer boundary: no imports.
 */

export const SHAKE_STORAGE_KEY = 'blockdrop.screenShake.v1'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Whether screen shake is enabled (default true). */
export function loadShakeEnabled(storage: StorageLike | null = defaultStorage()): boolean {
  if (storage === null) return true
  try {
    return storage.getItem(SHAKE_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

export function saveShakeEnabled(
  enabled: boolean,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (storage === null) return
  try {
    storage.setItem(SHAKE_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // storage full / blocked: setting simply isn't remembered
  }
}
