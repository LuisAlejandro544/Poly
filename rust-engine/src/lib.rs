/*!
 * Motor táctico central compilado a WebAssembly (Rust).
 * Gestiona colisiones AABB sincronizadas con el mapa Metropolitano de Blender,
 * raycast balístico con detección de headshot, IA de bots aliados y enemigos
 * (asaltante, flanqueador, cobertura), física de casquillos eyectados y estado de partida.
 */

use wasm_bindgen::prelude::*;

#[derive(Clone, Copy)]
struct Aabb {
    min_x: f32,
    min_y: f32,
    min_z: f32,
    max_x: f32,
    max_y: f32,
    max_z: f32,
}

#[derive(Clone, Copy)]
struct Bot {
    id: u32,
    team: u8,       // 0 = Aliado, 1 = Hostil
    role: u8,       // 0 = Asaltante, 1 = Flanqueador, 2 = Cobertura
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
    strafe_dir: f32,
    strafe_timer: f32,
    waypoint_x: f32,
    waypoint_z: f32,
    last_threat_x: f32,
    last_threat_z: f32,
    memory_timer: f32,
    under_fire_timer: f32,
    mag_ammo: u8,
    reload_timer: f32,
    state: u8,      // 0 = Idle, 1 = Run, 2 = Shoot, 3 = Dead
    kills: u32,
    shoot_anim_timer: f32,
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

const MAX_CASINGS: usize = 48;
const PLAYER_RADIUS: f32 = 0.42;
const PLAYER_HEIGHT: f32 = 1.72;
const EYE_HEIGHT: f32 = 1.54;
const BOT_RADIUS: f32 = 0.44;
const BOT_HEIGHT: f32 = 1.78;
const GRAVITY: f32 = 22.0;

#[wasm_bindgen]
pub struct TacticalWorld {
    colliders: Vec<Aabb>,
    bots: Vec<Bot>,
    casings: Vec<Casing>,
    casing_cursor: usize,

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

    // Búferes planos para lectura sin copias desde JS/Three.js
    bot_render_buf: Vec<f32>,
    casing_render_buf: Vec<f32>,
    event_buf: Vec<f32>, // Eventos por frame: [tipo, x1, y1, z1, x2, y2, z2, team]
    rng_state: u32,
}

#[wasm_bindgen]
impl TacticalWorld {
    #[wasm_bindgen(constructor)]
    pub fn new(target_score: u32, bot_accuracy: f32, respawn_delay: f32) -> TacticalWorld {
        TacticalWorld {
            colliders: Vec::with_capacity(64),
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
    }

    pub fn reset_match(&mut self, allies_count: u32, hostiles_count: u32, target_score: u32, bot_accuracy: f32) {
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

        self.bots.clear();
        let mut id_counter = 1;
        for i in 0..allies_count {
            let (sx, sz) = Self::spawn_point_for(0, i);
            self.bots.push(Bot {
                id: id_counter,
                team: 0,
                role: (i % 3) as u8,
                x: sx,
                y: 0.0,
                z: sz,
                yaw: 0.0,
                hp: 100.0,
                max_hp: 100.0,
                alive: true,
                respawn_timer: 0.0,
                death_timer: 0.0,
                fire_cooldown: 0.4 + (i as f32) * 0.15,
                strafe_dir: if i % 2 == 0 { 1.0 } else { -1.0 },
                strafe_timer: 1.5,
                waypoint_x: sx,
                waypoint_z: 8.0,
                last_threat_x: 0.0,
                last_threat_z: 0.0,
                memory_timer: 0.0,
                under_fire_timer: 0.0,
                mag_ammo: 30,
                reload_timer: 0.0,
                state: 1,
                kills: 0,
                shoot_anim_timer: 0.0,
            });
            id_counter += 1;
        }

        for i in 0..hostiles_count {
            let (sx, sz) = Self::spawn_point_for(1, i);
            self.bots.push(Bot {
                id: id_counter,
                team: 1,
                role: (i % 3) as u8,
                x: sx,
                y: 0.0,
                z: sz,
                yaw: std::f32::consts::PI,
                hp: 100.0,
                max_hp: 100.0,
                alive: true,
                respawn_timer: 0.0,
                death_timer: 0.0,
                fire_cooldown: 0.5 + (i as f32) * 0.15,
                strafe_dir: if i % 2 == 0 { 1.0 } else { -1.0 },
                strafe_timer: 1.5,
                waypoint_x: sx,
                waypoint_z: -8.0,
                last_threat_x: 0.0,
                last_threat_z: 0.0,
                memory_timer: 0.0,
                under_fire_timer: 0.0,
                mag_ammo: 30,
                reload_timer: 0.0,
                state: 1,
                kills: 0,
                shoot_anim_timer: 0.0,
            });
            id_counter += 1;
        }
        self.bot_render_buf.resize(self.bots.len() * 8, 0.0);
    }

    fn spawn_point_for(team: u8, slot: u32) -> (f32, f32) {
        let offsets = [-14.0_f32, -6.5, 6.5, 14.0, 0.0, -26.0, 26.0];
        let x = offsets[(slot as usize) % offsets.len()];
        let z = if team == 0 { 29.5 } else { -29.5 };
        (x, z)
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
                        // Centro dentro de la caja: empujar por el eje más cercano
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

        // Plano del suelo (y = 0)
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
        if dist < 0.05 {
            return true;
        }
        let (hit_d, _, _, _) = self.raycast_world_dist(x1, y1, z1, vx / dist, vy / dist, vz / dist, dist);
        hit_d >= dist - 0.15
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
            // Hitbox cabeza (esfera centrada en y + 1.56, radio 0.24)
            if let Some(t_head) = Self::ray_sphere(ox, oy, oz, dx, dy, dz, bot.x, bot.y + 1.56, bot.z, 0.25) {
                if t_head < best_t {
                    best_t = t_head;
                    best_bot_idx = Some(idx);
                    best_head = true;
                }
            }
            // Hitbox torso/cuerpo (dos esferas solapadas para cobertura completa)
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

        if let Some(idx) = best_bot_idx {
            let falloff = (1.0 - (best_t / 120.0) * 0.25).max(0.65);
            let dmg = base_damage * falloff * if best_head { headshot_mult } else { 1.0 };
            let bot_id = self.bots[idx].id;
            self.bots[idx].hp -= dmg;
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
        if t > 0.05 {
            Some(t)
        } else {
            None
        }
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

        // Actualizar física de casquillos eyectados (siempre activo para fluidez visual)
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
                        if !c.bounced {
                            c.bounced = true;
                        }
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

        // Actualizar IA de bots aliados y hostiles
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
                    self.bots[i].state = 1;
                    self.bots[i].fire_cooldown = 0.6;
                }
                continue;
            }

            if self.bots[i].shoot_anim_timer > 0.0 {
                self.bots[i].shoot_anim_timer = (self.bots[i].shoot_anim_timer - dt).max(0.0);
            }
            self.bots[i].under_fire_timer = (self.bots[i].under_fire_timer - dt).max(0.0);
            self.bots[i].memory_timer = (self.bots[i].memory_timer - dt).max(0.0);
            if self.bots[i].reload_timer > 0.0 {
                self.bots[i].reload_timer -= dt;
                if self.bots[i].reload_timer <= 0.0 {
                    self.bots[i].mag_ammo = 30;
                }
            }

            let my_team = self.bots[i].team;
            let bx = self.bots[i].x;
            let bz = self.bots[i].z;

            // Buscar objetivo enemigo más cercano con línea de visión
            let mut best_target: Option<(i32, f32, f32, f32)> = None; // (id: -1=player, >=0=bot_idx, tx, tz, dist)
            let mut best_los_dist = 999.0;

            if my_team == 1 && self.player_alive {
                let dx = self.player_x - bx;
                let dz = self.player_z - bz;
                let d = (dx * dx + dz * dz).sqrt();
                if d < 52.0 && self.has_line_of_sight(bx, 1.4, bz, self.player_x, self.player_y + 1.35, self.player_z) {
                    best_los_dist = d;
                    best_target = Some((-1, self.player_x, self.player_z, d));
                }
            }

            for j in 0..n_bots {
                if !self.bots[j].alive || self.bots[j].team == my_team {
                    continue;
                }
                let dx = self.bots[j].x - bx;
                let dz = self.bots[j].z - bz;
                let d = (dx * dx + dz * dz).sqrt();
                if d < best_los_dist && d < 52.0 && self.has_line_of_sight(bx, 1.4, bz, self.bots[j].x, 1.35, self.bots[j].z) {
                    best_los_dist = d;
                    best_target = Some((j as i32, self.bots[j].x, self.bots[j].z, d));
                }
            }

            // Decisión táctica: interiores de casas, puertas, coberturas y flancos
            const TACTICAL_NODES: [(f32, f32); 16] = [
                (-22.0, 14.0), (-15.1, 14.0), (22.0, 14.0), (15.1, 14.0),
                (-22.0, -14.0), (-15.1, -14.0), (22.0, -14.0), (15.1, -14.0),
                (-31.5, 0.0), (31.5, 0.0), (0.0, 7.2), (0.0, -7.2),
                (-8.5, 11.8), (8.5, 11.8), (-8.5, -11.8), (8.5, -11.8),
            ];
            let role = self.bots[i].role;
            self.bots[i].strafe_timer -= dt;
            if self.bots[i].strafe_timer <= 0.0 {
                self.bots[i].strafe_timer = 1.1 + self.next_rand() * 1.3;
                self.bots[i].strafe_dir = -self.bots[i].strafe_dir;
                let node_idx = ((self.next_rand() * (TACTICAL_NODES.len() as f32)) as usize)
                    .min(TACTICAL_NODES.len() - 1);
                let (mut wx, mut wz) = TACTICAL_NODES[node_idx];
                if role == 1 {
                    wx = if self.bots[i].id % 2 == 0 { 22.0 } else { -22.0 };
                    wz = if my_team == 0 { -14.0 } else { 14.0 };
                }
                self.bots[i].waypoint_x = wx;
                self.bots[i].waypoint_z = wz;
            }

            let mut move_x = 0.0;
            let mut move_z = 0.0;

            if let Some((target_idx, tx, tz, dist)) = best_target {
                let to_x = (tx - bx) / dist.max(0.01);
                let to_z = (tz - bz) / dist.max(0.01);
                // Mirar al objetivo (en Three.js forward es -Z, yaw = atan2(-dx, -dz))
                self.bots[i].yaw = (-to_x).atan2(-to_z);

                // Movimiento de strafe táctico en combate + mantener distancia óptima
                let perp_x = -to_z * self.bots[i].strafe_dir;
                let perp_z = to_x * self.bots[i].strafe_dir;
                let desired_dist = if role == 2 { 19.0 } else { 11.5 };
                let push = if dist > desired_dist + 2.0 { 0.45 } else if dist < desired_dist - 3.0 { -0.45 } else { 0.0 };
                move_x = to_x * push + perp_x * 0.65;
                move_z = to_z * push + perp_z * 0.65;

                // Disparar ráfagas al objetivo
                self.bots[i].fire_cooldown -= dt;
                if self.bots[i].fire_cooldown <= 0.0 {
                    self.bots[i].fire_cooldown = 0.22 + self.next_rand() * 0.28;
                    self.bots[i].shoot_anim_timer = 0.16;

                    let acc_roll = self.next_rand();
                    let dist_factor = (1.0 - dist / 65.0).max(0.35);
                    let hit = acc_roll < (self.bot_accuracy * dist_factor);

                    let muzzle_x = bx - self.bots[i].yaw.sin() * 0.55;
                    let muzzle_z = bz - self.bots[i].yaw.cos() * 0.55;
                    let end_x = if hit { tx } else { tx + (self.next_rand() - 0.5) * 2.4 };
                    let end_y = if hit { 1.3 } else { 0.8 + self.next_rand() * 1.4 };
                    let end_z = if hit { tz } else { tz + (self.next_rand() - 0.5) * 2.4 };

                    // Emitir evento de disparo para trazadora, fogonazo y audio 3D (tipo 1.0)
                    self.event_buf.push(1.0);
                    self.event_buf.push(muzzle_x);
                    self.event_buf.push(1.38);
                    self.event_buf.push(muzzle_z);
                    self.event_buf.push(end_x);
                    self.event_buf.push(end_y);
                    self.event_buf.push(end_z);
                    self.event_buf.push(my_team as f32);

                    if hit {
                        let dmg = 9.0 + self.next_rand() * 5.0;
                        if target_idx == -1 {
                            // Daño al jugador
                            self.player_hp -= dmg;
                            self.event_buf.push(2.0); // Evento player hurt
                            self.event_buf.push(bx);
                            self.event_buf.push(1.4);
                            self.event_buf.push(bz);
                            self.event_buf.push(dmg);
                            self.event_buf.push(0.0);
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
                                self.event_buf.push(3.0); // Evento bot kill bot
                                self.event_buf.push(self.bots[i].id as f32);
                                self.event_buf.push(self.bots[tidx].id as f32);
                                self.event_buf.push(my_team as f32);
                                self.event_buf.push(0.0);
                                self.event_buf.push(0.0);
                                self.event_buf.push(0.0);
                                self.event_buf.push(0.0);
                                self.check_win_condition();
                            }
                        }
                    }
                }
            } else {
                // Patrullar hacia waypoint táctico
                let wx = self.bots[i].waypoint_x - bx;
                let wz = self.bots[i].waypoint_z - bz;
                let wd = (wx * wx + wz * wz).sqrt();
                if wd > 1.2 {
                    move_x = wx / wd;
                    move_z = wz / wd;
                    self.bots[i].yaw = (-move_x).atan2(-move_z);
                } else {
                    self.bots[i].strafe_timer = 0.0;
                }
            }

            let mlen = (move_x * move_x + move_z * move_z).sqrt();
            let bot_speed = 3.75;
            if mlen > 0.05 {
                let nx = bx + (move_x / mlen) * bot_speed * dt;
                let nz = bz + (move_z / mlen) * bot_speed * dt;
                let (rx, rz) = self.resolve_circle_collisions(nx, 0.0, nz, BOT_RADIUS, BOT_HEIGHT);
                // Evitar apilamiento entre bots
                let mut sep_x = rx;
                let mut sep_z = rz;
                for j in 0..n_bots {
                    if i == j || !self.bots[j].alive {
                        continue;
                    }
                    let sx = sep_x - self.bots[j].x;
                    let sz = sep_z - self.bots[j].z;
                    let d2 = sx * sx + sz * sz;
                    if d2 < 1.1 && d2 > 1e-5 {
                        let d = d2.sqrt();
                        let push = (1.05 - d) * 0.5;
                        sep_x += (sx / d) * push;
                        sep_z += (sz / d) * push;
                    }
                }
                self.bots[i].x = sep_x.clamp(-35.2, 35.2);
                self.bots[i].z = sep_z.clamp(-35.2, 35.2);
                self.bots[i].state = if self.bots[i].shoot_anim_timer > 0.0 { 2 } else { 1 };
            } else {
                self.bots[i].state = if self.bots[i].shoot_anim_timer > 0.0 { 2 } else { 0 };
            }
        }

        // Volcar estado de bots para Three.js (8 floats por bot)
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
            self.bot_render_buf[base + 7] = if b.alive { b.hp } else if b.death_timer > 0.0 { -1.0 } else { -2.0 };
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
        world.set_player_look(0.0, 0.0); // mirando hacia -Z
        for _ in 0..40 {
            world.step_player(1.0, 0.0, false, false, 0.016);
        }
        assert!(world.player_z() >= 22.0 + PLAYER_RADIUS - 0.02);
    }

    #[test]
    fn raycast_headshot_deals_multiplier_damage() {
        let mut world = TacticalWorld::new(20, 0.5, 3.0);
        world.reset_match(0, 1, 20, 0.5);
        // Colocar bot enemigo justo frente al jugador en z = 15
        world.bots[0].x = 0.0;
        world.bots[0].y = 0.0;
        world.bots[0].z = 15.0;
        world.set_player_look(0.0, 0.0015);
        let res = world.fire_player_shot(0.0, 34.0, 2.5);
        assert_eq!(res[0], 3.0);
        assert!(res[8] > 70.0);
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
