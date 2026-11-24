import { computed, signal } from '@angular/core';

/**
 * The set of items a moderator has ticked for an inline action (the
 * checkboxes XenForo-style boards show the team on every message and
 * thread). Signal based so templates and the floating bar follow it.
 */
export class InlineSelection<T> {
  private readonly items = signal<ReadonlySet<T>>(new Set());
  private readonly generation = signal(0);
  /** Changes on every real edit, even if the same selection is later restored. */
  readonly revision = this.generation.asReadonly();

  /** How many items are ticked. */
  readonly size = computed(() => this.items().size);
  /** The ticked items, in insertion order. */
  readonly ids = computed(() => Array.from(this.items()));

  has(id: T): boolean {
    return this.items().has(id);
  }

  /** Ticks or unticks one item. */
  set(id: T, on: boolean): void {
    if (this.items().has(id) === on) { return; }
    const next = new Set(this.items());
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    this.items.set(next);
    this.generation.update((value) => value + 1);
  }

  toggle(id: T): void {
    this.set(id, !this.has(id));
  }

  /** Drops items that left the page (deleted, moved, paginated away). */
  retain(present: readonly T[]): void {
    const keep = new Set(present);
    const next = new Set(Array.from(this.items()).filter((id) => keep.has(id)));
    if (next.size !== this.items().size) {
      this.items.set(next);
      this.generation.update((value) => value + 1);
    }
  }

  clear(): void {
    if (this.items().size > 0) {
      this.items.set(new Set());
      this.generation.update((value) => value + 1);
    }
  }
}
