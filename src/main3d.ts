import { createGame, hardDrop, move, rotate, step } from './engine3d/game.js'
import { defaultCamera, screenToWell } from './renderer3d/camera.js'
import { renderGame } from './renderer3d/render.js'

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!
let game = createGame()
const cam = defaultCamera()

function resize(): void {
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
}
window.addEventListener('resize', resize)
resize()

function move2(dir: 'left' | 'right' | 'away' | 'toward'): void {
  const [dx, dz] = screenToWell(dir, cam.yawQuarter)
  move(game, dx, dz)
}

window.addEventListener('keydown', (e) => {
  switch (e.code) {
    case 'ArrowLeft': move2('left'); break
    case 'ArrowRight': move2('right'); break
    case 'ArrowUp': move2('away'); break
    case 'ArrowDown': move2('toward'); break
    case 'ShiftLeft': case 'ShiftRight': step(game); break
    case 'Space': hardDrop(game); break
    case 'KeyA': rotate(game, 'y', -1); break
    case 'KeyD': rotate(game, 'y', 1); break
    case 'KeyW': rotate(game, 'x', -1); break
    case 'KeyS': rotate(game, 'x', 1); break
    case 'KeyZ': rotate(game, 'z', -1); break
    case 'KeyX': rotate(game, 'z', 1); break
    case 'KeyQ': cam.yawQuarter = (cam.yawQuarter + 3) % 4; break
    case 'KeyE': cam.yawQuarter = (cam.yawQuarter + 1) % 4; break
    case 'KeyR': game = createGame(); break
    default: return
  }
  e.preventDefault()
})

let last = performance.now()
let acc = 0
function frame(now: number): void {
  acc += now - last
  last = now
  const interval = Math.max(120, 800 - game.layersCleared * 60)
  while (acc >= interval) {
    acc -= interval
    step(game)
  }
  renderGame(ctx, game, cam, canvas.width, canvas.height)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
