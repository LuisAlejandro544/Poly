/*!
 * Motor táctico central compilado a WebAssembly (Rust).
 * Orquesta los submódulos de físicas (`physics`), navegación A* (`navigation`),
 * IA táctica de bots (`bot_ai`) y física de casquillos (`casings`), exponiendo la
 * interfaz pública `TacticalWorld` consumida desde TypeScript/Three.js.
 */

mod bot_ai;
mod casings;
mod navigation;
mod physics;
mod types;

use wasm_bindgen::prelude::*;

use crate::bot_ai::{
    assign_tactical_goal, flush_bot_render_buffer, make_bot, notify_gunshot, spawn_point_for,
    step_bots, BotStepCtx,
};
use crate::casings::CasingPool;
use crate::navigation::NavState;
use crate::physics::{ray_sphere, raycast_world_dist, resolve_circle_collisions};
use crate::types::{
    next_rand, Aabb, Bot, BotMode, EYE_HEIGHT, GRAVITY, PLAYER_HEIGHT, PLAYER_RADIUS,
};

#[wasm_bindgen]
pub struct TacticalWorld {
    colliders: Vec<Aabb>,
    nav: NavState,
    bots: Vec<Bot>,
    casings: CasingPool,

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
    player_eye_height: f32,

    // Marcador y reglas (sincronizadas desde Lua)
    allied_score: u32,
    hostile_score: u32,
    target_score: u32,
    bot_accuracy: f32,
    ai_reaction_sec: f32,
    ai_turn_speed_rad: f32,
    ai_damage_scale: f32,
    ai_cover_hp_threshold: f32,
    respawn_delay: f32,
    match_time: f32,
    match_over: bool,
    winner_team: i8, // -1 = ninguno, 0 = aliados, 1 = hostiles

    // Búferes planos para lectura desde JS/Three.js
    bot_render_buf: Vec<f32>,
    event_buf: Vec<f32>, // Eventos por frame: [tipo, ...] de longitud múltiplo de 8
    rng_state: u32,
}

#[wasm_bindgen]
impl TacticalWorld {
    #[wasm_bindgen(constructor)]
    pub fn new(target_score: u32, bot_accuracy: f32, respawn_delay: f32) -> TacticalWorld {
        TacticalWorld {
            colliders: Vec::with_capacity(64),
            nav: NavState::new(),
            bots: Vec::with_capacity(16),
            casings: CasingPool::new(),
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
            player_eye_height: EYE_HEIGHT,
            allied_score: 0,
            hostile_score: 0,
            target_score: target_score.max(1),
            bot_accuracy: bot_accuracy.clamp(0.1, 0.95),
            ai_reaction_sec: 0.30,
            ai_turn_speed_rad: 7.4,
            ai_damage_scale: 0.96,
            ai_cover_hp_threshold: 44.0,
            respawn_delay: respawn_delay.max(1.0),
            match_time: 0.0,
            match_over: false,
            winner_team: -1,
            bot_render_buf: Vec::new(),
            event_buf: Vec::with_capacity(128),
            rng_state: 0x9E3779B9,
        }
    }

    pub fn clear_colliders(&mut self) {
        self.colliders.clear();
        self.nav.mark_dirty();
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
        self.nav.mark_dirty();
    }

    pub fn reset_match(&mut self, allies_count: u32, hostiles_count: u32, target_score: u32, bot_accuracy: f32) {
        self.nav.ensure_ready(&self.colliders);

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
        self.player_eye_height = EYE_HEIGHT;

        self.casings.clear();
        self.event_buf.clear();

        self.bots.clear();
        let mut id_counter = 1_u32;

        for i in 0..allies_count {
            let (sx, sz) = spawn_point_for(0, i);
            self.bots.push(make_bot(id_counter, 0, (i % 3) as u8, sx, sz, i));
            id_counter += 1;
        }

        for i in 0..hostiles_count {
            let (sx, sz) = spawn_point_for(1, i);
            self.bots.push(make_bot(id_counter, 1, (i % 3) as u8, sx, sz, i));
            id_counter += 1;
        }

        for idx in 0..self.bots.len() {
            assign_tactical_goal(
                &mut self.bots,
                idx,
                &mut self.nav,
                &self.colliders,
                &mut self.rng_state,
                None,
                true,
            );
        }

        flush_bot_render_buffer(&self.bots, &mut self.bot_render_buf);
    }

    pub fn set_ai_profile(&mut self, reaction_sec: f32, turn_speed_rad: f32, damage_scale: f32, cover_hp: f32) {
        self.ai_reaction_sec = reaction_sec.clamp(0.08, 0.85);
        self.ai_turn_speed_rad = turn_speed_rad.clamp(2.5, 16.0);
        self.ai_damage_scale = damage_scale.clamp(0.4, 2.0);
        self.ai_cover_hp_threshold = cover_hp.clamp(15.0, 75.0);
    }

    pub fn sync_player_elevation(&mut self, y: f32) {
        self.player_y = y.max(0.0);
    }

    pub fn set_player_eye_height(&mut self, eye_height: f32) {
        self.player_eye_height = eye_height.clamp(0.32, EYE_HEIGHT);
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
                self.player_eye_height = EYE_HEIGHT;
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
        (nx, nz) = resolve_circle_collisions(&self.colliders, nx, ny, nz, PLAYER_RADIUS, PLAYER_HEIGHT);
        self.player_x = nx.clamp(-35.5, 35.5);
        self.player_y = ny;
        self.player_z = nz.clamp(-35.5, 35.5);
    }

    /// Disparo del jugador con dispersión. Retorna un arreglo empaquetado:
    /// [hit_type (0=aire, 1=mundo, 2=bot_cuerpo, 3=bot_cabeza), hit_x, hit_y, hit_z, nx, ny, nz, killed_bot_id, damage_dealt]
    pub fn fire_player_shot(&mut self, spread_rad: f32, base_damage: f32, headshot_mult: f32) -> Vec<f32> {
        if !self.player_alive || self.match_over {
            return vec![0.0; 9];
        }

        let ox = self.player_x;
        let oy = self.player_y + self.player_eye_height;
        let oz = self.player_z;

        let r1 = (next_rand(&mut self.rng_state) - 0.5) * 2.0 * spread_rad;
        let r2 = (next_rand(&mut self.rng_state) - 0.5) * 2.0 * spread_rad;
        let yaw = self.player_yaw + r1;
        let pitch = (self.player_pitch + r2).clamp(-1.49, 1.49);

        let cos_p = pitch.cos();
        let dx = -yaw.sin() * cos_p;
        let dy = pitch.sin();
        let dz = -yaw.cos() * cos_p;

        let (world_t, nx, ny, nz) = raycast_world_dist(&self.colliders, ox, oy, oz, dx, dy, dz, 140.0);

        let mut best_bot_idx: Option<usize> = None;
        let mut best_t = world_t;
        let mut best_head = false;

        for (idx, bot) in self.bots.iter().enumerate() {
            if !bot.alive || bot.team == 0 {
                continue;
            }
            if let Some(t_head) = ray_sphere(ox, oy, oz, dx, dy, dz, bot.x, bot.y + 1.56, bot.z, 0.25) {
                if t_head < best_t {
                    best_t = t_head;
                    best_bot_idx = Some(idx);
                    best_head = true;
                }
            }
            for cy in [bot.y + 1.12, bot.y + 0.65] {
                if let Some(t_body) = ray_sphere(ox, oy, oz, dx, dy, dz, bot.x, cy, bot.z, 0.40) {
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
        self.nav.ensure_ready(&self.colliders);
        notify_gunshot(&mut self.bots, &mut self.nav, &self.colliders, ox, oz, 0, 26.0);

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
                assign_tactical_goal(
                    &mut self.bots,
                    idx,
                    &mut self.nav,
                    &self.colliders,
                    &mut self.rng_state,
                    Some((ox, oz)),
                    true,
                );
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

    pub fn spawn_casing(&mut self, x: f32, y: f32, z: f32, vx: f32, vy: f32, vz: f32) {
        self.casings.spawn(&mut self.rng_state, x, y, z, vx, vy, vz);
    }

    pub fn step_simulation(&mut self, dt: f32) {
        let dt = dt.min(0.05);
        self.event_buf.clear();
        self.nav.ensure_ready(&self.colliders);

        self.casings.step(dt);

        if self.match_over {
            return;
        }
        self.match_time += dt;

        let mut ctx = BotStepCtx {
            bots: &mut self.bots,
            bot_render_buf: &mut self.bot_render_buf,
            nav: &mut self.nav,
            colliders: &self.colliders,
            rng_state: &mut self.rng_state,
            event_buf: &mut self.event_buf,
            player_x: self.player_x,
            player_y: self.player_y,
            player_z: self.player_z,
            player_hp: &mut self.player_hp,
            player_alive: &mut self.player_alive,
            player_respawn: &mut self.player_respawn,
            player_deaths: &mut self.player_deaths,
            allied_score: &mut self.allied_score,
            hostile_score: &mut self.hostile_score,
            target_score: self.target_score,
            bot_accuracy: self.bot_accuracy,
            ai_reaction_sec: self.ai_reaction_sec,
            ai_turn_speed_rad: self.ai_turn_speed_rad,
            ai_damage_scale: self.ai_damage_scale,
            ai_cover_hp_threshold: self.ai_cover_hp_threshold,
            respawn_delay: self.respawn_delay,
            match_over: &mut self.match_over,
            winner_team: &mut self.winner_team,
        };
        step_bots(&mut ctx, dt);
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
    pub fn get_casing_data(&self) -> Vec<f32> { self.casings.render_buf.clone() }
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
        world.nav.ensure_ready(&world.colliders);
        let path = world.nav.compute_path(&world.colliders, 0.0, 5.0, 0.0, -5.0);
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
