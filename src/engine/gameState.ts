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
import { isTSpin } from './tSpin.js'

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
  /** Consecutive locked pieces that cleared at least one line. */
  combo: number
  /** True when the last line clear was a "difficult" one (Tetris or T-Spin with lines): a B2B chain is open. */
  backToBack: boolean
  /** True while the last successful action on the falling piece was a rotation (T-Spin precondition). */
  lastActionRotation: boolean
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

export type GameMode = 'normal' | 'sprint' | 'zen'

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
function scoreForLines(count: number, level: number, tSpin = false): number {
  const multipliers = tSpin ? [400, 800, 1200, 1600] : [0, 100, 300, 500, 800]
  return (multipliers[count] ?? 0) * level
}

/** Back-to-Back multiplier applied to a difficult clear that follows another one. */
export const BACK_TO_BACK_MULTIPLIER = 1.5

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
    combo: 0,
    backToBack: false,
    lastActionRotation: false,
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
  if (state.mode === 'sprint') return applySprintRules(state, actions, dtMs, result)
  if (state.mode === 'zen') return applyZenRules(state, result)
  return result
}

/**
 * Zen layer over the normal step: a top-out never ends the game. The board is
 * emptied and play continues with the next piece.
 */
function applyZenRules(
  before: GameState,
  result: { state: GameState; events: GameEvent[] }
): { state: GameState; events: GameEvent[] } {
  if (before.phase !== 'playing' || result.state.phase !== 'gameover') return result
  const s = result.state
  const draw = drawFromBag(s.pieceBag)
  const piece = spawnPiece(s.nextPiece)
  return {
    state: {
      ...s,
      board: emptyBoard(),
      activePiece: piece,
      nextPiece: draw.type,
      pieceBag: draw.bag,
      phase: 'playing',
      gravityState: initialGravityState(),
      holdUsed: false,
      lastActionRotation: false,
      pieceCounts: bumpCount(s.pieceCounts, piece.type),
    },
    events: result.events.filter((e) => e.type !== 'game-over'),
  }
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
      lastActionRotation: false,
      // Only a fresh piece (taken from NEXT) counts; swapping the held piece back does not.
      pieceCounts: state.holdPiece === null ? bumpCount(state.pieceCounts, incoming) : state.pieceCounts,
    }
    if (isCollision(state.board, getCells(newPiece))) {
      events.push({ type: 'game-over' })
      return { state: { ...held, activePiece: null, phase: 'gameover' }, events }
    }
    return { state: held, events }
  }

  const board = state.board
  let piece = state.activePiece
  let gravityState = state.gravityState
  const softDrop = actions.includes(GameAction.SoftDrop)
  let lastRotation = state.lastActionRotation

  // --- Process rotation actions ---
  if (actions.includes(GameAction.RotateCW)) {
    const rotated = tryRotate(board, piece, 'CW')
    if (rotated !== null) {
      piece = rotated
      lastRotation = true
      gravityState = resetLockTimer(gravityState)
    }
  } else if (actions.includes(GameAction.RotateCCW)) {
    const rotated = tryRotate(board, piece, 'CCW')
    if (rotated !== null) {
      piece = rotated
      lastRotation = true
      gravityState = resetLockTimer(gravityState)
    }
  }

  // --- Process lateral movement ---
  if (actions.includes(GameAction.MoveLeft)) {
    const movedLeft: ActivePiece = { ...piece, col: piece.col - 1 }
    if (!isCollision(board, getCells(movedLeft))) {
      piece = movedLeft
      lastRotation = false
      gravityState = resetLockTimer(gravityState)
    }
  }
  if (actions.includes(GameAction.MoveRight)) {
    const movedRight: ActivePiece = { ...piece, col: piece.col + 1 }
    if (!isCollision(board, getCells(movedRight))) {
      piece = movedRight
      lastRotation = false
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
    if (dropRow !== piece.row) lastRotation = false
    piece = { ...piece, row: dropRow }
  } else {
    const gravity = applyGravity(gravityState, board, piece, dtMs, state.level, softDrop)
    if (gravity.piece.row !== piece.row) lastRotation = false
    if (!gravity.locked) {
      return {
        state: {
          ...state,
          activePiece: gravity.piece,
          gravityState: gravity.gravityState,
          lastActionRotation: lastRotation,
        },
        events,
      }
    }
    piece = gravity.piece
  }

  return lockPieceAndAdvance(state, piece, events, lastRotation)
}

function lockPieceAndAdvance(
  state: GameState,
  piece: ActivePiece,
  events: GameEvent[],
  lastRotation: boolean
): { state: GameState; events: GameEvent[] } {
  // T-Spin is judged against the board BEFORE the piece is locked and rows cleared.
  const tSpin = lastRotation && isTSpin(state.board, piece)
  let board = lockPieceOntoBoard(state.board, piece)
  events.push({ type: 'piece-lock', payload: { tSpin } })

  const fullRows = detectFullRows(board)
  const clearedCount = fullRows.length
  let { score, lines, level, lineClears } = state
  let combo = 0
  let backToBack = state.backToBack

  if (clearedCount === 0 && tSpin) {
    score += scoreForLines(0, level, true)
  }

  if (clearedCount > 0) {
    board = clearRows(board, fullRows)
    combo = state.combo + 1
    const difficult = tSpin || clearedCount === 4
    let lineScore = scoreForLines(clearedCount, level, tSpin)
    const b2bBonus = difficult && state.backToBack
    if (b2bBonus) lineScore = Math.floor(lineScore * BACK_TO_BACK_MULTIPLIER)
    backToBack = difficult
    score += lineScore + 50 * (combo - 1) * level
    lines += clearedCount
    lineClears = bumpLineClear(lineClears, clearedCount)
    events.push({ type: 'line-clear', payload: { count: clearedCount, rows: fullRows, tSpin, backToBack: b2bBonus } })

    const newLevel = Math.floor(lines / 10) + 1
    if (newLevel > level) {
      level = newLevel
      events.push({ type: 'level-up', payload: { level } })
    }
  }

  const draw = drawFromBag(state.pieceBag)
  const newPiece = spawnPiece(state.nextPiece)
  const nextState: GameState = {
    ...state,
    board,
    nextPiece: draw.type,
    score,
    level,
    lines,
    combo,
    backToBack,
    lastActionRotation: false,
    lineClears,
    gravityState: initialGravityState(),
    pieceBag: draw.bag,
  }

  if (isCollision(board, getCells(newPiece))) {
    events.push({ type: 'game-over' })
    return { state: { ...nextState, activePiece: null, phase: 'gameover' }, events }
  }

  return {
    state: {
      ...nextState,
      activePiece: newPiece,
      holdUsed: false,
      pieceCounts: bumpCount(state.pieceCounts, newPiece.type),
    },
    events,
  }
}
