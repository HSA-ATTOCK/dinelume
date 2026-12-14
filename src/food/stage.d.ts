export interface Stage {
  show(id: string, way?: number): Promise<void>; warm(ids: string[]): void; replay(): void; pause(v: boolean): void; point(x: number, y: number): void; dispose(): void
}
export function createStage(canvas: HTMLCanvasElement, options?: { still?: boolean }): Stage
