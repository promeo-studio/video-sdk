import type { PlayerRef } from "@remotion/player";
import type { ResolvedInteractionMarker } from "@prompthon/promeo-contracts";
import type { SyntheticEvent } from "react";

export type SectionHold = { frame: number; markerId?: string };

/** Owns transport events for one mounted player. A seek always establishes a new playback baseline. */
export class SectionPlayback {
  private cursor: number;
  private openingArmed: boolean;
  private playing: boolean;
  private pausedFromPlayback = false;
  private positioning = false;
  private generation = 0;
  private held: SectionHold | null = null;

  constructor(
    private player: PlayerRef,
    private stops: ResolvedInteractionMarker[],
    private lastFrame: number,
    private onHold: (hold: SectionHold | null) => void,
  ) {
    this.cursor = player.getCurrentFrame();
    this.openingArmed = this.cursor === 0;
    this.playing = player.isPlaying();
    player.addEventListener("seeked", this.seeked);
    player.addEventListener("play", this.play);
    player.addEventListener("pause", this.pause);
    player.addEventListener("frameupdate", this.frameUpdate);
    player.addEventListener("ended", this.ended);
    if (this.playing) this.play();
  }

  update(stops: ResolvedInteractionMarker[], lastFrame: number) {
    this.stops = stops;
    this.lastFrame = lastFrame;
    if (
      this.held?.markerId &&
      !stops.some((s) => s.id === this.held!.markerId && s.frame === this.held!.frame)
    )
      this.setHold(null);
  }

  private setHold(value: SectionHold | null) {
    if (!value && !this.held) return;
    this.held = value;
    this.onHold(value);
  }

  private firstAfter(frame: number) {
    let low = 0,
      high = this.stops.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.stops[mid]!.frame <= frame) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  private holdAt(frame: number, markerId?: string) {
    this.generation++;
    this.openingArmed = false;
    this.cursor = frame;
    this.positioning = true;
    try {
      // seekTo() on a playing Remotion player schedules an automatic resume.
      this.player.pause();
      if (this.player.getCurrentFrame() !== frame) this.player.seekTo(frame);
    } finally {
      this.positioning = false;
    }
    this.setHold({ frame, markerId });
  }

  private seeked = ({ detail }: { detail: { frame: number } }) => {
    this.generation++;
    this.cursor = detail.frame;
    if (this.positioning) return;
    this.openingArmed = detail.frame === 0;
    this.setHold(null);
  };

  private play = () => {
    this.generation++;
    this.playing = true;
    this.pausedFromPlayback = false;
    this.cursor = this.player.getCurrentFrame();
    this.setHold(null);
    const opening = this.stops[0];
    if (this.openingArmed && this.cursor === 0 && opening?.frame === 0) this.holdAt(0, opening.id);
    this.openingArmed = false;
  };

  private pause = () => {
    this.pausedFromPlayback = this.playing;
    this.playing = false;
  };

  private frameUpdate = ({ detail: { frame } }: { detail: { frame: number } }) => {
    if (!this.playing || this.positioning || frame !== this.player.getCurrentFrame()) return;
    const upcoming = this.stops[this.firstAfter(this.cursor)];
    // A backward playback tick without a seek event is a loop.
    const stop = frame < this.cursor ? (upcoming ?? this.stops[0]) : upcoming;
    if (stop && (stop.frame <= frame || (frame < this.cursor && stop === upcoming)))
      this.holdAt(stop.frame, stop.id);
    else this.cursor = frame;
  };

  private ended = () => {
    if (this.positioning || !this.pausedFromPlayback || this.held) return;
    const token = ++this.generation;
    // A manual seek to the final frame emits ended immediately before seeked.
    queueMicrotask(() => {
      if (token !== this.generation) return;
      const stop = this.stops[this.firstAfter(this.cursor)];
      if (stop) this.holdAt(stop.frame, stop.id);
      else this.openingArmed = true;
    });
  };

  next(event?: SyntheticEvent) {
    if (!this.held) return;
    const atEnd = this.held.frame === this.lastFrame;
    this.setHold(null);
    if (!atEnd) this.player.play(event);
  }

  previous() {
    if (!this.held || this.held.frame === 0) return;
    const prior = this.stops[this.firstAfter(this.held.frame - 1) - 1];
    this.holdAt(prior?.frame ?? 0, prior?.id);
  }

  dispose() {
    this.generation++;
    this.player.removeEventListener("seeked", this.seeked);
    this.player.removeEventListener("play", this.play);
    this.player.removeEventListener("pause", this.pause);
    this.player.removeEventListener("frameupdate", this.frameUpdate);
    this.player.removeEventListener("ended", this.ended);
  }
}
