/*!
 * Tipos, estructuras de datos, constantes físicas y utilidades deterministas
 * compartidas por los submódulos del motor táctico WebAssembly.
 */

pub(crate) const GRID_MIN: f32 = -36.0;
pub(crate) const GRID_SIZE: usize = 72; // 1m por celda: [-36, 36]
pub(crate) const GRID_TOTAL: usize = GRID_SIZE * GRID_SIZE;
pub(crate) const MAX_CASINGS: usize = 48;

pub(crate) const PLAYER_RADIUS: f32 = 0.42;
pub(crate) const PLAYER_HEIGHT: f32 = 1.72;
pub(crate) const EYE_HEIGHT: f32 = 1.54;

pub(crate) const BOT_RADIUS: f32 = 0.44;
pub(crate) const BOT_HEIGHT: f32 = 1.78;
pub(crate) const BOT_EYE_HEIGHT: f32 = 1.44;
pub(crate) const BOT_MAX_SPEED: f32 = 4.15;
pub(crate) const BOT_MAG_SIZE: u8 = 30;
pub(crate) const BOT_RELOAD_SEC: f32 = 1.85;
pub(crate) const GRAVITY: f32 = 22.0;

#[derive(Clone, Copy)]
pub(crate) struct Aabb {
    pub(crate) min_x: f32,
    pub(crate) min_y: f32,
    pub(crate) min_z: f32,
    pub(crate) max_x: f32,
    pub(crate) max_y: f32,
    pub(crate) max_z: f32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum NodeKind {
    Interior,
    Doorway,
    Cover,
    Flank,
    Plaza,
}

#[derive(Clone, Copy)]
pub(crate) struct TacticalNode {
    pub(crate) x: f32,
    pub(crate) z: f32,
    pub(crate) kind: NodeKind,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum BotMode {
    Patrol,
    EnterBuilding,
    Engage,
    SeekCover,
    Hunt,
    Reload,
}

#[derive(Clone, Copy)]
pub(crate) struct BuildingZone {
    pub(crate) cx: f32,
    pub(crate) cz: f32,
    pub(crate) min_x: f32,
    pub(crate) max_x: f32,
    pub(crate) min_z: f32,
    pub(crate) max_z: f32,
    pub(crate) door_x: f32,
    pub(crate) door_z: f32,
    pub(crate) peek_x: f32,
    pub(crate) peek_z: f32,
}

pub(crate) const BUILDING_ZONES: [BuildingZone; 4] = [
    BuildingZone { cx: -22.0, cz: 14.0, min_x: -27.2, max_x: -16.8, min_z: 8.3, max_z: 19.7, door_x: -15.1, door_z: 14.0, peek_x: -17.6, peek_z: 14.0 },
    BuildingZone { cx: 22.0, cz: 14.0, min_x: 16.8, max_x: 27.2, min_z: 8.3, max_z: 19.7, door_x: 15.1, door_z: 14.0, peek_x: 17.6, peek_z: 14.0 },
    BuildingZone { cx: -22.0, cz: -14.0, min_x: -27.2, max_x: -16.8, min_z: -19.7, max_z: -8.3, door_x: -15.1, door_z: -14.0, peek_x: -17.6, peek_z: -14.0 },
    BuildingZone { cx: 22.0, cz: -14.0, min_x: 16.8, max_x: 27.2, min_z: -19.7, max_z: -8.3, door_x: 15.1, door_z: -14.0, peek_x: 17.6, peek_z: -14.0 },
];

#[derive(Clone)]
pub(crate) struct Bot {
    pub(crate) id: u32,
    pub(crate) team: u8, // 0 = Aliado, 1 = Hostil
    pub(crate) role: u8, // 0 = Asaltante, 1 = Flanqueador, 2 = Cobertura
    pub(crate) mode: BotMode,
    pub(crate) x: f32,
    pub(crate) y: f32,
    pub(crate) z: f32,
    pub(crate) yaw: f32,
    pub(crate) hp: f32,
    pub(crate) max_hp: f32,
    pub(crate) alive: bool,
    pub(crate) respawn_timer: f32,
    pub(crate) death_timer: f32,
    pub(crate) fire_cooldown: f32,
    pub(crate) burst_shots_left: u8,
    pub(crate) reaction_timer: f32,
    pub(crate) strafe_dir: f32,
    pub(crate) strafe_timer: f32,
    pub(crate) hold_timer: f32,
    pub(crate) goal_x: f32,
    pub(crate) goal_z: f32,
    pub(crate) replan_timer: f32,
    pub(crate) stuck_check_timer: f32,
    pub(crate) last_check_x: f32,
    pub(crate) last_check_z: f32,
    pub(crate) last_threat_x: f32,
    pub(crate) last_threat_z: f32,
    pub(crate) memory_timer: f32,
    pub(crate) under_fire_timer: f32,
    pub(crate) mag_ammo: u8,
    pub(crate) reload_timer: f32,
    pub(crate) state: u8, // 0 = Idle, 1 = Run, 2 = Shoot, 3 = Dead
    pub(crate) kills: u32,
    pub(crate) shoot_anim_timer: f32,
    pub(crate) los_scan_timer: f32,
    pub(crate) cached_target_idx: Option<i32>,
    pub(crate) path: Vec<(f32, f32)>,
    pub(crate) path_index: usize,
}

#[derive(Clone, Copy)]
pub(crate) struct Casing {
    pub(crate) x: f32,
    pub(crate) y: f32,
    pub(crate) z: f32,
    pub(crate) vx: f32,
    pub(crate) vy: f32,
    pub(crate) vz: f32,
    pub(crate) rx: f32,
    pub(crate) ry: f32,
    pub(crate) rz: f32,
    pub(crate) avx: f32,
    pub(crate) avy: f32,
    pub(crate) avz: f32,
    pub(crate) life: f32,
    pub(crate) bounced: bool,
}

#[inline]
pub(crate) fn next_rand(rng_state: &mut u32) -> f32 {
    let mut x = *rng_state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *rng_state = x;
    (x as f32) / (u32::MAX as f32)
}
