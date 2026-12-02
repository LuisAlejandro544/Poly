/*!
 * Inteligencia artificial táctica de bots aliados y hostiles:
 * asignación de roles (Asaltante, Flanqueador, Cobertura), cobertura que rompe
 * línea de visión, memoria espacial, percepción acústica por disparos, combate en ráfagas
 * y evasión anti-atascos usando la navegación A*.
 */

use crate::navigation::NavState;
use crate::physics::{has_line_of_sight, resolve_circle_collisions};
use crate::types::{
    next_rand, Aabb, Bot, BotMode, NodeKind, BOT_EYE_HEIGHT, BOT_HEIGHT, BOT_MAG_SIZE,
    BOT_MAX_SPEED, BOT_RADIUS, BOT_RELOAD_SEC,
};

pub(crate) struct BotStepCtx<'a> {
    pub(crate) bots: &'a mut Vec<Bot>,
    pub(crate) bot_render_buf: &'a mut Vec<f32>,
    pub(crate) nav: &'a mut NavState,
    pub(crate) colliders: &'a [Aabb],
    pub(crate) rng_state: &'a mut u32,
    pub(crate) event_buf: &'a mut Vec<f32>,
    pub(crate) player_x: f32,
    pub(crate) player_y: f32,
    pub(crate) player_z: f32,
    pub(crate) player_hp: &'a mut f32,
    pub(crate) player_alive: &'a mut bool,
    pub(crate) player_respawn: &'a mut f32,
    pub(crate) player_deaths: &'a mut u32,
    pub(crate) allied_score: &'a mut u32,
    pub(crate) hostile_score: &'a mut u32,
    pub(crate) target_score: u32,
    pub(crate) bot_accuracy: f32,
    pub(crate) ai_reaction_sec: f32,
    pub(crate) ai_turn_speed_rad: f32,
    pub(crate) ai_damage_scale: f32,
    pub(crate) ai_cover_hp_threshold: f32,
    pub(crate) respawn_delay: f32,
    pub(crate) match_over: &'a mut bool,
    pub(crate) winner_team: &'a mut i8,
}

fn turn_toward_yaw(current: f32, target: f32, max_step: f32) -> f32 {
    let mut diff = target - current;
    let two_pi = std::f32::consts::TAU;
    while diff > std::f32::consts::PI {
        diff -= two_pi;
    }
    while diff < -std::f32::consts::PI {
        diff += two_pi;
    }
    if diff.abs() <= max_step {
        target
    } else {
        current + diff.signum() * max_step
    }
}

pub(crate) fn make_bot(id: u32, team: u8, role: u8, sx: f32, sz: f32, slot: u32) -> Bot {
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
        los_scan_timer: (slot as f32) * 0.025,
        cached_target_idx: None,
        path: Vec::new(),
        path_index: 0,
    }
}

pub(crate) fn spawn_point_for(team: u8, slot: u32) -> (f32, f32) {
    const OFFSETS: [f32; 7] = [-14.0, -6.5, 6.5, 14.0, 0.0, -26.0, 26.0];
    let x = OFFSETS[(slot as usize) % OFFSETS.len()];
    let z = if team == 0 { 29.5 } else { -29.5 };
    (x, z)
}

pub(crate) fn set_bot_goal(
    bot: &mut Bot,
    nav: &mut NavState,
    colliders: &[Aabb],
    gx: f32,
    gz: f32,
    immediate: bool,
) {
    bot.goal_x = gx;
    bot.goal_z = gz;
    if immediate || bot.replan_timer <= 0.0 || bot.path.is_empty() {
        let bx = bot.x;
        let bz = bot.z;
        let path = nav.compute_path(colliders, bx, bz, gx, gz);
        bot.path = path;
        bot.path_index = 0;
        bot.replan_timer = 0.65;
    }
}

pub(crate) fn assign_tactical_goal(
    bots: &mut [Bot],
    bot_idx: usize,
    nav: &mut NavState,
    colliders: &[Aabb],
    rng_state: &mut u32,
    threat: Option<(f32, f32)>,
    force_immediate: bool,
) {
    let bx = bots[bot_idx].x;
    let bz = bots[bot_idx].z;
    let bot_id = bots[bot_idx].id;
    let bot_team = bots[bot_idx].team;
    let bot_role = bots[bot_idx].role;
    let bot_mode = bots[bot_idx].mode;
    let memory_timer = bots[bot_idx].memory_timer;
    let last_tx = bots[bot_idx].last_threat_x;
    let last_tz = bots[bot_idx].last_threat_z;

    // 1. Si busca cobertura o recarga ante amenaza conocida, priorizar nodos que bloqueen línea de visión
    if bot_mode == BotMode::SeekCover || bot_mode == BotMode::Reload {
        if let Some((tx, tz)) = threat {
            let mut best_pos: Option<(f32, f32)> = None;
            let mut best_score = -1e9_f32;
            for n in &nav.tactical_nodes {
                let d_self = ((n.x - bx).powi(2) + (n.z - bz).powi(2)).sqrt();
                if d_self < 1.2 || d_self > 22.0 {
                    continue;
                }
                let blocks_los = !has_line_of_sight(colliders, n.x, 1.35, n.z, tx, 1.45, tz);
                let mut score = if blocks_los { 70.0 } else { -15.0 };
                match n.kind {
                    NodeKind::Interior | NodeKind::Doorway => score += 18.0,
                    NodeKind::Cover => score += 12.0,
                    _ => {}
                }
                score -= d_self * 1.8;

                for other in bots.iter() {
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
                set_bot_goal(&mut bots[bot_idx], nav, colliders, gx, gz, force_immediate);
                return;
            }
        }
    }

    // 2. Si persigue la última posición vista de un enemigo, avanzar hacia allá
    if bot_mode == BotMode::Hunt && memory_timer > 0.0 {
        set_bot_goal(&mut bots[bot_idx], nav, colliders, last_tx, last_tz, force_immediate);
        return;
    }

    // 3. Patrulla inteligente según rol: entrar a casas, flanquear callejones o tomar plaza
    let mut weighted_indices: Vec<usize> = Vec::with_capacity(nav.tactical_nodes.len());
    let mut fallback_indices: Vec<usize> = Vec::with_capacity(nav.tactical_nodes.len());

    for (idx, n) in nav.tactical_nodes.iter().enumerate() {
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
        bots[bot_idx].mode = BotMode::Patrol;
        set_bot_goal(&mut bots[bot_idx], nav, colliders, 0.0, 0.0, force_immediate);
        return;
    }

    let pick_pos = ((next_rand(rng_state) * pool.len() as f32) as usize).min(pool.len() - 1);
    let picked = nav.tactical_nodes[pool[pick_pos]];
    bots[bot_idx].mode = match picked.kind {
        NodeKind::Interior | NodeKind::Doorway => BotMode::EnterBuilding,
        _ => BotMode::Patrol,
    };
    set_bot_goal(&mut bots[bot_idx], nav, colliders, picked.x, picked.z, force_immediate);
}

pub(crate) fn notify_gunshot(
    bots: &mut [Bot],
    nav: &mut NavState,
    colliders: &[Aabb],
    shooter_x: f32,
    shooter_z: f32,
    shooter_team: u8,
    radius: f32,
) {
    let r2 = radius * radius;
    for idx in 0..bots.len() {
        if !bots[idx].alive || bots[idx].team == shooter_team {
            continue;
        }
        if matches!(bots[idx].mode, BotMode::Engage | BotMode::SeekCover) {
            continue;
        }
        let dx = shooter_x - bots[idx].x;
        let dz = shooter_z - bots[idx].z;
        if dx * dx + dz * dz < r2 {
            bots[idx].last_threat_x = shooter_x;
            bots[idx].last_threat_z = shooter_z;
            bots[idx].memory_timer = 4.0;
            bots[idx].mode = BotMode::Hunt;
            set_bot_goal(&mut bots[idx], nav, colliders, shooter_x, shooter_z, true);
        }
    }
}

pub(crate) fn follow_bot_path(bot: &mut Bot) -> (f32, f32) {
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

pub(crate) fn flush_bot_render_buffer(bots: &[Bot], bot_render_buf: &mut Vec<f32>) {
    bot_render_buf.resize(bots.len() * 8, 0.0);
    for (idx, b) in bots.iter().enumerate() {
        let base = idx * 8;
        bot_render_buf[base] = b.id as f32;
        bot_render_buf[base + 1] = b.team as f32;
        bot_render_buf[base + 2] = b.x;
        bot_render_buf[base + 3] = b.y;
        bot_render_buf[base + 4] = b.z;
        bot_render_buf[base + 5] = b.yaw;
        bot_render_buf[base + 6] = b.state as f32;
        bot_render_buf[base + 7] = if b.alive {
            b.hp
        } else if b.death_timer > 0.0 {
            -1.0
        } else {
            -2.0
        };
    }
}

fn update_win_condition(ctx: &mut BotStepCtx<'_>) {
    if *ctx.allied_score >= ctx.target_score {
        *ctx.match_over = true;
        *ctx.winner_team = 0;
    } else if *ctx.hostile_score >= ctx.target_score {
        *ctx.match_over = true;
        *ctx.winner_team = 1;
    }
}

pub(crate) fn step_bots(ctx: &mut BotStepCtx<'_>, dt: f32) {
    let n_bots = ctx.bots.len();
    for i in 0..n_bots {
        if !ctx.bots[i].alive {
            ctx.bots[i].death_timer = (ctx.bots[i].death_timer - dt).max(0.0);
            ctx.bots[i].respawn_timer -= dt;
            if ctx.bots[i].respawn_timer <= 0.0 {
                let team = ctx.bots[i].team;
                let (sx, sz) = spawn_point_for(team, ctx.bots[i].id);
                ctx.bots[i].x = sx;
                ctx.bots[i].y = 0.0;
                ctx.bots[i].z = sz;
                ctx.bots[i].hp = ctx.bots[i].max_hp;
                ctx.bots[i].alive = true;
                ctx.bots[i].mag_ammo = BOT_MAG_SIZE;
                ctx.bots[i].reload_timer = 0.0;
                ctx.bots[i].under_fire_timer = 0.0;
                ctx.bots[i].memory_timer = 0.0;
                ctx.bots[i].mode = BotMode::Patrol;
                ctx.bots[i].state = 1;
                ctx.bots[i].fire_cooldown = 0.5;
                ctx.bots[i].last_check_x = sx;
                ctx.bots[i].last_check_z = sz;
                ctx.bots[i].los_scan_timer = 0.0;
                ctx.bots[i].cached_target_idx = None;
                assign_tactical_goal(ctx.bots, i, ctx.nav, ctx.colliders, ctx.rng_state, None, true);
            }
            continue;
        }

        ctx.bots[i].shoot_anim_timer = (ctx.bots[i].shoot_anim_timer - dt).max(0.0);
        ctx.bots[i].under_fire_timer = (ctx.bots[i].under_fire_timer - dt).max(0.0);
        ctx.bots[i].memory_timer = (ctx.bots[i].memory_timer - dt).max(0.0);
        ctx.bots[i].replan_timer = (ctx.bots[i].replan_timer - dt).max(0.0);
        ctx.bots[i].fire_cooldown = (ctx.bots[i].fire_cooldown - dt).max(0.0);

        if ctx.bots[i].reload_timer > 0.0 {
            ctx.bots[i].reload_timer -= dt;
            if ctx.bots[i].reload_timer <= 0.0 {
                ctx.bots[i].mag_ammo = BOT_MAG_SIZE;
                ctx.bots[i].burst_shots_left = 4 + ((next_rand(ctx.rng_state) * 3.0) as u8);
                if ctx.bots[i].mode == BotMode::Reload {
                    ctx.bots[i].mode = BotMode::Patrol;
                }
            }
        }

        let my_team = ctx.bots[i].team;
        let bx = ctx.bots[i].x;
        let bz = ctx.bots[i].z;

        // Buscar objetivo enemigo más cercano con línea de visión (escaneo completo cada ~0.14s,
        // en frames intermedios solo revalida el objetivo cacheado para ahorrar ~75% de raycasts)
        ctx.bots[i].los_scan_timer = (ctx.bots[i].los_scan_timer - dt).max(0.0);
        let mut best_target: Option<(i32, f32, f32, f32, f32)> = None;
        let mut best_dist = 52.0_f32;

        if ctx.bots[i].los_scan_timer <= 0.0 {
            ctx.bots[i].los_scan_timer = 0.14;
            if my_team == 1 && *ctx.player_alive {
                let dx = ctx.player_x - bx;
                let dz = ctx.player_z - bz;
                let d = (dx * dx + dz * dz).sqrt();
                if d < best_dist
                    && has_line_of_sight(
                        ctx.colliders,
                        bx,
                        BOT_EYE_HEIGHT,
                        bz,
                        ctx.player_x,
                        ctx.player_y + 1.38,
                        ctx.player_z,
                    )
                {
                    best_dist = d;
                    best_target = Some((-1, ctx.player_x, ctx.player_y + 1.32, ctx.player_z, d));
                }
            }

            for j in 0..n_bots {
                if !ctx.bots[j].alive || ctx.bots[j].team == my_team {
                    continue;
                }
                let ox = ctx.bots[j].x;
                let oz = ctx.bots[j].z;
                let d = ((ox - bx).powi(2) + (oz - bz).powi(2)).sqrt();
                if d < best_dist && has_line_of_sight(ctx.colliders, bx, BOT_EYE_HEIGHT, bz, ox, 1.35, oz) {
                    best_dist = d;
                    best_target = Some((j as i32, ox, 1.35, oz, d));
                }
            }
            ctx.bots[i].cached_target_idx = best_target.map(|t| t.0);
        } else if let Some(cached_idx) = ctx.bots[i].cached_target_idx {
            if cached_idx == -1 && my_team == 1 && *ctx.player_alive {
                let dx = ctx.player_x - bx;
                let dz = ctx.player_z - bz;
                let d = (dx * dx + dz * dz).sqrt();
                if d < best_dist
                    && has_line_of_sight(
                        ctx.colliders,
                        bx,
                        BOT_EYE_HEIGHT,
                        bz,
                        ctx.player_x,
                        ctx.player_y + 1.38,
                        ctx.player_z,
                    )
                {
                    best_target = Some((-1, ctx.player_x, ctx.player_y + 1.32, ctx.player_z, d));
                } else {
                    ctx.bots[i].cached_target_idx = None;
                }
            } else if cached_idx >= 0 && (cached_idx as usize) < n_bots {
                let j = cached_idx as usize;
                if ctx.bots[j].alive && ctx.bots[j].team != my_team {
                    let ox = ctx.bots[j].x;
                    let oz = ctx.bots[j].z;
                    let d = ((ox - bx).powi(2) + (oz - bz).powi(2)).sqrt();
                    if d < best_dist && has_line_of_sight(ctx.colliders, bx, BOT_EYE_HEIGHT, bz, ox, 1.35, oz) {
                        best_target = Some((cached_idx, ox, 1.35, oz, d));
                    } else {
                        ctx.bots[i].cached_target_idx = None;
                    }
                } else {
                    ctx.bots[i].cached_target_idx = None;
                }
            } else {
                ctx.bots[i].cached_target_idx = None;
            }
        }

        let mut move_x = 0.0_f32;
        let mut move_z = 0.0_f32;
        let mut speed = BOT_MAX_SPEED;

        if let Some((target_idx, tx, ty, tz, dist)) = best_target {
            ctx.bots[i].last_threat_x = tx;
            ctx.bots[i].last_threat_z = tz;
            ctx.bots[i].memory_timer = 4.5;

            let to_x = (tx - bx) / dist.max(0.01);
            let to_z = (tz - bz) / dist.max(0.01);
            let desired_yaw = (-to_x).atan2(-to_z);
            let max_turn = ctx.ai_turn_speed_rad * dt;
            ctx.bots[i].yaw = turn_toward_yaw(ctx.bots[i].yaw, desired_yaw, max_turn);

            if ctx.bots[i].mag_ammo == 0 && ctx.bots[i].reload_timer <= 0.0 {
                ctx.bots[i].reload_timer = BOT_RELOAD_SEC;
                ctx.bots[i].mode = BotMode::Reload;
                assign_tactical_goal(ctx.bots, i, ctx.nav, ctx.colliders, ctx.rng_state, Some((tx, tz)), true);
            }

            // Si está herido (según umbral de dificultad) o recargando, correr hacia cobertura mediante ruta A*
            if ctx.bots[i].mode == BotMode::Reload
                || (ctx.bots[i].hp < ctx.ai_cover_hp_threshold && ctx.bots[i].under_fire_timer > 0.35)
            {
                ctx.bots[i].mode = BotMode::SeekCover;
                let (mx, mz) = follow_bot_path(&mut ctx.bots[i]);
                move_x = mx;
                move_z = mz;
            } else {
                let was_engaging = ctx.bots[i].mode == BotMode::Engage;
                ctx.bots[i].mode = BotMode::Engage;
                if !was_engaging {
                    ctx.bots[i].reaction_timer =
                        ctx.ai_reaction_sec * (0.8 + 0.4 * next_rand(ctx.rng_state));
                }
                ctx.bots[i].strafe_timer -= dt;
                if ctx.bots[i].strafe_timer <= 0.0 {
                    ctx.bots[i].strafe_timer = 0.75 + next_rand(ctx.rng_state) * 1.15;
                    ctx.bots[i].strafe_dir = -ctx.bots[i].strafe_dir;
                }

                let desired_dist = match ctx.bots[i].role {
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
                let perp_x = -to_z * ctx.bots[i].strafe_dir;
                let perp_z = to_x * ctx.bots[i].strafe_dir;
                move_x = to_x * push + perp_x * 0.72;
                move_z = to_z * push + perp_z * 0.72;
                speed = BOT_MAX_SPEED * 0.84;

                // Tiempo de reacción humano, puntería alineada y ráfagas con flinch bajo fuego
                let mut yaw_err = (desired_yaw - ctx.bots[i].yaw).abs();
                if yaw_err > std::f32::consts::PI {
                    yaw_err = std::f32::consts::TAU - yaw_err;
                }
                ctx.bots[i].reaction_timer = (ctx.bots[i].reaction_timer - dt).max(0.0);
                if ctx.bots[i].reaction_timer <= 0.0
                    && yaw_err < 0.38
                    && ctx.bots[i].fire_cooldown <= 0.0
                    && ctx.bots[i].reload_timer <= 0.0
                    && ctx.bots[i].mag_ammo > 0
                {
                    ctx.bots[i].mag_ammo -= 1;
                    if ctx.bots[i].burst_shots_left > 0 {
                        ctx.bots[i].burst_shots_left -= 1;
                    }
                    ctx.bots[i].shoot_anim_timer = 0.16;

                    if ctx.bots[i].burst_shots_left == 0 {
                        ctx.bots[i].fire_cooldown = 0.42 + next_rand(ctx.rng_state) * 0.35;
                        ctx.bots[i].burst_shots_left = 3 + ((next_rand(ctx.rng_state) * 4.0) as u8);
                    } else {
                        ctx.bots[i].fire_cooldown = 0.12 + next_rand(ctx.rng_state) * 0.08;
                    }

                    let dist_factor = (1.0 - dist / 60.0).max(0.32);
                    let moving_penalty = 0.88;
                    let flinch_penalty = if ctx.bots[i].under_fire_timer > 1.4 { 0.78 } else { 1.0 };
                    let hit = next_rand(ctx.rng_state)
                        < (ctx.bot_accuracy * dist_factor * moving_penalty * flinch_penalty);

                    let muzzle_x = bx - ctx.bots[i].yaw.sin() * 0.55;
                    let muzzle_z = bz - ctx.bots[i].yaw.cos() * 0.55;
                    let end_x = if hit { tx } else { tx + (next_rand(ctx.rng_state) - 0.5) * 2.2 };
                    let end_y = if hit { ty } else { ty + (next_rand(ctx.rng_state) - 0.5) * 1.2 };
                    let end_z = if hit { tz } else { tz + (next_rand(ctx.rng_state) - 0.5) * 2.2 };

                    // Evento disparo (tipo 1.0)
                    ctx.event_buf.push(1.0);
                    ctx.event_buf.push(muzzle_x);
                    ctx.event_buf.push(1.38);
                    ctx.event_buf.push(muzzle_z);
                    ctx.event_buf.push(end_x);
                    ctx.event_buf.push(end_y);
                    ctx.event_buf.push(end_z);
                    ctx.event_buf.push(my_team as f32);

                    if hit {
                        let dmg = (8.5 + next_rand(ctx.rng_state) * 5.0) * ctx.ai_damage_scale;
                        if target_idx == -1 {
                            *ctx.player_hp -= dmg;
                            ctx.event_buf.push(2.0);
                            ctx.event_buf.push(bx);
                            ctx.event_buf.push(1.4);
                            ctx.event_buf.push(bz);
                            ctx.event_buf.push(dmg);
                            ctx.event_buf.push(ctx.bots[i].id as f32);
                            ctx.event_buf.push(0.0);
                            ctx.event_buf.push(my_team as f32);

                            if *ctx.player_hp <= 0.0 {
                                *ctx.player_hp = 0.0;
                                *ctx.player_alive = false;
                                *ctx.player_respawn = ctx.respawn_delay;
                                *ctx.player_deaths += 1;
                                ctx.bots[i].kills += 1;
                                *ctx.hostile_score += 1;
                                update_win_condition(ctx);
                            }
                        } else {
                            let tidx = target_idx as usize;
                            ctx.bots[tidx].hp -= dmg;
                            ctx.bots[tidx].under_fire_timer = 2.0;
                            ctx.bots[tidx].last_threat_x = bx;
                            ctx.bots[tidx].last_threat_z = bz;
                            ctx.bots[tidx].memory_timer = 4.0;

                            if ctx.bots[tidx].hp <= 0.0 {
                                ctx.bots[tidx].hp = 0.0;
                                ctx.bots[tidx].alive = false;
                                ctx.bots[tidx].state = 3;
                                ctx.bots[tidx].death_timer = 1.1;
                                ctx.bots[tidx].respawn_timer = ctx.respawn_delay;
                                ctx.bots[i].kills += 1;
                                if my_team == 0 {
                                    *ctx.allied_score += 1;
                                } else {
                                    *ctx.hostile_score += 1;
                                }
                                ctx.event_buf.push(3.0);
                                ctx.event_buf.push(ctx.bots[i].id as f32);
                                ctx.event_buf.push(ctx.bots[tidx].id as f32);
                                ctx.event_buf.push(my_team as f32);
                                ctx.event_buf.push(0.0);
                                ctx.event_buf.push(0.0);
                                ctx.event_buf.push(0.0);
                                ctx.event_buf.push(0.0);
                                update_win_condition(ctx);
                            } else if ctx.bots[tidx].hp < ctx.ai_cover_hp_threshold {
                                ctx.bots[tidx].mode = BotMode::SeekCover;
                                assign_tactical_goal(ctx.bots, tidx, ctx.nav, ctx.colliders, ctx.rng_state, Some((bx, bz)), true);
                            }
                        }
                    }
                }
            }
        } else {
            // Sin línea de visión directa: recargar si es bajo, perseguir última amenaza o patrullar vía A*
            ctx.bots[i].reaction_timer = ctx.ai_reaction_sec;
            if ctx.bots[i].mag_ammo < 12 && ctx.bots[i].reload_timer <= 0.0 {
                ctx.bots[i].reload_timer = BOT_RELOAD_SEC;
            }

            if ctx.bots[i].memory_timer > 0.0 && ctx.bots[i].mode != BotMode::SeekCover {
                ctx.bots[i].mode = BotMode::Hunt;
                let tx = ctx.bots[i].last_threat_x;
                let tz = ctx.bots[i].last_threat_z;
                set_bot_goal(&mut ctx.bots[i], ctx.nav, ctx.colliders, tx, tz, false);
            }

            let (mx, mz) = follow_bot_path(&mut ctx.bots[i]);
            move_x = mx;
            move_z = mz;

            if move_x == 0.0 && move_z == 0.0 {
                if ctx.bots[i].hold_timer <= 0.0 {
                    ctx.bots[i].hold_timer = 1.1 + next_rand(ctx.rng_state) * 1.4;
                    let look_z = if my_team == 0 { -10.0 } else { 10.0 };
                    let target_yaw = (-(0.0 - bx)).atan2(-(look_z - bz));
                    ctx.bots[i].yaw = turn_toward_yaw(ctx.bots[i].yaw, target_yaw, ctx.ai_turn_speed_rad * dt);
                } else {
                    ctx.bots[i].hold_timer -= dt;
                    if ctx.bots[i].hold_timer <= 0.0 {
                        ctx.bots[i].mode = BotMode::Patrol;
                        assign_tactical_goal(ctx.bots, i, ctx.nav, ctx.colliders, ctx.rng_state, None, true);
                    }
                }
            } else {
                let move_yaw = (-move_x).atan2(-move_z);
                ctx.bots[i].yaw = turn_toward_yaw(ctx.bots[i].yaw, move_yaw, ctx.ai_turn_speed_rad * dt);
            }
        }

        let mlen = (move_x * move_x + move_z * move_z).sqrt();
        if mlen > 0.05 {
            let nx = bx + (move_x / mlen) * speed * dt;
            let nz = bz + (move_z / mlen) * speed * dt;
            let (rx, rz) = resolve_circle_collisions(ctx.colliders, nx, 0.0, nz, BOT_RADIUS, BOT_HEIGHT);
            let mut sep_x = rx;
            let mut sep_z = rz;
            for j in 0..n_bots {
                if i == j || !ctx.bots[j].alive {
                    continue;
                }
                let sx = sep_x - ctx.bots[j].x;
                let sz = sep_z - ctx.bots[j].z;
                let d2 = sx * sx + sz * sz;
                if d2 < 1.05 && d2 > 1e-5 {
                    let d = d2.sqrt();
                    let push = (1.02 - d) * 0.5;
                    sep_x += (sx / d) * push;
                    sep_z += (sz / d) * push;
                }
            }
            let (fx, fz) = resolve_circle_collisions(ctx.colliders, sep_x, 0.0, sep_z, BOT_RADIUS, BOT_HEIGHT);
            ctx.bots[i].x = fx.clamp(-35.2, 35.2);
            ctx.bots[i].z = fz.clamp(-35.2, 35.2);
            ctx.bots[i].state = if ctx.bots[i].shoot_anim_timer > 0.0 { 2 } else { 1 };

            // Detector anti-atasco: si apenas se movió en 0.75s, recalcular ruta A*
            ctx.bots[i].stuck_check_timer -= dt;
            if ctx.bots[i].stuck_check_timer <= 0.0 {
                let moved = ((ctx.bots[i].x - ctx.bots[i].last_check_x).powi(2)
                    + (ctx.bots[i].z - ctx.bots[i].last_check_z).powi(2))
                .sqrt();
                ctx.bots[i].last_check_x = ctx.bots[i].x;
                ctx.bots[i].last_check_z = ctx.bots[i].z;
                ctx.bots[i].stuck_check_timer = 0.75;
                if moved < 0.25 {
                    ctx.bots[i].path.clear();
                    assign_tactical_goal(ctx.bots, i, ctx.nav, ctx.colliders, ctx.rng_state, None, true);
                }
            }
        } else {
            ctx.bots[i].state = if ctx.bots[i].shoot_anim_timer > 0.0 { 2 } else { 0 };
        }
    }

    flush_bot_render_buffer(ctx.bots, ctx.bot_render_buf);
}
