/*!
 * Motor táctico central compilado a WebAssembly (Rust).
 * Gestiona colisiones AABB sincronizadas con el mapa Metropolitano de Blender,
 * raycast balístico con detección de headshot, IA táctica A* (grilla 72x72 con
 * string-pulling, entrada a los 4 edificios por puertas, búsqueda de cobertura
 * que rompe línea de visión, flanqueo, memoria espacial y percepción acústica),
 * física de casquillos eyectados y estado de partida.
 */

use wasm_bindgen::prelude::*;

const GRID_MIN: f32 = -36.0;
const GRID_SIZE: usize = 72; // 1m por celda: [-36, 36]
const GRID_TOTAL: usize = GRID_SIZE * GRID_SIZE;
const MAX_CASINGS: usize = 48;
const PLAYER_RADIUS: f32 = 0.42;
const PLAYER_HEIGHT: f32 = 1.72;
const EYE_HEIGHT: f32 = 1.54;
const BOT_RADIUS: f32 = 0.44;
const BOT_HEIGHT: f32 = 1.78;
const BOT_EYE_HEIGHT: f32 = 1.44;
const BOT_MAX_SPEED: f32 = 4.15;
const BOT_MAG_SIZE: u8 = 30;
const BOT_RELOAD_SEC: f32 = 1.85;
const GRAVITY: f32 = 22.0;

#[derive(Clone, Copy)]
struct Aabb {
    min_x: f32,
    min_y: f32,
    min_z: f32,
    max_x: f32,
    max_y: f32,
    max_z: f32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum NodeKind {
    Interior,
    Doorway,
    Cover,
    Flank,
    Plaza,
}

#[derive(Clone, Copy)]
struct TacticalNode {
    x: f32,
    z: f32,
    kind: NodeKind,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum BotMode {
    Patrol,
    EnterBuilding,
    Engage,
    SeekCover,
    Hunt,
    Reload,
}

#[derive(Clone, Copy)]
struct BuildingZone {
    cx: f32,
    cz: f32,
    min_x: f32,
    max_x: f32,
    min_z: f32,
    max_z: f32,
    door_x: f32,
    door_z: f32,
    peek_x: f32,
    peek_z: f32,
}

const BUILDING_ZONES: [BuildingZone; 4] = [
    BuildingZone { cx: -22.0, cz: 14.0, min_x: -27.2, max_x: -16.8, min_z: 8.3, max_z: 19.7, door_x: -15.1, door_z: 14.0, peek_x: -17.6, peek_z: 14.0 },
    BuildingZone { cx: 22.0, cz: 14.0, min_x: 16.8, max_x: 27.2, min_z: 8.3, max_z: 19.7, door_x: 15.1, door_z: 14.0, peek_x: 17.6, peek_z: 14.0 },
    BuildingZone { cx: -22.0, cz: -14.0, min_x: -27.2, max_x: -16.8, min_z: -19.7, max_z: -8.3, door_x: -15.1, door_z: -14.0, peek_x: -17.6, peek_z: -14.0 },
    BuildingZone { cx: 22.0, cz: -14.0, min_x: 16.8, max_x: 27.2, min_z: -19.7, max_z: -8.3, door_x: 15.1, door_z: -14.0, peek_x: 17.6, peek_z: -14.0 },
];

#[derive(Clone)]
struct Bot {
    id: u32,
    team: u8, // 0 = Aliado, 1 = Hostil
    role: u8, // 0 = Asaltante, 1 = Flanqueador, 2 = Cobertura
    mode: BotMode,
    x: f32,
    y: f32,
    z: f32,
    yaw: f32,
    hp: f32,
    max_hp: f32,
    alive: bool,
    respawn_timer: f32,
    death_timer: f32,
    fire_cooldown: f32,
    burst_shots_left: u8,
    reaction_timer: f32,
    strafe_dir: f32,
    strafe_timer: f32,
    hold_timer: f32,
    goal_x: f32,
    goal_z: f32,
    replan_timer: f32,
    stuck_check_timer: f32,
    last_check_x: f32,
    last_check_z: f32,
    last_threat_x: f32,
    last_threat_z: f32,
    memory_timer: f32,
    under_fire_timer: f32,
    mag_ammo: u8,
    reload_timer: f32,
    state: u8, // 0 = Idle, 1 = Run, 2 = Shoot, 3 = Dead
    kills: u32,
    shoot_anim_timer: f32,
    path: Vec<(f32, f32)>,
    path_index: usize,
}

#[derive(Clone, Copy)]
struct Casing {
    x: f32,
    y: f32,
    z: f32,
    vx: f32,
    vy: f32,
    vz: f32,
    rx: f32,
    ry: f32,
    rz: f32,
    avx: f32,
    avy: f32,
    avz: f32,
    life: f32,
    bounced: bool,
}

#[wasm_bindgen]
pub struct TacticalWorld {
    colliders: Vec<Aabb>,
    walkable: Vec<u8>,
    tactical_nodes: Vec<TacticalNode>,
    nav_dirty: bool,
    bots: Vec<Bot>,
    casings: Vec<Casing>,
    casing_cursor: usize,

    // Scratch buffers reutilizados para A* (cero asignaciones repetidas)
    astar_g: Vec<f32>,
    astar_f: Vec<f32>,
    astar_from: Vec<i32>,
    astar_closed: Vec<u8>,
    astar_in_open: Vec<u8>,
    astar_open: Vec<usize>,

    // Estado del jugador
    player_x: f32,
    player_y: f32,
    player_z: f32,
    player_vy: f32,
    player_yaw: f32,
    player_pitch: f32,
    player_hp: f32,
    player_max_hp: f32,
    player_grounded: bool,
    player_alive: bool,
    player_respawn: f32,
    player_kills: u32,
    player_deaths: u32,
    player_headshots: u32,

    // Marcador y reglas (sincronizadas desde Lua)
    allied_score: u32,
    hostile_score: u32,
    target_score: u32,
    bot_accuracy: f32,
    respawn_delay: f32,
    match_time: f32,
    match_over: bool,
    winner_team: i8, // -1 = ninguno, 0 = aliados, 1 = hostiles

    // Búferes planos para lectura desde JS/Three.js
    bot_render_buf: Vec<f32>,
    casing_render_buf: Vec<f32>,
    event_buf: Vec<f32>, // Eventos por frame: [tipo, ...] de longitud múltiplo de 8
    rng_state: u32,
}

#[wasm_bindgen]
impl TacticalWorld {
    #[wasm_bindgen(constructor)]
    pub fn new(target_score: u32, bot_accuracy: f32, respawn_delay: f32) -> TacticalWorld {
        TacticalWorld {
            colliders: Vec::with_capacity(64),
            walkable: vec![1; GRID_TOTAL],
            tactical_nodes: Vec::with_capacity(64),
            nav_dirty: true,
            bots: Vec::with_capacity(16),
            casings: vec![
                Casing {
                    x: 0.0,
                    y: -10.0,
                    z: 0.0,
                    vx: 0.0,
                    vy: 0.0,
                    vz: 0.0,
                    rx: 0.0,
                    ry: 0.0,
                    rz: 0.0,
                    avx: 0.0,
                    avy: 0.0,
                    avz: 0.0,
                    life: 0.0,
                    bounced: false,
                };
                MAX_CASINGS
            ],
            casing_cursor: 0,
            astar_g: vec![1e9; GRID_TOTAL],
            astar_f: vec![1e9; GRID_TOTAL],
            astar_from: vec![-1; GRID_TOTAL],
            astar_closed: vec![0; GRID_TOTAL],
            astar_in_open: vec![0; GRID_TOTAL],
            astar_open: Vec::with_capacity(512),
            player_x: 0.0,
            player_y: 0.0,
            player_z: 27.5,
            player_vy: 0.0,
            player_yaw: 0.0,
            player_pitch: 0.0,
            player_hp: 100.0,
            player_max_hp: 100.0,
            player_grounded: true,
            player_alive: true,
            player_respawn: 0.0,
            player_kills: 0,
            player_deaths: 0,
            player_headshots: 0,
            allied_score: 0,
            hostile_score: 0,
            target_score: target_score.max(1),
            bot_accuracy: bot_accuracy.clamp(0.1, 0.95),
            respawn_delay: respawn_delay.max(1.0),
            match_time: 0.0,
            match_over: false,
            winner_team: -1,
            bot_render_buf: Vec::new(),
            casing_render_buf: vec![0.0; MAX_CASINGS * 7],
            event_buf: Vec::with_capacity(128),
            rng_state: 0x9E3779B9,
        }
    }

    fn next_rand(&mut self) -> f32 {
        let mut x = self.rng_state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng_state = x;
        (x as f32) / (u32::MAX as f32)
    }

    pub fn clear_colliders(&mut self) {
        self.colliders.clear();
        self.nav_dirty = true;
    }

    pub fn add_collider(&mut self, min_x: f32, min_y: f32, min_z: f32, max_x: f32, max_y: f32, max_z: f32) {
        self.colliders.push(Aabb {
            min_x,
            min_y,
            min_z,
            max_x,
            max_y,
            max_z,
        });
        self.nav_dirty = true;
    }

    fn ensure_nav_ready(&mut self) {
        if !self.nav_dirty {
            return;
        }
        self.nav_dirty = false;
        self.build_navigation_grid();
        self.build_tactical_nodes();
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

    fn is_point_blocked(&self, x: f32, z: f32, radius: f32) -> bool {
        if !(-35.4..=35.4).contains(&x) || !(-35.4..=35.4).contains(&z) {
            return true;
        }
        let r2 = radius * radius;
        for c in &self.colliders {
            if c.min_y >= 1.75 || c.max_y <= 0.08 {
                continue;
            }
            let cx = x.clamp(c.min_x, c.max_x);
            let cz = z.clamp(c.min_z, c.max_z);
            let dx = x - cx;
            let dz = z - cz;
            if dx * dx + dz * dz < r2 {
                return true;
            }
        }
        false
    }

    fn build_navigation_grid(&mut self) {
        for gz in 0..GRID_SIZE {
            for gx in 0..GRID_SIZE {
                let (wx, wz) = Self::grid_to_world(gx, gz);
                let blocked = self.is_point_blocked(wx, wz, BOT_RADIUS + 0.04);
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

    fn build_tactical_nodes(&mut self) {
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
        for c in &self.colliders {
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
                if !self.is_point_blocked(px, pz, BOT_RADIUS + 0.1) {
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
            if !self.is_point_blocked(px, pz, BOT_RADIUS + 0.1) {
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

    fn has_walkable_line(&self, x1: f32, z1: f32, x2: f32, z2: f32) -> bool {
        let dx = x2 - x1;
        let dz = z2 - z1;
        let dist = (dx * dx + dz * dz).sqrt();
        let steps = (dist / 0.45).ceil() as usize;
        for i in 1..steps {
            let t = (i as f32) / (steps as f32);
            if self.is_point_blocked(x1 + dx * t, z1 + dz * t, BOT_RADIUS + 0.04) {
                return false;
            }
        }
        true
    }

    fn compute_path(&mut self, sx: f32, sz: f32, tx: f32, tz: f32) -> Vec<(f32, f32)> {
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
                if self.has_walkable_line(anchor_x, anchor_z, raw[j].0, raw[j].1) {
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

    pub fn reset_match(&mut self, allies_count: u32, hostiles_count: u32, target_score: u32, bot_accuracy: f32) {
        self.ensure_nav_ready();

        self.target_score = target_score.max(1);
        self.bot_accuracy = bot_accuracy.clamp(0.1, 0.95);
        self.allied_score = 0;
        self.hostile_score = 0;
        self.match_time = 0.0;
        self.match_over = false;
        self.winner_team = -1;

        self.player_x = 0.0;
        self.player_y = 0.0;
        self.player_z = 27.5;
        self.player_vy = 0.0;
        self.player_yaw = 0.0;
        self.player_pitch = 0.0;
        self.player_hp = 100.0;
        self.player_alive = true;
        self.player_respawn = 0.0;
        self.player_kills = 0;
        self.player_deaths = 0;
        self.player_headshots = 0;

        for c in &mut self.casings {
            c.life = 0.0;
        }
        self.event_buf.clear();

        self.bots.clear();
        let mut id_counter = 1_u32;

        for i in 0..allies_count {
            let (sx, sz) = Self::spawn_point_for(0, i);
            self.bots.push(Self::make_bot(id_counter, 0, (i % 3) as u8, sx, sz, i));
            id_counter += 1;
        }

        for i in 0..hostiles_count {
            let (sx, sz) = Self::spawn_point_for(1, i);
            self.bots.push(Self::make_bot(id_counter, 1, (i % 3) as u8, sx, sz, i));
            id_counter += 1;
        }

        for idx in 0..self.bots.len() {
            self.assign_tactical_goal(idx, None, true);
        }

        self.bot_render_buf.resize(self.bots.len() * 8, 0.0);
        self.flush_bot_render_buffer();
    }

    fn make_bot(id: u32, team: u8, role: u8, sx: f32, sz: f32, slot: u32) -> Bot {
        Bot {
            id,
            team,
            role,
            mode: BotMode::Patrol,
            x: sx,
            y: 0.0,
            z: sz,
            yaw: if team == 0 { 0.0 } else { std::f32::consts::PI },
            hp: 100.0,
            max_hp: 100.0,
            alive: true,
            respawn_timer: 0.0,
            death_timer: 0.0,
            fire_cooldown: 0.35 + (slot as f32) * 0.14,
            burst_shots_left: 4,
            reaction_timer: 0.16,
            strafe_dir: if slot % 2 == 0 { 1.0 } else { -1.0 },
            strafe_timer: 1.4,
            hold_timer: 0.0,
            goal_x: sx,
            goal_z: if team == 0 { 6.0 } else { -6.0 },
            replan_timer: 0.0,
            stuck_check_timer: 0.8,
            last_check_x: sx,
            last_check_z: sz,
            last_threat_x: 0.0,
            last_threat_z: 0.0,
            memory_timer: 0.0,
            under_fire_timer: 0.0,
            mag_ammo: BOT_MAG_SIZE,
            reload_timer: 0.0,
            state: 1,
            kills: 0,
            shoot_anim_timer: 0.0,
            path: Vec::new(),
            path_index: 0,
        }
    }

    fn spawn_point_for(team: u8, slot: u32) -> (f32, f32) {
        const OFFSETS: [f32; 7] = [-14.0, -6.5, 6.5, 14.0, 0.0, -26.0, 26.0];
        let x = OFFSETS[(slot as usize) % OFFSETS.len()];
        let z = if team == 0 { 29.5 } else { -29.5 };
        (x, z)
    }

    fn assign_tactical_goal(&mut self, bot_idx: usize, threat: Option<(f32, f32)>, force_immediate: bool) {
        let bx = self.bots[bot_idx].x;
        let bz = self.bots[bot_idx].z;
        let bot_id = self.bots[bot_idx].id;
        let bot_team = self.bots[bot_idx].team;
        let bot_role = self.bots[bot_idx].role;
        let bot_mode = self.bots[bot_idx].mode;
        let memory_timer = self.bots[bot_idx].memory_timer;
        let last_tx = self.bots[bot_idx].last_threat_x;
        let last_tz = self.bots[bot_idx].last_threat_z;

        // 1. Si busca cobertura o recarga ante amenaza conocida, priorizar nodos que bloqueen línea de visión
        if bot_mode == BotMode::SeekCover || bot_mode == BotMode::Reload {
            if let Some((tx, tz)) = threat {
                let mut best_pos: Option<(f32, f32)> = None;
                let mut best_score = -1e9_f32;
                for n in &self.tactical_nodes {
                    let d_self = ((n.x - bx).powi(2) + (n.z - bz).powi(2)).sqrt();
                    if d_self < 1.2 || d_self > 22.0 {
                        continue;
                    }
                    let blocks_los = !self.has_line_of_sight(n.x, 1.35, n.z, tx, 1.45, tz);
                    let mut score = if blocks_los { 70.0 } else { -15.0 };
                    match n.kind {
                        NodeKind::Interior | NodeKind::Doorway => score += 18.0,
                        NodeKind::Cover => score += 12.0,
                        _ => {}
                    }
                    score -= d_self * 1.8;

                    for other in &self.bots {
                        if other.id != bot_id && other.alive && other.team == bot_team {
                            let do_sq = (other.x - n.x).powi(2) + (other.z - n.z).powi(2);
                            if do_sq < 4.84 {
                                score -= 24.0;
                            }
                        }
                    }

                    if score > best_score {
                        best_score = score;
                        best_pos = Some((n.x, n.z));
                    }
                }
                if let Some((gx, gz)) = best_pos {
                    self.set_bot_goal(bot_idx, gx, gz, force_immediate);
                    return;
                }
            }
        }

        // 2. Si persigue la última posición vista de un enemigo, avanzar hacia allá
        if bot_mode == BotMode::Hunt && memory_timer > 0.0 {
            self.set_bot_goal(bot_idx, last_tx, last_tz, force_immediate);
            return;
        }

        // 3. Patrulla inteligente según rol: entrar a casas, flanquear callejones o tomar plaza
        let mut weighted_indices: Vec<usize> = Vec::with_capacity(self.tactical_nodes.len());
        let mut fallback_indices: Vec<usize> = Vec::with_capacity(self.tactical_nodes.len());

        for (idx, n) in self.tactical_nodes.iter().enumerate() {
            let matches_role = match bot_role {
                1 => matches!(n.kind, NodeKind::Interior | NodeKind::Doorway | NodeKind::Flank),
                2 => matches!(n.kind, NodeKind::Cover | NodeKind::Doorway | NodeKind::Plaza),
                _ => matches!(n.kind, NodeKind::Plaza | NodeKind::Cover | NodeKind::Interior | NodeKind::Doorway),
            };
            if !matches_role {
                continue;
            }
            fallback_indices.push(idx);
            let dist_sq = (n.x - bx).powi(2) + (n.z - bz).powi(2);
            if dist_sq < 20.25 {
                continue;
            }
            let forward_ok = if bot_team == 0 { n.z <= 22.0 } else { n.z >= -22.0 };
            if forward_ok {
                weighted_indices.push(idx);
            }
        }

        let pool = if !weighted_indices.is_empty() {
            &weighted_indices
        } else {
            &fallback_indices
        };

        if pool.is_empty() {
            self.bots[bot_idx].mode = BotMode::Patrol;
            self.set_bot_goal(bot_idx, 0.0, 0.0, force_immediate);
            return;
        }

        let pick_pos = ((self.next_rand() * pool.len() as f32) as usize).min(pool.len() - 1);
        let picked = self.tactical_nodes[pool[pick_pos]];
        self.bots[bot_idx].mode = match picked.kind {
            NodeKind::Interior | NodeKind::Doorway => BotMode::EnterBuilding,
            _ => BotMode::Patrol,
        };
        self.set_bot_goal(bot_idx, picked.x, picked.z, force_immediate);
    }

    fn set_bot_goal(&mut self, bot_idx: usize, gx: f32, gz: f32, immediate: bool) {
        self.bots[bot_idx].goal_x = gx;
        self.bots[bot_idx].goal_z = gz;
        if immediate || self.bots[bot_idx].replan_timer <= 0.0 || self.bots[bot_idx].path.is_empty() {
            let bx = self.bots[bot_idx].x;
            let bz = self.bots[bot_idx].z;
            let path = self.compute_path(bx, bz, gx, gz);
            self.bots[bot_idx].path = path;
            self.bots[bot_idx].path_index = 0;
            self.bots[bot_idx].replan_timer = 0.65;
        }
    }

    fn notify_gunshot_internal(&mut self, shooter_x: f32, shooter_z: f32, shooter_team: u8, radius: f32) {
        let r2 = radius * radius;
        let n_bots = self.bots.len();
        for idx in 0..n_bots {
            if !self.bots[idx].alive || self.bots[idx].team == shooter_team {
                continue;
            }
            if matches!(self.bots[idx].mode, BotMode::Engage | BotMode::SeekCover) {
                continue;
            }
            let dx = shooter_x - self.bots[idx].x;
            let dz = shooter_z - self.bots[idx].z;
            if dx * dx + dz * dz < r2 {
                self.bots[idx].last_threat_x = shooter_x;
                self.bots[idx].last_threat_z = shooter_z;
                self.bots[idx].memory_timer = 4.0;
                self.bots[idx].mode = BotMode::Hunt;
                self.set_bot_goal(idx, shooter_x, shooter_z, true);
            }
        }
    }

    pub fn set_player_look(&mut self, yaw: f32, pitch: f32) {
        self.player_yaw = yaw;
        self.player_pitch = pitch.clamp(-1.48, 1.48);
    }

    pub fn step_player(&mut self, move_forward: f32, move_right: f32, sprint: bool, jump: bool, dt: f32) {
        let dt = dt.min(0.05);
        if self.match_over {
            return;
        }

        if !self.player_alive {
            self.player_respawn -= dt;
            if self.player_respawn <= 0.0 {
                self.player_alive = true;
                self.player_hp = self.player_max_hp;
                self.player_x = 0.0;
                self.player_y = 0.0;
                self.player_z = 27.5;
                self.player_vy = 0.0;
                self.player_yaw = 0.0;
                self.player_pitch = 0.0;
            }
            return;
        }

        let speed = if sprint && move_forward > 0.2 { 6.8 } else { 4.9 };
        let sin_y = self.player_yaw.sin();
        let cos_y = self.player_yaw.cos();
        // Forward en Three.js es (-sin(yaw), -cos(yaw)); Right es (cos(yaw), -sin(yaw))
        let mut dir_x = -sin_y * move_forward + cos_y * move_right;
        let mut dir_z = -cos_y * move_forward - sin_y * move_right;
        let len = (dir_x * dir_x + dir_z * dir_z).sqrt();
        if len > 1.0 {
            dir_x /= len;
            dir_z /= len;
        }

        let mut nx = self.player_x + dir_x * speed * dt;
        let mut nz = self.player_z + dir_z * speed * dt;

        // Salto y gravedad
        if jump && self.player_grounded {
            self.player_vy = 7.6;
            self.player_grounded = false;
        }
        self.player_vy -= GRAVITY * dt;
        let mut ny = self.player_y + self.player_vy * dt;
        if ny <= 0.0 {
            ny = 0.0;
            self.player_vy = 0.0;
            self.player_grounded = true;
        }

        // Resolver colisiones XZ contra AABBs del mapa
        (nx, nz) = self.resolve_circle_collisions(nx, ny, nz, PLAYER_RADIUS, PLAYER_HEIGHT);
        self.player_x = nx.clamp(-35.5, 35.5);
        self.player_y = ny;
        self.player_z = nz.clamp(-35.5, 35.5);
    }

    fn resolve_circle_collisions(&self, mut x: f32, y: f32, mut z: f32, radius: f32, height: f32) -> (f32, f32) {
        for _ in 0..2 {
            for box_c in &self.colliders {
                if y + height <= box_c.min_y + 0.05 || y >= box_c.max_y - 0.05 {
                    continue;
                }
                let closest_x = x.clamp(box_c.min_x, box_c.max_x);
                let closest_z = z.clamp(box_c.min_z, box_c.max_z);
                let dx = x - closest_x;
                let dz = z - closest_z;
                let dist_sq = dx * dx + dz * dz;

                if dist_sq < radius * radius {
                    if dist_sq > 1e-6 {
                        let dist = dist_sq.sqrt();
                        let push = radius - dist;
                        x += (dx / dist) * push;
                        z += (dz / dist) * push;
                    } else {
                        let pen_left = (x - box_c.min_x).abs();
                        let pen_right = (box_c.max_x - x).abs();
                        let pen_front = (z - box_c.min_z).abs();
                        let pen_back = (box_c.max_z - z).abs();
                        let min_pen = pen_left.min(pen_right).min(pen_front).min(pen_back);
                        if min_pen == pen_left {
                            x = box_c.min_x - radius;
                        } else if min_pen == pen_right {
                            x = box_c.max_x + radius;
                        } else if min_pen == pen_front {
                            z = box_c.min_z - radius;
                        } else {
                            z = box_c.max_z + radius;
                        }
                    }
                }
            }
        }
        (x, z)
    }

    fn raycast_world_dist(&self, ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32, max_dist: f32) -> (f32, f32, f32, f32) {
        let mut closest_t = max_dist;
        let mut hit_nx = 0.0;
        let mut hit_ny = 1.0;
        let mut hit_nz = 0.0;

        if dy < -1e-5 && oy > 0.0 {
            let t_floor = -oy / dy;
            if t_floor > 0.0 && t_floor < closest_t {
                closest_t = t_floor;
                hit_nx = 0.0;
                hit_ny = 1.0;
                hit_nz = 0.0;
            }
        }

        let inv_dx = if dx.abs() > 1e-6 { 1.0 / dx } else { 1e9 };
        let inv_dy = if dy.abs() > 1e-6 { 1.0 / dy } else { 1e9 };
        let inv_dz = if dz.abs() > 1e-6 { 1.0 / dz } else { 1e9 };

        for b in &self.colliders {
            let t1 = (b.min_x - ox) * inv_dx;
            let t2 = (b.max_x - ox) * inv_dx;
            let t3 = (b.min_y - oy) * inv_dy;
            let t4 = (b.max_y - oy) * inv_dy;
            let t5 = (b.min_z - oz) * inv_dz;
            let t6 = (b.max_z - oz) * inv_dz;

            let tmin_x = t1.min(t2);
            let tmax_x = t1.max(t2);
            let tmin_y = t3.min(t4);
            let tmax_y = t3.max(t4);
            let tmin_z = t5.min(t6);
            let tmax_z = t5.max(t6);

            let t_enter = tmin_x.max(tmin_y).max(tmin_z);
            let t_exit = tmax_x.min(tmax_y).min(tmax_z);

            if t_exit >= 0.0 && t_enter <= t_exit && t_enter > 0.0 && t_enter < closest_t {
                closest_t = t_enter;
                if t_enter == tmin_x {
                    hit_nx = if dx > 0.0 { -1.0 } else { 1.0 };
                    hit_ny = 0.0;
                    hit_nz = 0.0;
                } else if t_enter == tmin_y {
                    hit_nx = 0.0;
                    hit_ny = if dy > 0.0 { -1.0 } else { 1.0 };
                    hit_nz = 0.0;
                } else {
                    hit_nx = 0.0;
                    hit_ny = 0.0;
                    hit_nz = if dz > 0.0 { -1.0 } else { 1.0 };
                }
            }
        }

        (closest_t, hit_nx, hit_ny, hit_nz)
    }

    fn has_line_of_sight(&self, x1: f32, y1: f32, z1: f32, x2: f32, y2: f32, z2: f32) -> bool {
        let vx = x2 - x1;
        let vy = y2 - y1;
        let vz = z2 - z1;
        let dist = (vx * vx + vy * vy + vz * vz).sqrt();
        if dist < 0.08 {
            return true;
        }
        let (hit_d, _, _, _) = self.raycast_world_dist(x1, y1, z1, vx / dist, vy / dist, vz / dist, dist);
        hit_d >= dist - 0.16
    }

    /// Disparo del jugador con dispersión. Retorna un arreglo empaquetado:
    /// [hit_type (0=aire, 1=mundo, 2=bot_cuerpo, 3=bot_cabeza), hit_x, hit_y, hit_z, nx, ny, nz, killed_bot_id, damage_dealt]
    pub fn fire_player_shot(&mut self, spread_rad: f32, base_damage: f32, headshot_mult: f32) -> Vec<f32> {
        if !self.player_alive || self.match_over {
            return vec![0.0; 9];
        }

        let ox = self.player_x;
        let oy = self.player_y + EYE_HEIGHT;
        let oz = self.player_z;

        let r1 = (self.next_rand() - 0.5) * 2.0 * spread_rad;
        let r2 = (self.next_rand() - 0.5) * 2.0 * spread_rad;
        let yaw = self.player_yaw + r1;
        let pitch = (self.player_pitch + r2).clamp(-1.49, 1.49);

        let cos_p = pitch.cos();
        let dx = -yaw.sin() * cos_p;
        let dy = pitch.sin();
        let dz = -yaw.cos() * cos_p;

        let (world_t, nx, ny, nz) = self.raycast_world_dist(ox, oy, oz, dx, dy, dz, 140.0);

        let mut best_bot_idx: Option<usize> = None;
        let mut best_t = world_t;
        let mut best_head = false;

        for (idx, bot) in self.bots.iter().enumerate() {
            if !bot.alive || bot.team == 0 {
                continue;
            }
            if let Some(t_head) = Self::ray_sphere(ox, oy, oz, dx, dy, dz, bot.x, bot.y + 1.56, bot.z, 0.25) {
                if t_head < best_t {
                    best_t = t_head;
                    best_bot_idx = Some(idx);
                    best_head = true;
                }
            }
            for cy in [bot.y + 1.12, bot.y + 0.65] {
                if let Some(t_body) = Self::ray_sphere(ox, oy, oz, dx, dy, dz, bot.x, cy, bot.z, 0.40) {
                    if t_body < best_t {
                        best_t = t_body;
                        best_bot_idx = Some(idx);
                        best_head = false;
                    }
                }
            }
        }

        let hx = ox + dx * best_t;
        let hy = oy + dy * best_t;
        let hz = oz + dz * best_t;

        // Percepción acústica: los bots cercanos oyen el disparo del jugador
        self.ensure_nav_ready();
        self.notify_gunshot_internal(ox, oz, 0, 26.0);

        if let Some(idx) = best_bot_idx {
            let falloff = (1.0 - (best_t / 120.0) * 0.25).max(0.65);
            let dmg = base_damage * falloff * if best_head { headshot_mult } else { 1.0 };
            let bot_id = self.bots[idx].id;
            self.bots[idx].hp -= dmg;
            self.bots[idx].under_fire_timer = 2.4;
            self.bots[idx].last_threat_x = ox;
            self.bots[idx].last_threat_z = oz;
            self.bots[idx].memory_timer = 4.5;

            let mut killed_id = 0.0;
            if self.bots[idx].hp <= 0.0 {
                self.bots[idx].hp = 0.0;
                self.bots[idx].alive = false;
                self.bots[idx].state = 3;
                self.bots[idx].death_timer = 1.1;
                self.bots[idx].respawn_timer = self.respawn_delay;
                self.player_kills += 1;
                if best_head {
                    self.player_headshots += 1;
                }
                self.allied_score += 1;
                killed_id = bot_id as f32;
                self.check_win_condition();
            } else if self.bots[idx].hp < 55.0 || self.bots[idx].mag_ammo < 6 {
                self.bots[idx].mode = BotMode::SeekCover;
                self.assign_tactical_goal(idx, Some((ox, oz)), true);
            }

            return vec![
                if best_head { 3.0 } else { 2.0 },
                hx, hy, hz,
                -dx, -dy, -dz,
                killed_id,
                dmg,
            ];
        }

        if world_t < 139.0 {
            vec![1.0, hx, hy, hz, nx, ny, nz, 0.0, 0.0]
        } else {
            vec![0.0, hx, hy, hz, 0.0, 1.0, 0.0, 0.0, 0.0]
        }
    }

    fn ray_sphere(ox: f32, oy: f32, oz: f32, dx: f32, dy: f32, dz: f32, cx: f32, cy: f32, cz: f32, r: f32) -> Option<f32> {
        let lx = ox - cx;
        let ly = oy - cy;
        let lz = oz - cz;
        let b = lx * dx + ly * dy + lz * dz;
        let c = lx * lx + ly * ly + lz * lz - r * r;
        let disc = b * b - c;
        if disc < 0.0 {
            return None;
        }
        let t = -b - disc.sqrt();
        if t > 0.05 { Some(t) } else { None }
    }

    pub fn spawn_casing(&mut self, x: f32, y: f32, z: f32, vx: f32, vy: f32, vz: f32) {
        let idx = self.casing_cursor % MAX_CASINGS;
        self.casing_cursor = (self.casing_cursor + 1) % MAX_CASINGS;
        let r1 = self.next_rand();
        let r2 = self.next_rand();
        self.casings[idx] = Casing {
            x,
            y,
            z,
            vx: vx + (r1 - 0.5) * 0.45,
            vy: vy + r2 * 0.4,
            vz: vz + (r1 - 0.5) * 0.45,
            rx: r1 * 6.28,
            ry: r2 * 6.28,
            rz: 0.0,
            avx: 18.0 + r1 * 14.0,
            avy: 12.0 + r2 * 16.0,
            avz: 15.0,
            life: 2.2,
            bounced: false,
        };
    }

    pub fn step_simulation(&mut self, dt: f32) {
        let dt = dt.min(0.05);
        self.event_buf.clear();
        self.ensure_nav_ready();

        // Actualizar física de casquillos eyectados
        for (i, c) in self.casings.iter_mut().enumerate() {
            if c.life > 0.0 {
                c.life -= dt;
                c.vy -= 14.5 * dt;
                c.x += c.vx * dt;
                c.y += c.vy * dt;
                c.z += c.vz * dt;
                c.rx += c.avx * dt;
                c.ry += c.avy * dt;
                c.rz += c.avz * dt;
                if c.y <= 0.02 {
                    c.y = 0.02;
                    if c.vy < -0.6 {
                        c.vy = -c.vy * 0.42;
                        c.vx *= 0.65;
                        c.vz *= 0.65;
                        c.avx *= 0.5;
                        c.avy *= 0.5;
                        c.bounced = true;
                    } else {
                        c.vy = 0.0;
                        c.vx *= 0.85;
                        c.vz *= 0.85;
                        c.avx *= 0.7;
                        c.avy *= 0.7;
                    }
                }
            }
            let base = i * 7;
            self.casing_render_buf[base] = if c.life > 0.0 { 1.0 } else { 0.0 };
            self.casing_render_buf[base + 1] = c.x;
            self.casing_render_buf[base + 2] = c.y;
            self.casing_render_buf[base + 3] = c.z;
            self.casing_render_buf[base + 4] = c.rx;
            self.casing_render_buf[base + 5] = c.ry;
            self.casing_render_buf[base + 6] = c.rz;
        }

        if self.match_over {
            return;
        }
        self.match_time += dt;

        let n_bots = self.bots.len();
        for i in 0..n_bots {
            if !self.bots[i].alive {
                self.bots[i].death_timer = (self.bots[i].death_timer - dt).max(0.0);
                self.bots[i].respawn_timer -= dt;
                if self.bots[i].respawn_timer <= 0.0 {
                    let team = self.bots[i].team;
                    let (sx, sz) = Self::spawn_point_for(team, self.bots[i].id);
                    self.bots[i].x = sx;
                    self.bots[i].y = 0.0;
                    self.bots[i].z = sz;
                    self.bots[i].hp = self.bots[i].max_hp;
                    self.bots[i].alive = true;
                    self.bots[i].mag_ammo = BOT_MAG_SIZE;
                    self.bots[i].reload_timer = 0.0;
                    self.bots[i].under_fire_timer = 0.0;
                    self.bots[i].memory_timer = 0.0;
                    self.bots[i].mode = BotMode::Patrol;
                    self.bots[i].state = 1;
                    self.bots[i].fire_cooldown = 0.5;
                    self.bots[i].last_check_x = sx;
                    self.bots[i].last_check_z = sz;
                    self.assign_tactical_goal(i, None, true);
                }
                continue;
            }

            self.bots[i].shoot_anim_timer = (self.bots[i].shoot_anim_timer - dt).max(0.0);
            self.bots[i].under_fire_timer = (self.bots[i].under_fire_timer - dt).max(0.0);
            self.bots[i].memory_timer = (self.bots[i].memory_timer - dt).max(0.0);
            self.bots[i].replan_timer = (self.bots[i].replan_timer - dt).max(0.0);
            self.bots[i].fire_cooldown = (self.bots[i].fire_cooldown - dt).max(0.0);

            if self.bots[i].reload_timer > 0.0 {
                self.bots[i].reload_timer -= dt;
                if self.bots[i].reload_timer <= 0.0 {
                    self.bots[i].mag_ammo = BOT_MAG_SIZE;
                    self.bots[i].burst_shots_left = 4 + ((self.next_rand() * 3.0) as u8);
                    if self.bots[i].mode == BotMode::Reload {
                        self.bots[i].mode = BotMode::Patrol;
                    }
                }
            }

            let my_team = self.bots[i].team;
            let bx = self.bots[i].x;
            let bz = self.bots[i].z;

            // Buscar objetivo enemigo más cercano con línea de visión
            // target_idx: -1 = jugador, >=0 = bot_idx
            let mut best_target: Option<(i32, f32, f32, f32, f32)> = None;
            let mut best_dist = 52.0_f32;

            if my_team == 1 && self.player_alive {
                let dx = self.player_x - bx;
                let dz = self.player_z - bz;
                let d = (dx * dx + dz * dz).sqrt();
                if d < best_dist
                    && self.has_line_of_sight(bx, BOT_EYE_HEIGHT, bz, self.player_x, self.player_y + 1.38, self.player_z)
                {
                    best_dist = d;
                    best_target = Some((-1, self.player_x, self.player_y + 1.32, self.player_z, d));
                }
            }

            for j in 0..n_bots {
                if !self.bots[j].alive || self.bots[j].team == my_team {
                    continue;
                }
                let ox = self.bots[j].x;
                let oz = self.bots[j].z;
                let d = ((ox - bx).powi(2) + (oz - bz).powi(2)).sqrt();
                if d < best_dist && self.has_line_of_sight(bx, BOT_EYE_HEIGHT, bz, ox, 1.35, oz) {
                    best_dist = d;
                    best_target = Some((j as i32, ox, 1.35, oz, d));
                }
            }

            let mut move_x = 0.0_f32;
            let mut move_z = 0.0_f32;
            let mut speed = BOT_MAX_SPEED;

            if let Some((target_idx, tx, ty, tz, dist)) = best_target {
                self.bots[i].last_threat_x = tx;
                self.bots[i].last_threat_z = tz;
                self.bots[i].memory_timer = 4.5;

                let to_x = (tx - bx) / dist.max(0.01);
                let to_z = (tz - bz) / dist.max(0.01);
                self.bots[i].yaw = (-to_x).atan2(-to_z);

                if self.bots[i].mag_ammo == 0 && self.bots[i].reload_timer <= 0.0 {
                    self.bots[i].reload_timer = BOT_RELOAD_SEC;
                    self.bots[i].mode = BotMode::Reload;
                    self.assign_tactical_goal(i, Some((tx, tz)), true);
                }

                // Si está herido o recargando, correr hacia cobertura mediante ruta A*
                if self.bots[i].mode == BotMode::Reload
                    || (self.bots[i].hp < 36.0 && self.bots[i].under_fire_timer > 0.5)
                {
                    self.bots[i].mode = BotMode::SeekCover;
                    let (mx, mz) = Self::follow_bot_path(&mut self.bots[i]);
                    move_x = mx;
                    move_z = mz;
                } else {
                    self.bots[i].mode = BotMode::Engage;
                    self.bots[i].strafe_timer -= dt;
                    if self.bots[i].strafe_timer <= 0.0 {
                        self.bots[i].strafe_timer = 0.8 + self.next_rand() * 1.1;
                        self.bots[i].strafe_dir = -self.bots[i].strafe_dir;
                    }

                    let desired_dist = match self.bots[i].role {
                        2 => 18.0,
                        1 => 9.5,
                        _ => 12.5,
                    };
                    let push = if dist > desired_dist + 2.5 {
                        0.52
                    } else if dist < desired_dist - 3.0 {
                        -0.45
                    } else {
                        0.0
                    };
                    let perp_x = -to_z * self.bots[i].strafe_dir;
                    let perp_z = to_x * self.bots[i].strafe_dir;
                    move_x = to_x * push + perp_x * 0.72;
                    move_z = to_z * push + perp_z * 0.72;
                    speed = BOT_MAX_SPEED * 0.84;

                    // Tiempo de reacción humano y ráfagas
                    self.bots[i].reaction_timer = (self.bots[i].reaction_timer - dt).max(0.0);
                    if self.bots[i].reaction_timer <= 0.0
                        && self.bots[i].fire_cooldown <= 0.0
                        && self.bots[i].reload_timer <= 0.0
                        && self.bots[i].mag_ammo > 0
                    {
                        self.bots[i].mag_ammo -= 1;
                        if self.bots[i].burst_shots_left > 0 {
                            self.bots[i].burst_shots_left -= 1;
                        }
                        self.bots[i].shoot_anim_timer = 0.16;

                        if self.bots[i].burst_shots_left == 0 {
                            self.bots[i].fire_cooldown = 0.42 + self.next_rand() * 0.35;
                            self.bots[i].burst_shots_left = 3 + ((self.next_rand() * 4.0) as u8);
                        } else {
                            self.bots[i].fire_cooldown = 0.12 + self.next_rand() * 0.08;
                        }

                        let dist_factor = (1.0 - dist / 60.0).max(0.32);
                        let moving_penalty = 0.88;
                        let hit = self.next_rand() < (self.bot_accuracy * dist_factor * moving_penalty);

                        let muzzle_x = bx - self.bots[i].yaw.sin() * 0.55;
                        let muzzle_z = bz - self.bots[i].yaw.cos() * 0.55;
                        let end_x = if hit { tx } else { tx + (self.next_rand() - 0.5) * 2.2 };
                        let end_y = if hit { ty } else { ty + (self.next_rand() - 0.5) * 1.2 };
                        let end_z = if hit { tz } else { tz + (self.next_rand() - 0.5) * 2.2 };

                        // Evento disparo (tipo 1.0)
                        self.event_buf.push(1.0);
                        self.event_buf.push(muzzle_x);
                        self.event_buf.push(1.38);
                        self.event_buf.push(muzzle_z);
                        self.event_buf.push(end_x);
                        self.event_buf.push(end_y);
                        self.event_buf.push(end_z);
                        self.event_buf.push(my_team as f32);

                        if hit {
                            let dmg = 8.5 + self.next_rand() * 5.0;
                            if target_idx == -1 {
                                self.player_hp -= dmg;
                                self.event_buf.push(2.0);
                                self.event_buf.push(bx);
                                self.event_buf.push(1.4);
                                self.event_buf.push(bz);
                                self.event_buf.push(dmg);
                                self.event_buf.push(self.bots[i].id as f32);
                                self.event_buf.push(0.0);
                                self.event_buf.push(my_team as f32);

                                if self.player_hp <= 0.0 {
                                    self.player_hp = 0.0;
                                    self.player_alive = false;
                                    self.player_respawn = self.respawn_delay;
                                    self.player_deaths += 1;
                                    self.bots[i].kills += 1;
                                    self.hostile_score += 1;
                                    self.check_win_condition();
                                }
                            } else {
                                let tidx = target_idx as usize;
                                self.bots[tidx].hp -= dmg;
                                self.bots[tidx].under_fire_timer = 2.0;
                                self.bots[tidx].last_threat_x = bx;
                                self.bots[tidx].last_threat_z = bz;
                                self.bots[tidx].memory_timer = 4.0;

                                if self.bots[tidx].hp <= 0.0 {
                                    self.bots[tidx].hp = 0.0;
                                    self.bots[tidx].alive = false;
                                    self.bots[tidx].state = 3;
                                    self.bots[tidx].death_timer = 1.1;
                                    self.bots[tidx].respawn_timer = self.respawn_delay;
                                    self.bots[i].kills += 1;
                                    if my_team == 0 {
                                        self.allied_score += 1;
                                    } else {
                                        self.hostile_score += 1;
                                    }
                                    self.event_buf.push(3.0);
                                    self.event_buf.push(self.bots[i].id as f32);
                                    self.event_buf.push(self.bots[tidx].id as f32);
                                    self.event_buf.push(my_team as f32);
                                    self.event_buf.push(0.0);
                                    self.event_buf.push(0.0);
                                    self.event_buf.push(0.0);
                                    self.event_buf.push(0.0);
                                    self.check_win_condition();
                                } else if self.bots[tidx].hp < 45.0 {
                                    self.bots[tidx].mode = BotMode::SeekCover;
                                    self.assign_tactical_goal(tidx, Some((bx, bz)), true);
                                }
                            }
                        }
                    }
                }
            } else {
                // Sin línea de visión directa: recargar si es bajo, perseguir última amenaza o patrullar vía A*
                self.bots[i].reaction_timer = 0.14;
                if self.bots[i].mag_ammo < 12 && self.bots[i].reload_timer <= 0.0 {
                    self.bots[i].reload_timer = BOT_RELOAD_SEC;
                }

                if self.bots[i].memory_timer > 0.0 && self.bots[i].mode != BotMode::SeekCover {
                    self.bots[i].mode = BotMode::Hunt;
                    let tx = self.bots[i].last_threat_x;
                    let tz = self.bots[i].last_threat_z;
                    self.set_bot_goal(i, tx, tz, false);
                }

                let (mx, mz) = Self::follow_bot_path(&mut self.bots[i]);
                move_x = mx;
                move_z = mz;

                if move_x == 0.0 && move_z == 0.0 {
                    if self.bots[i].hold_timer <= 0.0 {
                        self.bots[i].hold_timer = 1.1 + self.next_rand() * 1.4;
                        let look_z = if my_team == 0 { -10.0 } else { 10.0 };
                        self.bots[i].yaw = (-(0.0 - bx)).atan2(-(look_z - bz));
                    } else {
                        self.bots[i].hold_timer -= dt;
                        if self.bots[i].hold_timer <= 0.0 {
                            self.bots[i].mode = BotMode::Patrol;
                            self.assign_tactical_goal(i, None, true);
                        }
                    }
                } else {
                    self.bots[i].yaw = (-move_x).atan2(-move_z);
                }
            }

            let mlen = (move_x * move_x + move_z * move_z).sqrt();
            if mlen > 0.05 {
                let nx = bx + (move_x / mlen) * speed * dt;
                let nz = bz + (move_z / mlen) * speed * dt;
                let (rx, rz) = self.resolve_circle_collisions(nx, 0.0, nz, BOT_RADIUS, BOT_HEIGHT);
                let mut sep_x = rx;
                let mut sep_z = rz;
                for j in 0..n_bots {
                    if i == j || !self.bots[j].alive {
                        continue;
                    }
                    let sx = sep_x - self.bots[j].x;
                    let sz = sep_z - self.bots[j].z;
                    let d2 = sx * sx + sz * sz;
                    if d2 < 1.05 && d2 > 1e-5 {
                        let d = d2.sqrt();
                        let push = (1.02 - d) * 0.5;
                        sep_x += (sx / d) * push;
                        sep_z += (sz / d) * push;
                    }
                }
                let (fx, fz) = self.resolve_circle_collisions(sep_x, 0.0, sep_z, BOT_RADIUS, BOT_HEIGHT);
                self.bots[i].x = fx.clamp(-35.2, 35.2);
                self.bots[i].z = fz.clamp(-35.2, 35.2);
                self.bots[i].state = if self.bots[i].shoot_anim_timer > 0.0 { 2 } else { 1 };

                // Detector anti-atasco: si apenas se movió en 0.75s, recalcular ruta A*
                self.bots[i].stuck_check_timer -= dt;
                if self.bots[i].stuck_check_timer <= 0.0 {
                    let moved = ((self.bots[i].x - self.bots[i].last_check_x).powi(2)
                        + (self.bots[i].z - self.bots[i].last_check_z).powi(2))
                    .sqrt();
                    self.bots[i].last_check_x = self.bots[i].x;
                    self.bots[i].last_check_z = self.bots[i].z;
                    self.bots[i].stuck_check_timer = 0.75;
                    if moved < 0.25 {
                        self.bots[i].path.clear();
                        self.assign_tactical_goal(i, None, true);
                    }
                }
            } else {
                self.bots[i].state = if self.bots[i].shoot_anim_timer > 0.0 { 2 } else { 0 };
            }
        }

        self.flush_bot_render_buffer();
    }

    fn follow_bot_path(bot: &mut Bot) -> (f32, f32) {
        if bot.path_index >= bot.path.len() {
            return (0.0, 0.0);
        }
        let (wx, wz) = bot.path[bot.path_index];
        let dx = wx - bot.x;
        let dz = wz - bot.z;
        let dist = (dx * dx + dz * dz).sqrt();
        if dist < 0.65 {
            bot.path_index += 1;
            if bot.path_index >= bot.path.len() {
                return (0.0, 0.0);
            }
            let (nwx, nwz) = bot.path[bot.path_index];
            let ndx = nwx - bot.x;
            let ndz = nwz - bot.z;
            let nd = (ndx * ndx + ndz * ndz).sqrt();
            return if nd > 0.01 { (ndx / nd, ndz / nd) } else { (0.0, 0.0) };
        }
        (dx / dist, dz / dist)
    }

    fn flush_bot_render_buffer(&mut self) {
        self.bot_render_buf.resize(self.bots.len() * 8, 0.0);
        for (idx, b) in self.bots.iter().enumerate() {
            let base = idx * 8;
            self.bot_render_buf[base] = b.id as f32;
            self.bot_render_buf[base + 1] = b.team as f32;
            self.bot_render_buf[base + 2] = b.x;
            self.bot_render_buf[base + 3] = b.y;
            self.bot_render_buf[base + 4] = b.z;
            self.bot_render_buf[base + 5] = b.yaw;
            self.bot_render_buf[base + 6] = b.state as f32;
            self.bot_render_buf[base + 7] = if b.alive {
                b.hp
            } else if b.death_timer > 0.0 {
                -1.0
            } else {
                -2.0
            };
        }
    }

    fn check_win_condition(&mut self) {
        if self.allied_score >= self.target_score {
            self.match_over = true;
            self.winner_team = 0;
        } else if self.hostile_score >= self.target_score {
            self.match_over = true;
            self.winner_team = 1;
        }
    }

    // Getters rápidos para React HUD y Three.js
    pub fn get_bot_data(&self) -> Vec<f32> { self.bot_render_buf.clone() }
    pub fn get_casing_data(&self) -> Vec<f32> { self.casing_render_buf.clone() }
    pub fn get_events(&self) -> Vec<f32> { self.event_buf.clone() }

    pub fn player_x(&self) -> f32 { self.player_x }
    pub fn player_y(&self) -> f32 { self.player_y }
    pub fn player_z(&self) -> f32 { self.player_z }
    pub fn player_hp(&self) -> f32 { self.player_hp }
    pub fn player_alive(&self) -> bool { self.player_alive }
    pub fn player_respawn(&self) -> f32 { self.player_respawn }
    pub fn player_kills(&self) -> u32 { self.player_kills }
    pub fn player_deaths(&self) -> u32 { self.player_deaths }
    pub fn player_headshots(&self) -> u32 { self.player_headshots }
    pub fn allied_score(&self) -> u32 { self.allied_score }
    pub fn hostile_score(&self) -> u32 { self.hostile_score }
    pub fn match_time(&self) -> f32 { self.match_time }
    pub fn match_over(&self) -> bool { self.match_over }
    pub fn winner_team(&self) -> i8 { self.winner_team }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn player_collides_and_slides_against_aabb() {
        let mut world = TacticalWorld::new(20, 0.5, 3.0);
        world.add_collider(-2.0, 0.0, 20.0, 2.0, 2.0, 22.0);
        world.player_x = 0.0;
        world.player_z = 23.0;
        world.set_player_look(0.0, 0.0);
        for _ in 0..40 {
            world.step_player(1.0, 0.0, false, false, 0.016);
        }
        assert!(world.player_z() >= 22.0 + PLAYER_RADIUS - 0.02);
    }

    #[test]
    fn raycast_headshot_deals_multiplier_damage() {
        let mut world = TacticalWorld::new(20, 0.5, 3.0);
        world.reset_match(0, 1, 20, 0.5);
        world.bots[0].x = 0.0;
        world.bots[0].y = 0.0;
        world.bots[0].z = 15.0;
        world.set_player_look(0.0, 0.0015);
        let res = world.fire_player_shot(0.0, 34.0, 2.5);
        assert_eq!(res[0], 3.0);
        assert!(res[8] > 70.0);
    }

    #[test]
    fn astar_navigates_around_barrier() {
        let mut world = TacticalWorld::new(20, 0.5, 3.0);
        world.add_collider(-3.0, 0.0, -1.0, 3.0, 2.0, 1.0);
        world.ensure_nav_ready();
        let path = world.compute_path(0.0, 5.0, 0.0, -5.0);
        assert!(!path.is_empty());
        assert!(path.len() >= 2);
    }

    #[test]
    fn shell_casings_bounce_and_settle() {
        let mut world = TacticalWorld::new(20, 0.5, 3.0);
        world.spawn_casing(0.0, 1.5, 0.0, 2.2, 1.8, 0.0);
        for _ in 0..60 {
            world.step_simulation(0.016);
        }
        let data = world.get_casing_data();
        assert_eq!(data[0], 1.0);
        assert!(data[2] >= 0.019);
    }
}
