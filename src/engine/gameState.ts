/**
 * Game state machine — the top-level pure engine API.
 *
 * updateGameState() composes all engine modules into a single pure function
 * that advances the game by one logic tick. Same inputs always produce the
 * same outputs (no side effects, no module-level mutable state).
 */

import type { PieceType, Rotation, GameEvent } from './types.js'
import { GameAction } from './types.js'
import { BOARD_COLS, BOARD_ROWS, emptyBoard, setCell, isCollision } from './board.js'
import type { Board } from './board.js'
import { PIECE_COLORS, getSpawnPosition } from './pieces.js'
import type { ActivePiece } from './rotation.js'
import { tryRotate, getCells } from './rotation.js'
import type { GravityState } from './gravity.js'
import { applyGravity, initialGravityState, resetLockTimer } from './gravity.js'
import { detectFullRows, clearRows } from './lineClear.js'

// Re-export ActivePiece for consumers
export type { ActivePiece }

/** All 7 piece types in order — used for bag randomizer. */
const ALL_PIECE_TYPES: PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L']

/** The complete game state snapshot. Immutable — never mutate directly. */
export interface GameState {
  board: Board
  activePiece: ActivePiece | null
  nextPiece: PieceType
  score: number
  level: number
  lines: number
  phase: 'intro' | 'playing' | 'paused' | 'gameover'
  gravityState: GravityState
  /** 7-bag randomizer queue. Stored in state for purity (no module-level vars). */
  pieceBag: PieceType[]
  /** Piece stored in the hold slot, or null when empty. */
  holdPiece: PieceType | null
  /** True once the current falling piece has been held (one hold per piece). */
  holdUsed: boolean
  /** Pieces that have become the active piece this game, per type. */
  pieceCounts: PieceCounts
  /** Line-clear plays this game, by lines cleared at once (1-4). */
  lineClears: LineClearCounts
  /** 'normal' = classic game; 'sprint' = clear SPRINT_LINES lines as fast as possible. */
  mode: GameMode
  /** Sprint only: milliseconds elapsed since the first move/fall of the first piece. */
  elapsedMs: number
  /** Sprint only: true once the stopwatch has started. */
  timerStarted: boolean
  /** Sprint only: true when the game ended by reaching SPRINT_LINES (not a top-out). */
  sprintDone: boolean
}

export type GameMode = 'normal' | 'sprint'

/** Lines to clear to finish a Sprint. */
export const SPRINT_LINES = 40

/** Number of line-clear plays per size: 1 = single, 2 = double, 3 = triple, 4 = quadruple. */
export type LineClearCounts = Record<1 | 2 | 3 | 4, number>

function emptyLineClears(): LineClearCounts {
  return { 1: 0, 2: 0, 3: 0, 4: 0 }
}

function bumpLineClear(counts: LineClearCounts, n: number): LineClearCounts {
  const k = Math.min(4, Math.max(1, n)) as 1 | 2 | 3 | 4
  return { ...counts, [k]: counts[k] + 1 }
}

/** Number of pieces spawned per type in the current game. */
export type PieceCounts = Record<PieceType, number>

function emptyPieceCounts(): PieceCounts {
  return { I: 0, O: 0, T: 0, S: 0, Z: 0, J: 0, L: 0 }
}

function bumpCount(counts: PieceCounts, type: PieceType): PieceCounts {
  return { ...counts, [type]: counts[type] + 1 }
}

/**
 * Fisher-Yates shuffle — returns a new shuffled array, does not mutate input.
 * Uses Math.random() — deterministic for testing if seeded (but for this game
 * that level of determinism isn't required per spec).
 */
function shuffleBag(bag: PieceType[]): PieceType[] {
  const arr = [...bag]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const temp = arr[i]
    const jVal = arr[j]
    if (temp !== undefined && jVal !== undefined) {
      arr[i] = jVal
      arr[j] = temp
    }
  }
  return arr
}

/**
 * Draw the next piece from the bag. If the bag is empty, generate a new
 * shuffled bag first. Returns the drawn piece type and the updated bag.
 */
function drawFromBag(bag: PieceType[]): { type: PieceType; bag: PieceType[] } {
  let currentBag = bag
  if (currentBag.length === 0) {
    currentBag = shuffleBag(ALL_PIECE_TYPES)
  }
  const type = currentBag[0]!
  return { type, bag: currentBag.slice(1) }
}

/**
 * Spawn a new active piece of the given type at its standard spawn position.
 */
function spawnPiece(type: PieceType): ActivePiece {
  const spawn = getSpawnPosition(type)
  return {
    type,
    rotation: 0 as Rotation,
    row: spawn.row,
    col: spawn.col,
  }
}

/**
 * Lock the active piece onto the board. Returns the new board with the piece
 * cells filled with the piece's color index.
 */
function lockPieceOntoBoard(board: Board, piece: ActivePiece): Board {
  const cells = getCells(piece)
  const colorIndex = PIECE_COLORS[piece.type]
  let newBoard = board
  for (const [row, col] of cells) {
    // Only lock cells within board bounds
    if (row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS) {
      newBoard = setCell(newBoard, row, col, colorIndex)
    }
  }
  return newBoard
}

/**
 * Score points for cleared lines (per Guideline scoring):
 * 1 line = 100 × level, 2 = 300 × level, 3 = 500 × level, 4 = 800 × level
 */
function scoreForLines(count: number, level: number): number {
  const multipliers = [0, 100, 300, 500, 800]
  return (multipliers[count] ?? 0) * level
}

/**
 * Create the initial game state. Spawns the first active piece immediately.
 */
export function createGameState(mode: GameMode = 'normal'): GameState {
  // Start the bag and draw the first two pieces
  const initialBag = shuffleBag(ALL_PIECE_TYPES)
  const { type: firstType, bag: bag1 } = drawFromBag(initialBag)
  const { type: nextType, bag: bag2 } = drawFromBag(bag1)

  const activePiece = spawnPiece(firstType)

  return {
    board: emptyBoard(),
    activePiece,
    nextPiece: nextType,
    score: 0,
    level: 1,
    lines: 0,
    phase: 'intro',
    gravityState: initialGravityState(),
    pieceBag: bag2,
    holdPiece: null,
    holdUsed: false,
    pieceCounts: emptyPieceCounts(),
    lineClears: emptyLineClears(),
    mode,
    elapsedMs: 0,
    timerStarted: false,
    sprintDone: false,
  }
}

/**
 * Advance the game by one logic tick.
 *
 * This is the single public engine API. It is a pure function:
 * the same inputs always produce the same outputs.
 *
 * Action handling order:
 * 1. Non-playing phase: only handle Pause
 * 2. Process Pause action
 * 3. Process RotateCW / RotateCCW
 * 4. Process MoveLeft / MoveRight
 * 5. Process HardDrop
 * 6. Apply gravity + soft-drop
 * 7. Lock piece if gravity says to
 * 8. Detect and clear full lines
 * 9. Spawn next piece (or game-over if blocked)
 */
export function updateGameState(
  state: GameState,
  actions: GameAction[],
  dtMs: number
): { state: GameState; events: GameEvent[] } {
  const result = stepGameState(state, actions, dtMs)
  return state.mode === 'sprint' ? applySprintRules(state, actions, dtMs, result) : result
}

/** Actions that count as "the first move" for starting the Sprint stopwatch. */
const TIMER_START_ACTIONS: GameAction[] = [
  GameAction.MoveLeft,
  GameAction.MoveRight,
  GameAction.RotateCW,
  GameAction.RotateCCW,
  GameAction.SoftDrop,
  GameAction.HardDrop,
  GameAction.Hold,
]

/**
 * Sprint layer over the normal step: fixed level 1 (gravity of level 1, no
 * level-ups), stopwatch, and finish as soon as the piece that completes
 * SPRINT_LINES locks (the clock stops on that very tick).
 */
function applySprintRules(
  before: GameState,
  actions: GameAction[],
  dtMs: number,
  result: { state: GameState; events: GameEvent[] }
): { state: GameState; events: GameEvent[] } {
  if (before.phase !== 'playing') return result
  let next = result.state
  if (next.phase === 'paused') return result // pause freezes the stopwatch

  let events = result.events.filter((e) => e.type !== 'level-up')
  const moved =
    actions.some((a) => TIMER_START_ACTIONS.includes(a)) ||
    events.some((e) => e.type === 'piece-lock') ||
    next.activePiece?.row !== before.activePiece?.row
  const timerStarted = before.timerStarted || moved
  next = {
    ...next,
    level: 1,
    timerStarted,
    elapsedMs: before.elapsedMs + (timerStarted ? dtMs : 0),
  }

  if (next.lines >= SPRINT_LINES) {
    events = events.filter((e) => e.type !== 'game-over')
    next = { ...next, activePiece: null, phase: 'gameover', sprintDone: true }
  }
  return { state: next, events }
}

function stepGameState(
  state: GameState,
  actions: GameAction[],
  dtMs: number
): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []

  // --- Phase guard ---
  if (state.phase === 'intro') {
    if (actions.includes(GameAction.Start)) {
      // The first piece becomes active when the game starts: count it now.
      const first = state.activePiece
      const pieceCounts = first ? bumpCount(state.pieceCounts, first.type) : state.pieceCounts
      return { state: { ...state, phase: 'playing', pieceCounts }, events }
    }
    return { state, events }
  }

  if (state.phase === 'gameover') {
    return { state, events }
  }

  if (state.phase === 'paused') {
    if (actions.includes(GameAction.Pause)) {
      return { state: { ...state, phase: 'playing' }, events }
    }
    return { state, events }
  }

  // --- state.phase === 'playing' ---

  // Handle pause action
  if (actions.includes(GameAction.Pause)) {
    return { state: { ...state, phase: 'paused' }, events }
  }

  // If there's no active piece, there's nothing to do
  if (state.activePiece === null) {
    return { state, events }
  }

  // --- Hold: swap/store the falling piece, once per falling piece ---
  if (actions.includes(GameAction.Hold) && !state.holdUsed) {
    const current = state.activePiece.type
    let incoming: PieceType
    let nextPiece = state.nextPiece
    let pieceBag = state.pieceBag
    if (state.holdPiece === null) {
      // First hold: NEXT becomes the falling piece, queue advances
      incoming = nextPiece
      const draw = drawFromBag(pieceBag)
      nextPiece = draw.type
      pieceBag = draw.bag
    } else {
      incoming = state.holdPiece
    }
    const newPiece = spawnPiece(incoming)
    const held: GameState = {
      ...state,
      activePiece: newPiece,
      nextPiece,
      pieceBag,
      holdPiece: current,
      holdUsed: true,
      gravityState: initialGravityState(),
      // Only a fresh piece (taken from NEXT) counts; swapping the held piece back does not.
      pieceCounts: state.holdPiece === null ? bumpCount(state.pieceCounts, incoming) : state.pieceCounts,
    }
    if (isCollision(state.board, getCells(newPiece))) {
      events.push({ type: 'game-over' })
      return { state: { ...held, activePiece: null, phase: 'gameover' }, events }
    }
    return { state: held, events }
  }

  let board = state.board
  let piece = state.activePiece
  let gravityState = state.gravityState
  let score = state.score
  let level = state.level
  let lines = state.lines
  let lineClears = state.lineClears
  let pieceBag = state.pieceBag
  let nextPiece = state.nextPiece

  const softDrop = actions.includes(GameAction.SoftDrop)

  // --- Process rotation actions ---
  if (actions.includes(GameAction.RotateCW)) {
    const rotated = tryRotate(board, piece, 'CW')
    if (rotated !== null) {
      piece = rotated
      gravityState = resetLockTimer(gravityState)
    }
  } else if (actions.includes(GameAction.RotateCCW)) {
    const rotated = tryRotate(board, piece, 'CCW')
    if (rotated !== null) {
      piece = rotated
      gravityState = resetLockTimer(gravityState)
    }
  }

  // --- Process lateral movement ---
  if (actions.includes(GameAction.MoveLeft)) {
    const movedLeft: ActivePiece = { ...piece, col: piece.col - 1 }
    if (!isCollision(board, getCells(movedLeft))) {
      piece = movedLeft
      gravityState = resetLockTimer(gravityState)
    }
  }
  if (actions.includes(GameAction.MoveRight)) {
    const movedRight: ActivePiece = { ...piece, col: piece.col + 1 }
    if (!isCollision(board, getCells(movedRight))) {
      piece = movedRight
      gravityState = resetLockTimer(gravityState)
    }
  }

  // --- Process hard drop ---
  if (actions.includes(GameAction.HardDrop)) {
    // Drop piece to the lowest valid row
    let dropRow = piece.row
    while (!isCollision(board, getCells({ ...piece, row: dropRow + 1 }))) {
      dropRow++
    }
    piece = { ...piece, row: dropRow }

    // Lock immediately
    board = lockPieceOntoBoard(board, piece)
    events.push({ type: 'piece-lock' })

    // Check for line clears
    const fullRows = detectFullRows(board)
    if (fullRows.length > 0) {
      board = clearRows(board, fullRows)
      const clearedCount = fullRows.length
      const pointsGained = scoreForLines(clearedCount, level)
      score += pointsGained
      lines += clearedCount
      lineClears = bumpLineClear(lineClears, clearedCount)

      events.push({ type: 'line-clear', payload: { count: clearedCount, rows: fullRows } })

      // Check level up
      const prevLevel = level
      const newLevel = Math.floor(lines / 10) + 1
      if (newLevel > prevLevel) {
        level = newLevel
        events.push({ type: 'level-up', payload: { level } })
      }
    }

    // Spawn next piece
    const draw = drawFromBag(pieceBag)
    pieceBag = draw.bag
    const newPieceType = nextPiece
    nextPiece = draw.type
    const newPiece = spawnPiece(newPieceType)

    if (isCollision(board, getCells(newPiece))) {
      // Game over — spawn position occupied
      events.push({ type: 'game-over' })
      return {
        state: {
          ...state,
          board,
          activePiece: null,
          nextPiece,
          score,
          level,
          lines,
          lineClears,
          phase: 'gameover',
          gravityState: initialGravityState(),
          pieceBag,
        },
        events,
      }
    }

    return {
      state: {
        ...state,
        board,
        activePiece: newPiece,
        nextPiece,
        score,
        level,
        lines,
        lineClears,
        phase: 'playing',
        gravityState: initialGravityState(),
        pieceBag,
        holdUsed: false,
        pieceCounts: bumpCount(state.pieceCounts, newPieceType),
      },
      events,
    }
  }

  // --- Apply gravity ---
  const gravResult = applyGravity(gravityState, board, piece, dtMs, level, softDrop)
  piece = gravResult.piece
  gravityState = gravResult.gravityState
  const shouldLock = gravResult.locked

  if (shouldLock) {
    // Lock piece onto board
    board = lockPieceOntoBoard(board, piece)
    events.push({ type: 'piece-lock' })

    // Detect and clear full lines
    const fullRows = detectFullRows(board)
    if (fullRows.length > 0) {
      board = clearRows(board, fullRows)
      const clearedCount = fullRows.length
      const pointsGained = scoreForLines(clearedCount, level)
      score += pointsGained
      lines += clearedCount
      lineClears = bumpLineClear(lineClears, clearedCount)

      events.push({ type: 'line-clear', payload: { count: clearedCount, rows: fullRows } })

      // Check level up
      const prevLevel = level
      const newLevel = Math.floor(lines / 10) + 1
      if (newLevel > prevLevel) {
        level = newLevel
        events.push({ type: 'level-up', payload: { level } })
      }
    }

    // Spawn next piece
    const draw = drawFromBag(pieceBag)
    pieceBag = draw.bag
    const newPieceType = nextPiece
    nextPiece = draw.type
    const newPiece = spawnPiece(newPieceType)

    if (isCollision(board, getCells(newPiece))) {
      // Game over — spawn position occupied
      events.push({ type: 'game-over' })
      return {
        state: {
          ...state,
          board,
          activePiece: null,
          nextPiece,
          score,
          level,
          lines,
          lineClears,
          phase: 'gameover',
          gravityState: initialGravityState(),
          pieceBag,
        },
        events,
      }
    }

    return {
      state: {
        ...state,
        board,
        activePiece: newPiece,
        nextPiece,
        score,
        level,
        lines,
        lineClears,
        phase: 'playing',
        gravityState: initialGravityState(),
        pieceBag,
        holdUsed: false,
        pieceCounts: bumpCount(state.pieceCounts, newPieceType),
      },
      events,
    }
  }

  // No lock event — return updated state
  return {
    state: {
      ...state,
      board,
      activePiece: piece,
      nextPiece,
      score,
      level,
      lines,
      lineClears,
      gravityState,
      pieceBag,
    },
    events,
  }
}
