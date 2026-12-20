/**
 * Main entry point — fixed-timestep game loop, layer wiring, responsive layout.
 *
 * This is the ONLY file that imports from multiple layers.
 * All cross-layer wiring happens here.
 *
 * Architecture:
 *   input → main.ts → engine → renderers
 *
 * Loop pattern: fixed-timestep accumulator at LOGIC_TICK_MS (16.667ms / 60Hz).
 * Render happens at native display rate; logic is deterministic at 60Hz.
 */

import { Container, RendererType, BlurFilter } from 'pixi.js'
import type { Filter } from 'pixi.js'

// Engine
import { createGameState, updateGameState, lockedPieceCount } from './engine/gameState.js'
import { freshGame, tickGame } from './engine/restart.js'

// Renderer
import { createPixiApp } from './renderer/app.js'
import { BackgroundRenderer } from './renderer/background.js'
import { BoardRenderer } from './renderer/boardRenderer.js'
import { PieceRenderer } from './renderer/pieceRenderer.js'
import { NeonGlow } from './renderer/neonGlow.js'
import { EffectsRenderer } from './renderer/effects.js'
import { attachPostProcess } from './renderer/postProcess.js'

// Input
import { KeyboardInput } from './input/keyboard.js'
import { TouchInput } from './input/touch.js'
import { GestureRecognizer, attachGestures } from './input/gestures.js'
import { computeLayout, pointInRect, MOBILE_BREAKPOINT_PX } from './layout/layout.js'
import type { Layout } from './layout/layout.js'

// UI
import { HUD } from './ui/hud.js'
import { addLines, loadDaily } from './storage/dailyChallenge.js'
import { chosenVariantColor, loadSettings, type Settings } from './storage/settings.js'
import { SettingsPanel } from './ui/settingsPanel.js'
import { FadeManager, TransitionGuard } from './ui/transition.js'
import { MainMenu } from './ui/mainMenu.js'
import { GameOverOverlay } from './ui/gameOverOverlay.js'
import { PauseModal } from './ui/pauseModal.js'
import { SprintResultOverlay } from './ui/sprintResult.js'
import { RestartConfirm, restartConfirmStep } from './ui/restartConfirm.js'
import { loadBestTime, submitSprintTime } from './storage/sprintTime.js'
import { GameAction } from './engine/types.js'

// Audio
import { AudioManager } from './audio/audioManager.js'
import { Haptics } from './audio/haptics.js'

/** Fixed logic update rate (60 Hz). */
const LOGIC_TICK_MS = 1000 / 60

async function main(): Promise<void> {
  // --- Setup ---
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null
  if (!canvas) {
    throw new Error('Cannot find #game-canvas element in DOM')
  }

  const app = await createPixiApp(canvas)

  // Create container hierarchy on app.stage
  const backgroundContainer = new Container()
  const boardContainer = new Container()
  const pieceContainer = new Container()
  const effectsContainer = new Container()
  const uiContainer = new Container()
  const touchContainer = new Container()
  const mainMenuContainer = new Container()
  // modalContainer MUST be last so it renders above all other layers
  const modalContainer = new Container()

  app.stage.addChild(backgroundContainer)
  app.stage.addChild(boardContainer)
  app.stage.addChild(pieceContainer)
  app.stage.addChild(effectsContainer)
  app.stage.addChild(uiContainer)
  app.stage.addChild(touchContainer)
  app.stage.addChild(mainMenuContainer)
  app.stage.addChild(modalContainer)

  // Attach post-processing (glow/bloom) to board and piece containers
  attachPostProcess(boardContainer, pieceContainer, app)

  // Instantiate renderers, input handlers, HUD, PauseModal
  const backgroundRenderer = new BackgroundRenderer(backgroundContainer)
  const boardGlow = new NeonGlow(boardContainer)
  const boardRenderer = new BoardRenderer(boardContainer)
  const pieceRenderer = new PieceRenderer(pieceContainer)
  const effectsRenderer = new EffectsRenderer(effectsContainer)
  const hud = new HUD(uiContainer)
  hud.setVisible(false)
  const pauseModal = new PauseModal(modalContainer)
  const audioManager = new AudioManager()
  const haptics = new Haptics()
  const fades = new FadeManager()
  const transitionGuard = new TransitionGuard()

  // Settings: variant, reduced effects, separate music / sfx volumes (persisted)
  const settingsPanel = new SettingsPanel()
  function applySettings(s: Settings): void {
    audioManager.setVolumes(s.musicVolume, s.sfxVolume)
    effectsRenderer.setReduced(s.reduceEffects)
    effectsRenderer.setAccent(chosenVariantColor(s, loadDaily().variants))
    mainMenu?.refreshDaily()
  }
  settingsPanel.onChange = applySettings
  settingsPanel.onClose = () => keyboard.setSuspended(false)

  // Wire mute toggle: HUD button → AudioManager → HUD label sync
  hud.setOnMuteToggle((muted: boolean) => {
    audioManager.mute(muted)
    hud.setMuted(muted)
  })
  hud.setMuted(audioManager.isMuted())

  const keyboard = new KeyboardInput()
  const touchInput = new TouchInput(touchContainer, computeLayout(window.innerWidth, window.innerHeight).controls ?? undefined)

  // Wire pause modal selection callback
  pauseModal.onSelect = (index: number) => {
    if (index === 0) {
      resumeFromPause()
    } else if (index === 1) {
      restartGame()
    } else {
      navigateToTitle()
    }
  }

  // Initialize engine state
  let state = createGameState()

  // --- Loop-level pause state ---
  /** Phase observed on the previous loop iteration (edge-detection). */
  let prevPhase = state.phase
  /** Which option is highlighted in the pause modal. */
  let pauseSelectedIndex = 0
  /**
   * Snapshot of each blurred container's original filters array, captured
   * when entering pause so they can be restored exactly on resume.
   */
  const prePauseFilters = new Map<Container, Filter[] | null>()
  /** Teardown function returned by attachPauseKeyListener(). */
  let removePauseKeyListener: (() => void) | null = null
  /** Teardown function for the Escape-key listener active during 'intro' phase. */
  let removeIntroKeyListener: (() => void) | null = null

  // --- Responsive layout ---
  let layout: Layout = computeLayout(window.innerWidth, window.innerHeight)

  // Board gestures (drag = move, tap = rotate, swipe down = drop, swipe up = hold)
  const gestures = new GestureRecognizer(layout.cellSize)
  attachGestures(
    canvas,
    gestures,
    (x, y) => layout.gestureZone !== null && pointInRect(layout.gestureZone, x, y),
    () => layout.mode === 'portrait' && state.phase === 'playing' && !restartConfirm.isVisible(),
    (action) => touchInput.enqueue(action),
  )

  function handleResize(): void {
    layout = computeLayout(window.innerWidth, window.innerHeight)
    const { cellSize, offsetX, offsetY } = layout
    gestures.setCellSize(cellSize)

    backgroundRenderer.resize(window.innerWidth, window.innerHeight)
    boardGlow.resize(cellSize, offsetX, offsetY)
    boardRenderer.resize(cellSize, offsetX, offsetY)
    pieceRenderer.resize(cellSize, offsetX, offsetY)
    effectsRenderer.resize(cellSize, offsetX, offsetY)
    hud.resize(cellSize, offsetX, offsetY, layout.hudStrip)
    touchInput.resize(
      layout.controls ?? { x: 0, y: window.innerHeight - 124, width: window.innerWidth, height: 124 },
    )
    pauseModal.resize(window.innerWidth, window.innerHeight)

    // Show/hide touch controls based on viewport width
    const isMobile = window.innerWidth < MOBILE_BREAKPOINT_PX
    touchInput.setVisible(isMobile)

    // Resize the PixiJS renderer to match window
    app.renderer.resize(window.innerWidth, window.innerHeight)

    mainMenu?.resize(window.innerWidth, window.innerHeight)
    gameOverOverlay.resize(window.innerWidth, window.innerHeight)
    sprintResult.resize(window.innerWidth, window.innerHeight)
    restartConfirm.resize(window.innerWidth, window.innerHeight)
  }

  // Main menu — rendered on top of everything; destroyed on first Start action
  let mainMenu: MainMenu | null = new MainMenu(mainMenuContainer, app)
  mainMenu.onExit = handleExit
  mainMenu.onOpenSettings = openSettings
  removeIntroKeyListener = attachIntroKeyListener()
  applySettings(loadSettings())

  const gameOverOverlay = new GameOverOverlay(modalContainer)
  gameOverOverlay.onReturnToMenu = () => navigateToTitle()
  const sprintResult = new SprintResultOverlay(modalContainer)
  const restartConfirm = new RestartConfirm(modalContainer)
  sprintResult.onRetry = () => restartGame()
  sprintResult.onReturnToMenu = () => navigateToTitle()
  // While typing initials, key presses must not become game actions.
  gameOverOverlay.onEntryActiveChange = (active) => keyboard.setSuspended(active)

  // R during a running game asks for confirmation; only S confirms, only N cancels.
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.repeat) return
    const step = restartConfirmStep(restartConfirm.isVisible(), e.code, state.phase)
    if (step.handled) e.preventDefault()
    if (step.open) restartConfirm.show()
    else restartConfirm.hide()
    if (step.restart) restartGame()
  })

  // Resize listener
  window.addEventListener('resize', handleResize)
  // Initial layout
  handleResize()

  // ---------------------------------------------------------------------------
  // Pause blur helpers
  // ---------------------------------------------------------------------------

  /**
   * Append a BlurFilter to the board, piece, and effects containers so the
   * game world appears blurred behind the pause modal.
   *
   * Skipped entirely on Canvas 2D renderer — BlurFilter requires WebGL.
   * Stores each container's original filters array in prePauseFilters so
   * removePauseBlur() can restore them precisely.
   */
  function applyPauseBlur(): void {
    // BlurFilter requires WebGL — skip on Canvas renderer
    if (app.renderer.type === RendererType.CANVAS) return

    const blurStrength = 8
    const targets = [boardContainer, pieceContainer, effectsContainer, uiContainer, touchContainer]

    for (const target of targets) {
      // Capture original filters (may be null, undefined, or an existing array)
      const original = (target.filters as Filter[] | null | undefined) ?? null
      prePauseFilters.set(target, original)

      const blur = new BlurFilter({ strength: blurStrength }) as unknown as Filter
      const existing = original ?? []
      target.filters = [...existing, blur]
    }
  }

  /**
   * Restore every blurred container's original filters array exactly as it
   * was before applyPauseBlur() was called.
   */
  function removePauseBlur(): void {
    for (const [container, original] of prePauseFilters) {
      container.filters = original
    }
    prePauseFilters.clear()
  }

  // ---------------------------------------------------------------------------
  // Pause keyboard listener
  // ---------------------------------------------------------------------------

  /**
   * Attach a keyboard listener that intercepts ArrowUp/Down (navigate options)
   * and Enter (confirm selection) while the pause modal is visible.
   *
   * Returns a teardown function. The caller is responsible for invoking it
   * exactly once when the pause modal is dismissed.
   */
  function attachPauseKeyListener(): () => void {
    const OPTION_COUNT = 3

    const handler = (e: KeyboardEvent): void => {
      if (e.code === 'ArrowUp') {
        e.preventDefault()
        pauseSelectedIndex = (pauseSelectedIndex - 1 + OPTION_COUNT) % OPTION_COUNT
        pauseModal.setSelection(pauseSelectedIndex)
      } else if (e.code === 'ArrowDown') {
        e.preventDefault()
        pauseSelectedIndex = (pauseSelectedIndex + 1) % OPTION_COUNT
        pauseModal.setSelection(pauseSelectedIndex)
      } else if (e.code === 'Enter') {
        e.preventDefault()
        if (pauseSelectedIndex === 0) {
          resumeFromPause()
        } else if (pauseSelectedIndex === 1) {
          restartGame()
        } else {
          navigateToTitle()
        }
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }

  /**
   * Attach a keyboard listener that fires handleExit() when Escape is pressed
   * while in the 'intro' phase (main menu visible).
   *
   * Returns a teardown function. The caller is responsible for invoking it
   * exactly once when the intro phase ends.
   */
  function attachIntroKeyListener(): () => void {
    const handler = (e: KeyboardEvent): void => {
      if (mainMenu?.isShowingRecords() === true) {
        // Records screen open: Escape/Enter go back instead of exiting/starting
        if (e.code === 'Escape' || e.code === 'Enter') {
          e.preventDefault()
          mainMenu.closeRecords()
        }
        return
      }
      if (e.code === 'Escape') {
        e.preventDefault()
        handleExit()
      } else if (e.code === 'KeyS') {
        e.preventDefault()
        mainMenu?.requestSprint()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }

  // ---------------------------------------------------------------------------
  // Resume / navigate actions
  // ---------------------------------------------------------------------------

  /**
   * Resume the game from pause:
   *   1. Remove blur from game-world containers.
   *   2. Hide the pause modal.
   *   3. Remove the pause keyboard listener.
   *   4. Dispatch GameAction.Pause to the engine (toggles paused → playing).
   */
  function resumeFromPause(): void {
    removePauseBlur()
    pauseModal.hide()

    if (removePauseKeyListener !== null) {
      removePauseKeyListener()
      removePauseKeyListener = null
    }

    // Tell the engine to resume — it toggles paused → playing on Pause action.
    const result = updateGameState(state, [GameAction.Pause], LOGIC_TICK_MS)
    state = result.state
    // Keep prevPhase in sync so the loop doesn't re-trigger the justResumed edge.
    prevPhase = state.phase
  }

  /**
   * Restart the game immediately from a fresh state, bypassing the intro splash.
   *
   * Creates a new game in 'playing' phase without showing the splash screen.
   * The HUD remains visible. The splash screen is not recreated.
   */
  function restartGame(): void {
    audioManager.onPhaseChange('intro')    // stop BGM and reset bgmSoundId
    audioManager.onPhaseChange('playing')  // restart BGM from beginning
    removePauseBlur()
    pauseModal.hide()
    sprintResult.hide()
    restartConfirm.hide()

    if (removePauseKeyListener !== null) {
      removePauseKeyListener()
      removePauseKeyListener = null
    }

    // Retry/restart keeps the current mode (Sprint restarts as a fresh Sprint)
    state = freshGame(state.mode)
    prevPhase = state.phase
    hud.updateCombo(state.combo)

    hud.setVisible(true)
  }

  /**
   * Navigate back to the title / main menu screen.
   *
   * Tears down the pause state, hides all overlays, resets engine state,
   * and re-instantiates the MainMenu.
   */
  function navigateToTitle(): void {
    audioManager.onPhaseChange('intro')
    removePauseBlur()
    pauseModal.hide()
    gameOverOverlay.hide()
    sprintResult.hide()
    restartConfirm.hide()

    if (removePauseKeyListener !== null) {
      removePauseKeyListener()
      removePauseKeyListener = null
    }

    state = createGameState()
    prevPhase = state.phase
    hud.updateCombo(state.combo)

    mainMenu = new MainMenu(mainMenuContainer, app)
    mainMenu.onExit = handleExit
    mainMenu.onOpenSettings = openSettings
    fades.fadeIn(mainMenuContainer)
    mainMenu.resize(window.innerWidth, window.innerHeight)
    removeIntroKeyListener = attachIntroKeyListener()

    hud.setVisible(false)
  }

  /**
   * Handle the Exit button action:
   * 1. Attempt window.close() (may be blocked by browser).
   * 2. After 50ms, if the window is still open, show the fallback message.
   */
  function openSettings(): void {
    keyboard.setSuspended(true)
    settingsPanel.show(loadDaily().variants)
  }

  function handleExit(): void {
    window.close()
    setTimeout(() => {
      mainMenu?.showExitFallback()
    }, 50)
  }

  // --- Fixed-timestep game loop ---
  let accumulator = 0
  let lastTime = performance.now()

  // Snapshot for rendering — updated after each logic tick
  let renderState = state

  function loop(now: DOMHighResTimeStamp): void {
    const delta = Math.min(now - lastTime, 200) // clamp to prevent spiral-of-death
    lastTime = now
    accumulator += delta

    // Drain accumulated time in fixed logic steps
    while (accumulator >= LOGIC_TICK_MS) {
      // Collect all actions from this tick
      let bufferedActions = transitionGuard.filter([
        ...keyboard.flush(),
        ...touchInput.flush(),
        ...(mainMenu?.flushActions() ?? []),
      ], now)
      // Records screen open over the menu: nothing may start the game
      const sprintRequested = mainMenu?.takeSprintRequest() ?? false
      if (mainMenu?.isShowingRecords() === true) bufferedActions = []
      if (
        state.phase === 'intro' &&
        sprintRequested &&
        bufferedActions.includes(GameAction.Start)
      ) {
        state = createGameState('sprint')
      }
      const heldActions = [
        ...keyboard.getHeldActions(LOGIC_TICK_MS),
        ...touchInput.getHeldActions(LOGIC_TICK_MS),
      ]

      // Deduplicate: combine buffered + held, remove duplicates
      const allActions = transitionGuard.filter(
        deduplicateActions([...bufferedActions, ...heldActions]),
        now,
      )

      // Notify audio layer of player actions (before engine processes them)
      for (const action of allActions) {
        audioManager.onAction(action)
      }

      // Advance engine
      const phaseBeforeUpdate = state.phase
      const result = tickGame(state, allActions, LOGIC_TICK_MS, restartConfirm.isVisible())
      state = result.state
      renderState = state
      hud.updateCombo(state.combo)
      hud.showPlayNotices(result.events)

      // Detect intro → playing transition: destroy main menu and reveal HUD
      if (phaseBeforeUpdate === 'intro' && state.phase === 'playing') {
        audioManager.onPhaseChange('playing')
        mainMenu?.destroy()
        mainMenu = null
        if (removeIntroKeyListener !== null) {
          removeIntroKeyListener()
          removeIntroKeyListener = null
        }
        hud.setVisible(true)
        fades.fadeIn(uiContainer)
        transitionGuard.begin(now)
      }

      // Pass events to effects renderer and audio layer
      if (result.events.length > 0) {
        effectsRenderer.onEvents(result.events)
        audioManager.onEvents(result.events)
        haptics.onEvents(result.events)
      }

      accumulator -= LOGIC_TICK_MS
    }

    // --- Phase-transition edge detection ---
    const currentPhase = state.phase
    const justPaused = prevPhase !== 'paused' && currentPhase === 'paused'
    const justResumed = prevPhase === 'paused' && currentPhase !== 'paused'

    if (justPaused || justResumed) transitionGuard.begin(now)

    if (justPaused) {
      audioManager.onPhaseChange('paused')
      touchInput.releaseAll()
      // Game just transitioned into pause — show blur and modal
      pauseSelectedIndex = 0
      applyPauseBlur()
      pauseModal.setStats({ playedMs: state.playedMs, pieces: lockedPieceCount(state) })
      pauseModal.show(pauseSelectedIndex)
      fades.fadeIn(modalContainer)
      // Attach key listener; guard against double-attach
      if (removePauseKeyListener === null) {
        removePauseKeyListener = attachPauseKeyListener()
      }
    }

    if (justResumed) {
      audioManager.onPhaseChange('playing')
      // Engine resumed externally (e.g. by pressing Escape in normal keyboard flow)
      // Perform cleanup in case the modal/blur are still active
      removePauseBlur()
      pauseModal.hide()
      if (removePauseKeyListener !== null) {
        removePauseKeyListener()
        removePauseKeyListener = null
      }
    }

    const justGameOver = prevPhase !== 'gameover' && currentPhase === 'gameover'

    if (justGameOver) {
      addLines(state.lines)
      transitionGuard.begin(now)
      fades.fadeIn(modalContainer)
    }

    if (justGameOver && state.mode === 'sprint') {
      // Sprint: never touches the score table; a time is saved only on completion
      const timeMs = state.sprintDone ? state.elapsedMs : null
      const submit =
        timeMs !== null
          ? submitSprintTime(timeMs)
          : { isRecord: false, best: loadBestTime() }
      sprintResult.show({ timeMs, bestMs: submit.best, isRecord: submit.isRecord })
    } else if (justGameOver) {
      gameOverOverlay.show(state.score, state.lines, {
        pieceCounts: state.pieceCounts,
        lineClears: state.lineClears,
      })
    }

    prevPhase = currentPhase

    // Render at native display rate (background animates in every phase)
    backgroundRenderer.tick(delta)
    boardGlow.update(renderState)
    boardRenderer.update(renderState)
    pieceRenderer.update(renderState)
    hud.update(renderState)

    // Advance effect animations (every render frame)
    effectsRenderer.tick(delta)
    fades.tick(delta)

    requestAnimationFrame(loop)
  }

  requestAnimationFrame(loop)
}

/**
 * Deduplicate an array of GameActions, preserving order of first occurrence.
 * Ensures that if both keyboard and touch emit the same action, it's only
 * processed once per tick.
 */
function deduplicateActions(actions: GameAction[]): GameAction[] {
  const seen = new Set<GameAction>()
  const result: GameAction[] = []
  for (const action of actions) {
    if (!seen.has(action)) {
      seen.add(action)
      result.push(action)
    }
  }
  return result
}

// Bootstrap
main().catch((err) => {
  console.error('Fatal error in main:', err)
})
