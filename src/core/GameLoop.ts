export type FrameCallback = (deltaTime: number) => void

export class GameLoop {
  private readonly onFrame: FrameCallback
  private readonly maxDeltaTime: number
  private animationFrameId: number | null = null
  private previousTime = 0

  constructor(onFrame: FrameCallback, maxDeltaTime: number) {
    this.onFrame = onFrame
    this.maxDeltaTime = maxDeltaTime
  }

  start(): void {
    if (this.animationFrameId !== null) return
    this.previousTime = performance.now()
    this.animationFrameId = requestAnimationFrame(this.tick)
  }

  stop(): void {
    if (this.animationFrameId === null) return
    cancelAnimationFrame(this.animationFrameId)
    this.animationFrameId = null
  }

  private readonly tick = (time: number): void => {
    const deltaTime = Math.min((time - this.previousTime) / 1000, this.maxDeltaTime)
    this.previousTime = time
    this.onFrame(deltaTime)
    if (this.animationFrameId !== null) this.animationFrameId = requestAnimationFrame(this.tick)
  }
}
