/* tslint:disable */
/* eslint-disable */

export class TacticalWorld {
    free(): void;
    [Symbol.dispose](): void;
    add_collider(min_x: number, min_y: number, min_z: number, max_x: number, max_y: number, max_z: number): void;
    allied_score(): number;
    clear_colliders(): void;
    /**
     * Disparo del jugador con dispersión. Retorna un arreglo empaquetado:
     * [hit_type (0=aire, 1=mundo, 2=bot_cuerpo, 3=bot_cabeza), hit_x, hit_y, hit_z, nx, ny, nz, killed_bot_id, damage_dealt]
     */
    fire_player_shot(spread_rad: number, base_damage: number, headshot_mult: number): Float32Array;
    get_bot_data(): Float32Array;
    get_casing_data(): Float32Array;
    get_events(): Float32Array;
    hostile_score(): number;
    match_over(): boolean;
    match_time(): number;
    constructor(target_score: number, bot_accuracy: number, respawn_delay: number);
    player_alive(): boolean;
    player_deaths(): number;
    player_headshots(): number;
    player_hp(): number;
    player_kills(): number;
    player_respawn(): number;
    player_x(): number;
    player_y(): number;
    player_z(): number;
    reset_match(allies_count: number, hostiles_count: number, target_score: number, bot_accuracy: number): void;
    set_player_look(yaw: number, pitch: number): void;
    spawn_casing(x: number, y: number, z: number, vx: number, vy: number, vz: number): void;
    step_player(move_forward: number, move_right: number, sprint: boolean, jump: boolean, dt: number): void;
    step_simulation(dt: number): void;
    winner_team(): number;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_tacticalworld_free: (a: number, b: number) => void;
    readonly tacticalworld_add_collider: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly tacticalworld_allied_score: (a: number) => number;
    readonly tacticalworld_clear_colliders: (a: number) => void;
    readonly tacticalworld_fire_player_shot: (a: number, b: number, c: number, d: number) => [number, number];
    readonly tacticalworld_get_bot_data: (a: number) => [number, number];
    readonly tacticalworld_get_casing_data: (a: number) => [number, number];
    readonly tacticalworld_get_events: (a: number) => [number, number];
    readonly tacticalworld_hostile_score: (a: number) => number;
    readonly tacticalworld_match_over: (a: number) => number;
    readonly tacticalworld_match_time: (a: number) => number;
    readonly tacticalworld_new: (a: number, b: number, c: number) => number;
    readonly tacticalworld_player_alive: (a: number) => number;
    readonly tacticalworld_player_deaths: (a: number) => number;
    readonly tacticalworld_player_headshots: (a: number) => number;
    readonly tacticalworld_player_hp: (a: number) => number;
    readonly tacticalworld_player_kills: (a: number) => number;
    readonly tacticalworld_player_respawn: (a: number) => number;
    readonly tacticalworld_player_x: (a: number) => number;
    readonly tacticalworld_player_y: (a: number) => number;
    readonly tacticalworld_player_z: (a: number) => number;
    readonly tacticalworld_reset_match: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly tacticalworld_set_player_look: (a: number, b: number, c: number) => void;
    readonly tacticalworld_spawn_casing: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly tacticalworld_step_player: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly tacticalworld_step_simulation: (a: number, b: number) => void;
    readonly tacticalworld_winner_team: (a: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
