// @vitest-environment node

import { Container, Graphics } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { BOARD_COLS, emptyBoard, setCell } from '../../engine/board.js'
import type { Board } from '../../engine/board.js'
import { updateGameState } from '../../engine/gameState.js'
import type { ActivePiece, GameState } from '../../engine/gameState.js'
import { initialGravityState, LOCK_DELAY_MS } from '../../engine/gravity.js'
import { GameAction } from '../../engine/types.js'
import { BoardRenderer, CELL_COLORS } from '../../renderer/boardRenderer.js'
import { PieceRenderer } from '../../renderer/pieceRenderer.js'

const CELL_SIZE = 24
const I_PIECE: ActivePiece = { type: 'I', row: 0, col: 3, rotation: 0 }

function playingState(board: Board = emptyBoard(), activePiece = I_PIECE): GameState {
  return {
    board,
    activePiece,
    nextPiece: 'O',
    score: 0,
    level: 1,
    startLevel: 1,
    lines: 0,
    combo: 0,
    backToBack: false,
    lastActionRotation: false,
    phase: 'playing',
    gravityState: initialGravityState(),
    pieceBag: ['T'],
    holdPiece: null,
    holdUsed: false,
    pieceCounts: { I: 0, O: 0, T: 0, S: 0, Z: 0, J: 0, L: 0 },
    lineClears: { 1: 0, 2: 0, 3: 0, 4: 0 },
    mode: 'normal',
    elapsedMs: 0,
    timerStarted: false,
    sprintDone: false,
  }
}

function createRenderers() {
  const stage = new Container()
  const boardLayer = stage.addChild(new Container())
  const pieceLayer = stage.addChild(new Container())
  const boardRenderer = new BoardRenderer(boardLayer)
  const pieceRenderer = new PieceRenderer(pieceLayer)
  boardRenderer.resize(CELL_SIZE, 0, 0)
  pieceRenderer.resize(CELL_SIZE, 0, 0)

  return {
    render(state: GameState) {
      boardRenderer.update(state)
      pieceRenderer.update(state)

      const locked = drawnCells(boardLayer, 1)
      const pieces = drawnCells(pieceLayer)
      return {
        locked,
        ghost: pieces.filter(({ alpha }) => alpha < 1),
        active: pieces.filter(({ alpha }) => alpha === 1),
        pieces,
      }
    },
  }
}

function drawnCells(layer: Container, skip = 0) {
  return layer.getChildAt(0).children.slice(skip).flatMap((child) => {
    if (!(child instanceof Graphics)) return []
    const fill = child.context.instructions.find(({ action }) => action === 'fill')
    if (fill?.action !== 'fill') return []

    return [{
      row: (child.bounds.minY - 1) / CELL_SIZE,
      col: (child.bounds.minX - 1) / CELL_SIZE,
      color: fill.data.style.color,
      alpha: child.alpha * fill.data.style.alpha,
    }]
  })
}

describe('piece ghost', () => {
  it.each([
    { surface: 'an empty board', board: emptyBoard(), landingRow: 19 },
    { surface: 'locked blocks', board: setCell(emptyBoard(), 17, 5, 5), landingRow: 16 },
  ])('C1 matches the hard drop on $surface at 30% opacity', ({ board, landingRow }) => {
    const state = playingState(board)
    const { ghost } = createRenderers().render(state)
    const dropped = updateGameState(state, [GameAction.HardDrop], 0).state
    const added = Array.from(dropped.board.keys()).filter((index) => state.board[index] !== dropped.board[index])

    expect(ghost).toEqual([3, 4, 5, 6].map((col) => ({
      row: landingRow, col, color: CELL_COLORS[1], alpha: 0.3,
    })))
    expect(ghost.map(({ row, col }) => row * BOARD_COLS + col)).toEqual(added)
    expect(added.map((index) => dropped.board[index])).toEqual([1, 1, 1, 1])
  })

  it('C1 draws the ghost below the active piece when their cells overlap', () => {
    const piece: ActivePiece = { ...I_PIECE, row: 15, rotation: 1 }
    const { pieces } = createRenderers().render(playingState(emptyBoard(), piece))

    const sharedCell = pieces.filter(({ row, col }) => row === 16 && col === 5)
    expect(sharedCell.map(({ alpha }) => alpha)).toEqual([0.3, 1])
  })

  it('C2 follows a lateral move and a rotation on the next render', () => {
    const { render } = createRenderers()
    const initial = playingState()
    expect(render(initial).ghost.map(({ row, col }) => [row, col])).toEqual([
      [19, 3], [19, 4], [19, 5], [19, 6],
    ])

    const moved = updateGameState(initial, [GameAction.MoveRight], 0).state
    expect(render(moved).ghost.map(({ row, col }) => [row, col])).toEqual([
      [19, 4], [19, 5], [19, 6], [19, 7],
    ])

    const rotated = updateGameState(moved, [GameAction.RotateCW], 0).state
    expect(render(rotated).ghost.map(({ row, col }) => [row, col])).toEqual([
      [16, 6], [17, 6], [18, 6], [19, 6],
    ])
  })

  it('C3 leaves locked cells visible while drawing the ghost in free cells', () => {
    const board = setCell(setCell(emptyBoard(), 18, 3, 5), 19, 5, 7)
    const { render } = createRenderers()
    const state = playingState(board)

    for (const frame of [state, updateGameState(state, [GameAction.MoveRight], 0).state]) {
      const { locked, ghost } = render(frame)
      expect(locked).toEqual([
        { row: 18, col: 3, color: CELL_COLORS[5], alpha: 1 },
        { row: 19, col: 5, color: CELL_COLORS[7], alpha: 1 },
      ])
      expect(ghost).toHaveLength(4)
      expect(ghost.map(({ row, col }) => board[row * BOARD_COLS + col])).toEqual([0, 0, 0, 0])
    }
  })

  it.each([
    { surface: 'the floor', board: emptyBoard(), landingRow: 19 },
    { surface: 'locked blocks', board: setCell(emptyBoard(), 18, 3, 5), landingRow: 17 },
  ])('C4 hides the ghost at $surface and previews the next piece', ({ board, landingRow }) => {
    const { render } = createRenderers()
    const state = playingState(board, { ...I_PIECE, row: landingRow - 1 })
    expect(render(state).ghost).toHaveLength(4)

    const landed = updateGameState(state, [GameAction.SoftDrop], 50).state
    expect(landed.activePiece).toEqual({ ...I_PIECE, row: landingRow })
    expect(landed.board).toEqual(board)
    const landingFrame = render(landed)
    expect(landingFrame.ghost).toEqual([])
    expect(landingFrame.active).toHaveLength(4)

    const spawned = updateGameState(landed, [], LOCK_DELAY_MS).state
    expect(spawned.activePiece?.type).toBe('O')
    expect(render(spawned).ghost).toEqual([
      { row: landingRow - 2, col: 4, color: CELL_COLORS[2], alpha: 0.3 },
      { row: landingRow - 2, col: 5, color: CELL_COLORS[2], alpha: 0.3 },
      { row: landingRow - 1, col: 4, color: CELL_COLORS[2], alpha: 0.3 },
      { row: landingRow - 1, col: 5, color: CELL_COLORS[2], alpha: 0.3 },
    ])
  })
})
