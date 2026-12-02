/*!
 * Sistema de navegación táctica A* sobre grilla 72x72 (1m por celda),
 * extracción automática de nodos tácticos (puertas, interiores, coberturas, flancos)
 * y suavizado de rutas mediante string-pulling sin asignaciones repetidas en A*.
 */

use crate::physics::is_point_blocked;
use crate::types::{
    Aabb, NodeKind, TacticalNode, BOT_RADIUS, BUILDING_ZONES, GRID_MIN, GRID_SIZE, GRID_TOTAL,
};

pub(crate) struct NavState {
    pub(crate) walkable: Vec<u8>,
    pub(crate) tactical_nodes: Vec<TacticalNode>,
    pub(crate) nav_dirty: bool,
    // Scratch buffers reutilizados para A* (cero asignaciones repetidas)
    astar_g: Vec<f32>,
    astar_f: Vec<f32>,
    astar_from: Vec<i32>,
    astar_closed: Vec<u8>,
    astar_in_open: Vec<u8>,
    astar_open: Vec<usize>,
}

impl NavState {
    pub(crate) fn new() -> Self {
        Self {
            walkable: vec![1; GRID_TOTAL],
            tactical_nodes: Vec::with_capacity(64),
            nav_dirty: true,
            astar_g: vec![1e9; GRID_TOTAL],
            astar_f: vec![1e9; GRID_TOTAL],
            astar_from: vec![-1; GRID_TOTAL],
            astar_closed: vec![0; GRID_TOTAL],
            astar_in_open: vec![0; GRID_TOTAL],
            astar_open: Vec::with_capacity(512),
        }
    }

    pub(crate) fn mark_dirty(&mut self) {
        self.nav_dirty = true;
    }

    pub(crate) fn ensure_ready(&mut self, colliders: &[Aabb]) {
        if !self.nav_dirty {
            return;
        }
        self.nav_dirty = false;
        self.build_navigation_grid(colliders);
        self.build_tactical_nodes(colliders);
    }

    #[inline]
    fn grid_index(gx: usize, gz: usize) -> usize {
        gz * GRID_SIZE + gx
    }

    #[inline]
    fn world_to_grid(x: f32, z: f32) -> (usize, usize) {
        let gx = ((x - GRID_MIN).floor() as isize).clamp(0, (GRID_SIZE - 1) as isize) as usize;
        let gz = ((z - GRID_MIN).floor() as isize).clamp(0, (GRID_SIZE - 1) as isize) as usize;
        (gx, gz)
    }

    #[inline]
    fn grid_to_world(gx: usize, gz: usize) -> (f32, f32) {
        (GRID_MIN + gx as f32 + 0.5, GRID_MIN + gz as f32 + 0.5)
    }

    fn build_navigation_grid(&mut self, colliders: &[Aabb]) {
        for gz in 0..GRID_SIZE {
            for gx in 0..GRID_SIZE {
                let (wx, wz) = Self::grid_to_world(gx, gz);
                let blocked = is_point_blocked(colliders, wx, wz, BOT_RADIUS + 0.04);
                self.walkable[Self::grid_index(gx, gz)] = if blocked { 0 } else { 1 };
            }
        }
    }

    fn is_building_or_perimeter(b: &Aabb) -> bool {
        let sx = (b.max_x - b.min_x).abs();
        let sz = (b.max_z - b.min_z).abs();
        if sx > 20.0 || sz > 20.0 || b.min_x <= -35.5 || b.max_x >= 35.5 || b.min_z <= -35.5 || b.max_z >= 35.5 {
            return true;
        }
        let mx = (b.min_x + b.max_x) * 0.5;
        let mz = (b.min_z + b.max_z) * 0.5;
        for bz in &BUILDING_ZONES {
            if mx >= bz.min_x - 1.2 && mx <= bz.max_x + 1.2 && mz >= bz.min_z - 1.2 && mz <= bz.max_z + 1.2 {
                return true;
            }
        }
        false
    }

    fn build_tactical_nodes(&mut self, colliders: &[Aabb]) {
        self.tactical_nodes.clear();

        // 1. Puntos de entrada, asomo e interior de las 4 casas/edificios
        for b in &BUILDING_ZONES {
            self.tactical_nodes.push(TacticalNode { x: b.door_x, z: b.door_z, kind: NodeKind::Doorway });
            self.tactical_nodes.push(TacticalNode { x: b.peek_x, z: b.peek_z, kind: NodeKind::Doorway });
            self.tactical_nodes.push(TacticalNode { x: b.cx, z: b.cz, kind: NodeKind::Interior });
            self.tactical_nodes.push(TacticalNode { x: b.cx - 1.8, z: b.cz - 3.2, kind: NodeKind::Interior });
            self.tactical_nodes.push(TacticalNode { x: b.cx + 1.8, z: b.cz + 3.2, kind: NodeKind::Interior });
        }

        // 2. Coberturas tácticas alrededor de barreras, sacos, vehículos, contenedores y pilares
        for c in colliders {
            if Self::is_building_or_perimeter(c) {
                continue;
            }
            let mx = (c.min_x + c.max_x) * 0.5;
            let mz = (c.min_z + c.max_z) * 0.5;
            let candidates = [
                (mx, c.min_z - 1.1),
                (mx, c.max_z + 1.1),
                (c.min_x - 1.1, mz),
                (c.max_x + 1.1, mz),
            ];
            for (px, pz) in candidates {
                if !is_point_blocked(colliders, px, pz, BOT_RADIUS + 0.1) {
                    self.tactical_nodes.push(TacticalNode { x: px, z: pz, kind: NodeKind::Cover });
                }
            }
        }

        // 3. Rutas de flanqueo exterior y plaza central del Metro
        let flank_and_plaza = [
            (-31.5, -22.0, NodeKind::Flank),
            (-31.5, 22.0, NodeKind::Flank),
            (31.5, -22.0, NodeKind::Flank),
            (31.5, 22.0, NodeKind::Flank),
            (-31.5, -6.0, NodeKind::Flank),
            (31.5, 6.0, NodeKind::Flank),
            (0.0, 0.0, NodeKind::Plaza),
            (-2.2, 2.2, NodeKind::Plaza),
            (2.2, -2.2, NodeKind::Plaza),
            (-8.5, 0.0, NodeKind::Plaza),
            (8.5, 0.0, NodeKind::Plaza),
        ];
        for (px, pz, kind) in flank_and_plaza {
            if !is_point_blocked(colliders, px, pz, BOT_RADIUS + 0.1) {
                self.tactical_nodes.push(TacticalNode { x: px, z: pz, kind });
            }
        }
    }

    fn find_nearest_walkable_cell(&self, x: f32, z: f32) -> (usize, usize) {
        let start = Self::world_to_grid(x, z);
        if self.walkable[Self::grid_index(start.0, start.1)] == 1 {
            return start;
        }
        for r in 1..=5_isize {
            for dz in -r..=r {
                for dx in -r..=r {
                    let ngx = start.0 as isize + dx;
                    let ngz = start.1 as isize + dz;
                    if (0..GRID_SIZE as isize).contains(&ngx) && (0..GRID_SIZE as isize).contains(&ngz) {
                        let ux = ngx as usize;
                        let uz = ngz as usize;
                        if self.walkable[Self::grid_index(ux, uz)] == 1 {
                            return (ux, uz);
                        }
                    }
                }
            }
        }
        start
    }

    fn has_walkable_line(&self, colliders: &[Aabb], x1: f32, z1: f32, x2: f32, z2: f32) -> bool {
        let dx = x2 - x1;
        let dz = z2 - z1;
        let dist = (dx * dx + dz * dz).sqrt();
        let steps = (dist / 0.45).ceil() as usize;
        for i in 1..steps {
            let t = (i as f32) / (steps as f32);
            if is_point_blocked(colliders, x1 + dx * t, z1 + dz * t, BOT_RADIUS + 0.04) {
                return false;
            }
        }
        true
    }

    pub(crate) fn compute_path(
        &mut self,
        colliders: &[Aabb],
        sx: f32,
        sz: f32,
        tx: f32,
        tz: f32,
    ) -> Vec<(f32, f32)> {
        let start = self.find_nearest_walkable_cell(sx, sz);
        let goal = self.find_nearest_walkable_cell(tx, tz);
        if start == goal {
            return vec![(tx, tz)];
        }

        self.astar_g.fill(1e9);
        self.astar_f.fill(1e9);
        self.astar_from.fill(-1);
        self.astar_closed.fill(0);
        self.astar_in_open.fill(0);
        self.astar_open.clear();

        let start_idx = Self::grid_index(start.0, start.1);
        let goal_idx = Self::grid_index(goal.0, goal.1);

        self.astar_open.push(start_idx);
        self.astar_g[start_idx] = 0.0;
        self.astar_f[start_idx] = (((goal.0 as f32 - start.0 as f32).powi(2))
            + ((goal.1 as f32 - start.1 as f32).powi(2)))
        .sqrt();
        self.astar_in_open[start_idx] = 1;

        const DIRS: [(isize, isize, f32); 8] = [
            (1, 0, 1.0),
            (-1, 0, 1.0),
            (0, 1, 1.0),
            (0, -1, 1.0),
            (1, 1, 1.414),
            (1, -1, 1.414),
            (-1, 1, 1.414),
            (-1, -1, 1.414),
        ];

        let mut found = false;
        let mut expansions = 0_usize;

        while !self.astar_open.is_empty() && expansions < 1600 {
            expansions += 1;
            let mut best_pos = 0;
            let mut best_f = self.astar_f[self.astar_open[0]];
            for i in 1..self.astar_open.len() {
                let f = self.astar_f[self.astar_open[i]];
                if f < best_f {
                    best_f = f;
                    best_pos = i;
                }
            }

            let current = self.astar_open.swap_remove(best_pos);
            self.astar_in_open[current] = 0;
            self.astar_closed[current] = 1;

            if current == goal_idx {
                found = true;
                break;
            }

            let cx = (current % GRID_SIZE) as isize;
            let cz = (current / GRID_SIZE) as isize;

            for &(dx, dz, cost) in &DIRS {
                let nx = cx + dx;
                let nz = cz + dz;
                if !(0..GRID_SIZE as isize).contains(&nx) || !(0..GRID_SIZE as isize).contains(&nz) {
                    continue;
                }
                let ux = nx as usize;
                let uz = nz as usize;
                let n_idx = Self::grid_index(ux, uz);
                if self.astar_closed[n_idx] != 0 || self.walkable[n_idx] == 0 {
                    continue;
                }

                // Evitar cortar esquinas de paredes/puertas en diagonal
                if dx != 0 && dz != 0 {
                    let s1 = Self::grid_index((cx + dx) as usize, cz as usize);
                    let s2 = Self::grid_index(cx as usize, (cz + dz) as usize);
                    if self.walkable[s1] == 0 || self.walkable[s2] == 0 {
                        continue;
                    }
                }

                let tentative_g = self.astar_g[current] + cost;
                if tentative_g < self.astar_g[n_idx] {
                    self.astar_from[n_idx] = current as i32;
                    self.astar_g[n_idx] = tentative_g;
                    let h = (((goal.0 as f32 - ux as f32).powi(2))
                        + ((goal.1 as f32 - uz as f32).powi(2)))
                    .sqrt();
                    self.astar_f[n_idx] = tentative_g + h;
                    if self.astar_in_open[n_idx] == 0 {
                        self.astar_open.push(n_idx);
                        self.astar_in_open[n_idx] = 1;
                    }
                }
            }
        }

        if !found {
            return vec![(tx, tz)];
        }

        let mut raw: Vec<(f32, f32)> = Vec::with_capacity(64);
        let mut cur = goal_idx as i32;
        while cur != -1 && cur as usize != start_idx {
            let u = cur as usize;
            raw.push(Self::grid_to_world(u % GRID_SIZE, u / GRID_SIZE));
            cur = self.astar_from[u];
        }
        raw.reverse();

        if raw.is_empty() {
            return vec![(tx, tz)];
        }

        // Suavizado (string-pulling) para caminar de forma natural por puertas y pasillos
        let mut smoothed: Vec<(f32, f32)> = Vec::with_capacity(raw.len());
        let mut anchor_x = sx;
        let mut anchor_z = sz;
        let mut i = 0;
        while i < raw.len() {
            let mut furthest = i;
            let mut j = raw.len() - 1;
            while j > i {
                if self.has_walkable_line(colliders, anchor_x, anchor_z, raw[j].0, raw[j].1) {
                    furthest = j;
                    break;
                }
                j -= 1;
            }
            smoothed.push(raw[furthest]);
            anchor_x = raw[furthest].0;
            anchor_z = raw[furthest].1;
            i = furthest + 1;
        }
        smoothed
    }
}
