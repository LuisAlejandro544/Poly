/* @ts-self-types="./tactical_core.d.ts" */

export class TacticalWorld {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        TacticalWorldFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_tacticalworld_free(ptr, 0);
    }
    /**
     * @param {number} min_x
     * @param {number} min_y
     * @param {number} min_z
     * @param {number} max_x
     * @param {number} max_y
     * @param {number} max_z
     */
    add_collider(min_x, min_y, min_z, max_x, max_y, max_z) {
        wasm.tacticalworld_add_collider(this.__wbg_ptr, min_x, min_y, min_z, max_x, max_y, max_z);
    }
    /**
     * @returns {number}
     */
    allied_score() {
        const ret = wasm.tacticalworld_allied_score(this.__wbg_ptr);
        return ret >>> 0;
    }
    clear_colliders() {
        wasm.tacticalworld_clear_colliders(this.__wbg_ptr);
    }
    /**
     * Disparo del jugador con dispersión. Retorna un arreglo empaquetado:
     * [hit_type (0=aire, 1=mundo, 2=bot_cuerpo, 3=bot_cabeza), hit_x, hit_y, hit_z, nx, ny, nz, killed_bot_id, damage_dealt]
     * @param {number} spread_rad
     * @param {number} base_damage
     * @param {number} headshot_mult
     * @returns {Float32Array}
     */
    fire_player_shot(spread_rad, base_damage, headshot_mult) {
        const ret = wasm.tacticalworld_fire_player_shot(this.__wbg_ptr, spread_rad, base_damage, headshot_mult);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_bot_data() {
        const ret = wasm.tacticalworld_get_bot_data(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_casing_data() {
        const ret = wasm.tacticalworld_get_casing_data(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {Float32Array}
     */
    get_events() {
        const ret = wasm.tacticalworld_get_events(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {number}
     */
    hostile_score() {
        const ret = wasm.tacticalworld_hostile_score(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {boolean}
     */
    match_over() {
        const ret = wasm.tacticalworld_match_over(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    match_time() {
        const ret = wasm.tacticalworld_match_time(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} target_score
     * @param {number} bot_accuracy
     * @param {number} respawn_delay
     */
    constructor(target_score, bot_accuracy, respawn_delay) {
        const ret = wasm.tacticalworld_new(target_score, bot_accuracy, respawn_delay);
        this.__wbg_ptr = ret;
        TacticalWorldFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {boolean}
     */
    player_alive() {
        const ret = wasm.tacticalworld_player_alive(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    player_deaths() {
        const ret = wasm.tacticalworld_player_deaths(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    player_headshots() {
        const ret = wasm.tacticalworld_player_headshots(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    player_hp() {
        const ret = wasm.tacticalworld_player_hp(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    player_kills() {
        const ret = wasm.tacticalworld_player_kills(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    player_respawn() {
        const ret = wasm.tacticalworld_player_respawn(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    player_x() {
        const ret = wasm.tacticalworld_player_x(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    player_y() {
        const ret = wasm.tacticalworld_player_y(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    player_z() {
        const ret = wasm.tacticalworld_player_z(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} allies_count
     * @param {number} hostiles_count
     * @param {number} target_score
     * @param {number} bot_accuracy
     */
    reset_match(allies_count, hostiles_count, target_score, bot_accuracy) {
        wasm.tacticalworld_reset_match(this.__wbg_ptr, allies_count, hostiles_count, target_score, bot_accuracy);
    }
    /**
     * @param {number} yaw
     * @param {number} pitch
     */
    set_player_look(yaw, pitch) {
        wasm.tacticalworld_set_player_look(this.__wbg_ptr, yaw, pitch);
    }
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {number} vx
     * @param {number} vy
     * @param {number} vz
     */
    spawn_casing(x, y, z, vx, vy, vz) {
        wasm.tacticalworld_spawn_casing(this.__wbg_ptr, x, y, z, vx, vy, vz);
    }
    /**
     * @param {number} move_forward
     * @param {number} move_right
     * @param {boolean} sprint
     * @param {boolean} jump
     * @param {number} dt
     */
    step_player(move_forward, move_right, sprint, jump, dt) {
        wasm.tacticalworld_step_player(this.__wbg_ptr, move_forward, move_right, sprint, jump, dt);
    }
    /**
     * @param {number} dt
     */
    step_simulation(dt) {
        wasm.tacticalworld_step_simulation(this.__wbg_ptr, dt);
    }
    /**
     * @returns {number}
     */
    winner_team() {
        const ret = wasm.tacticalworld_winner_team(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) TacticalWorld.prototype[Symbol.dispose] = TacticalWorld.prototype.free;
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./tactical_core_bg.js": import0,
    };
}

const TacticalWorldFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_tacticalworld_free(ptr, 1));

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('tactical_core_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
