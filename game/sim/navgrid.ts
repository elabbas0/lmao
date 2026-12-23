import { MAP, walkDistance } from '../map';
import { clamp, dist, type Vec } from '../math';

const CELL = 50;
const COLS = Math.ceil(MAP.width / CELL);
const ROWS = Math.ceil(MAP.height / CELL);
/** How far a unit's centre must stay from water, rocks and buildings. */
const CLEARANCE = 38;
const SQRT2 = Math.SQRT2;

/** Terrain never changes, so its blocked cells are computed once and shared by all matches. */
const terrain = new Uint8Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++)
  for (let c = 0; c < COLS; c++)
    if (walkDistance(centre(c, r)) < CLEARANCE) terrain[r * COLS + c] = 1;

function centre(c: number, r: number): Vec { return { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL }; }

/** Grid pathfinding: A* followed by string pulling, with a straight-line fast path. */
export class NavGrid {
  private blocked = terrain.slice();
  private cost = new Float32Array(COLS * ROWS);
  private from = new Int32Array(COLS * ROWS);
  private visit = new Uint32Array(COLS * ROWS);
  private closed = new Uint32Array(COLS * ROWS);
  private run = 0;
  private heapCell: number[] = [];
  private heapKey: number[] = [];

  /** Rebuild building footprints, e.g. after a tower falls. */
  setBuildings(buildings: { x: number; y: number; radius: number }[]) {
    this.blocked.set(terrain);
    for (const b of buildings) {
      const reach = b.radius + CLEARANCE;
      for (let r = this.row(b.y - reach); r <= this.row(b.y + reach); r++)
        for (let c = this.col(b.x - reach); c <= this.col(b.x + reach); c++)
          if (dist(centre(c, r), b) < reach) this.blocked[r * COLS + c] = 1;
    }
  }

  private col(x: number) { return clamp(Math.floor(x / CELL), 0, COLS - 1); }
  private row(y: number) { return clamp(Math.floor(y / CELL), 0, ROWS - 1); }

  isWalkable(p: Vec) {
    return p.x >= 0 && p.y >= 0 && p.x < MAP.width && p.y < MAP.height && !this.blocked[this.row(p.y) * COLS + this.col(p.x)];
  }

  /** `p` itself when walkable, otherwise the closest walkable cell centre. */
  nearestWalkable(p: Vec): Vec {
    if (this.isWalkable(p)) return { x: p.x, y: p.y };
    const c0 = this.col(p.x), r0 = this.row(p.y);
    let best: Vec | null = null, bestD = Infinity;
    for (let ring = 1; ring < COLS; ring++) {
      if (best && (ring - 1) * CELL > bestD) break;
      for (let r = r0 - ring; r <= r0 + ring; r++) {
        if (r < 0 || r >= ROWS) continue;
        const edge = r === r0 - ring || r === r0 + ring;
        for (let c = c0 - ring; c <= c0 + ring; c += edge ? 1 : ring * 2) {
          if (c < 0 || c >= COLS || this.blocked[r * COLS + c]) continue;
          const q = centre(c, r), d = dist(p, q);
          if (d < bestD) { bestD = d; best = q; }
        }
      }
    }
    return best ?? p;
  }

  hasClearLine(a: Vec, b: Vec) {
    const steps = Math.ceil(dist(a, b) / (CELL * 0.4));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.isWalkable({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return false;
    }
    return true;
  }

  /** Waypoints from `a` to `b`, excluding `a`. Unreachable goals are moved to the nearest land. */
  findPath(a: Vec, goal: Vec): Vec[] {
    const b = this.nearestWalkable(goal);
    if (this.hasClearLine(a, b)) return [b];
    const start = this.isWalkable(a) ? a : this.nearestWalkable(a);
    const cells = this.search(this.row(start.y) * COLS + this.col(start.x), this.row(b.y) * COLS + this.col(b.x));
    if (!cells.length) return [];
    const points = [a, ...cells.map((i) => centre(i % COLS, (i / COLS) | 0)), b];
    const path: Vec[] = [];
    for (let i = 0; i < points.length - 1;) {
      let next = points.length - 1;
      while (next > i + 1 && !this.hasClearLine(points[i], points[next])) next--;
      path.push(points[next]);
      i = next;
    }
    return path;
  }

  private search(start: number, goal: number): number[] {
    const run = ++this.run, gc = goal % COLS, gr = (goal / COLS) | 0;
    const estimate = (i: number) => {
      const dx = Math.abs((i % COLS) - gc), dy = Math.abs(((i / COLS) | 0) - gr);
      return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
    };
    this.heapCell.length = this.heapKey.length = 0;
    this.visit[start] = run; this.cost[start] = 0; this.from[start] = -1;
    this.push(start, estimate(start));
    while (this.heapCell.length) {
      const cur = this.pop();
      if (cur === goal) break;
      if (this.closed[cur] === run) continue;
      this.closed[cur] = run;
      const c = cur % COLS, r = (cur / COLS) | 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const next = nr * COLS + nc;
        if (this.blocked[next] || this.closed[next] === run) continue;
        if (dr && dc && (this.blocked[r * COLS + nc] || this.blocked[nr * COLS + c])) continue; // no corner cutting
        const g = this.cost[cur] + (dr && dc ? SQRT2 : 1);
        if (this.visit[next] === run && g >= this.cost[next]) continue;
        this.visit[next] = run; this.cost[next] = g; this.from[next] = cur;
        this.push(next, g + estimate(next));
      }
    }
    if (this.visit[goal] !== run) return [];
    const cells: number[] = [];
    for (let i = goal; i !== -1; i = this.from[i]) cells.push(i);
    return cells.reverse();
  }

  private push(cell: number, key: number) {
    let i = this.heapCell.length;
    for (; i > 0;) {
      const p = (i - 1) >> 1;
      if (this.heapKey[p] <= key) break;
      this.heapCell[i] = this.heapCell[p]; this.heapKey[i] = this.heapKey[p]; i = p;
    }
    this.heapCell[i] = cell; this.heapKey[i] = key;
  }

  private pop() {
    const top = this.heapCell[0], cell = this.heapCell.pop()!, key = this.heapKey.pop()!, n = this.heapCell.length;
    if (n) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= n) break;
        if (k + 1 < n && this.heapKey[k + 1] < this.heapKey[k]) k++;
        if (this.heapKey[k] >= key) break;
        this.heapCell[i] = this.heapCell[k]; this.heapKey[i] = this.heapKey[k]; i = k;
      }
      this.heapCell[i] = cell; this.heapKey[i] = key;
    }
    return top;
  }
}
