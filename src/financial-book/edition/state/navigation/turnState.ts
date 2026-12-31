import { FINANCIAL_BOOK_GEOMETRY } from "../config";

/** One active physical sheet packet and one bounded destination, independent of render timing. */
export interface BookPhysicalConfig {
  spreadCount: number;
  initialLeftSheets: number;
  initialRightSheets: number;
  sheetThickness: number;
  durationSeconds: number;
}

export const DEFAULT_BOOK_PHYSICS = {
  initialLeftSheets: FINANCIAL_BOOK_GEOMETRY.initialLeftSheets,
  initialRightSheets: FINANCIAL_BOOK_GEOMETRY.initialRightSheets,
  sheetThickness: FINANCIAL_BOOK_GEOMETRY.sheetThickness,
  durationSeconds: FINANCIAL_BOOK_GEOMETRY.durationSeconds,
} as const;

export interface ActiveBookTurn {
  /** Packet front is low.right; packet back is high.left. Endpoints never change in flight. */
  low: number;
  high: number;
  origin: number;
  progress: number;
  direction: 1 | -1;
}

export interface BookTurnFrame {
  settledSpread: number;
  targetSpread: number;
  active: ActiveBookTurn | null;
  leftSpread: number;
  rightSpread: number;
  leftStackSheets: number;
  rightStackSheets: number;
  detachedSheets: number;
}

function validConfig(config: BookPhysicalConfig): void {
  if (!Number.isInteger(config.spreadCount) || config.spreadCount < 1) throw new Error("The book needs at least one spread.");
  if (!Number.isInteger(config.initialLeftSheets) || config.initialLeftSheets < 1) throw new Error("Invalid left page stack.");
  if (!Number.isInteger(config.initialRightSheets) || config.initialRightSheets < config.spreadCount) throw new Error("Right page stack cannot hold the configured spreads.");
  if (!(Number.isFinite(config.sheetThickness) && config.sheetThickness > 0)) throw new Error("Invalid paper thickness.");
  if (!(Number.isFinite(config.durationSeconds) && config.durationSeconds > 0)) throw new Error("Invalid turn duration.");
}

export class BookTurnState {
  readonly config: Readonly<BookPhysicalConfig>;
  private settled = 0;
  private target = 0;
  private turn: ActiveBookTurn | null = null;

  constructor(config: BookPhysicalConfig, initialSpread = 0) {
    validConfig(config);
    this.config = Object.freeze({ ...config });
    this.settled = this.target = this.clamp(initialSpread);
  }

  private clamp(spread: number): number {
    return Number.isFinite(spread) ? Math.max(0, Math.min(this.config.spreadCount - 1, Math.trunc(spread))) : 0;
  }

  /**
   * Re-seat a resting book on a spread without a turn, as when a closed book is
   * reopened at its contents. Refused while a packet is in flight.
   */
  reset(spread: number): BookTurnFrame {
    if (this.turn) return this.frame();
    this.settled = this.target = this.clamp(spread);
    return this.frame();
  }

  /** Finish the packet in flight, then continue to the latest absolute request. */
  request(spread: number): BookTurnFrame {
    if (!Number.isFinite(spread)) return this.frame();
    this.target = this.clamp(spread);
    // Keep the current packet's direction, phase and faces. At landing,
    // advance starts the latest destination with any frame time left over.
    this.beginNext();
    return this.frame();
  }

  advance(seconds: number): BookTurnFrame {
    if (!(Number.isFinite(seconds) && seconds > 0)) return this.frame();
    let remaining = seconds / this.config.durationSeconds;
    while (remaining > 0 && this.turn) {
      const turn = this.turn;
      const distance = turn.direction === 1 ? 1 - turn.progress : turn.progress;
      const step = Math.min(remaining, distance);
      turn.progress = Math.max(0, Math.min(1, turn.progress + step * turn.direction));
      remaining -= step;
      if (step < distance) break;
      this.settled = turn.direction === 1 ? turn.high : turn.low;
      this.turn = null;
      this.beginNext();
    }
    return this.frame();
  }

  frame(): BookTurnFrame {
    const active = this.turn ? { ...this.turn } : null;
    const low = active?.low ?? this.settled;
    const high = active?.high ?? this.settled;
    return {
      settledSpread: this.settled,
      targetSpread: this.target,
      active,
      leftSpread: low,
      rightSpread: high,
      leftStackSheets: this.config.initialLeftSheets + low,
      rightStackSheets: this.config.initialRightSheets - high,
      detachedSheets: active ? high - low : 0,
    };
  }

  private beginNext(): void {
    if (this.turn || this.target === this.settled) return;
    const forward = this.target > this.settled;
    this.turn = {
      low: Math.min(this.settled, this.target),
      high: Math.max(this.settled, this.target),
      origin: this.settled,
      progress: forward ? 0 : 1,
      direction: forward ? 1 : -1,
    };
  }
}
