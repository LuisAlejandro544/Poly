/*!
 * Pool circular de casquillos eyectados con gravedad, rebote amortiguado contra el suelo
 * y exportación en búfer plano [activo, x, y, z, rx, ry, rz] para instanced rendering en Three.js.
 */

use crate::types::{next_rand, Casing, MAX_CASINGS};

pub(crate) struct CasingPool {
    casings: Vec<Casing>,
    cursor: usize,
    has_active: bool,
    pub(crate) render_buf: Vec<f32>,
}

impl CasingPool {
    pub(crate) fn new() -> Self {
        Self {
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
            cursor: 0,
            has_active: false,
            render_buf: vec![0.0; MAX_CASINGS * 7],
        }
    }

    pub(crate) fn clear(&mut self) {
        if !self.has_active {
            return;
        }
        for c in &mut self.casings {
            c.life = 0.0;
        }
        self.render_buf.fill(0.0);
        self.has_active = false;
    }

    pub(crate) fn spawn(
        &mut self,
        rng_state: &mut u32,
        x: f32,
        y: f32,
        z: f32,
        vx: f32,
        vy: f32,
        vz: f32,
    ) {
        let idx = self.cursor % MAX_CASINGS;
        self.cursor = (self.cursor + 1) % MAX_CASINGS;
        self.has_active = true;
        let r1 = next_rand(rng_state);
        let r2 = next_rand(rng_state);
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

    pub(crate) fn step(&mut self, dt: f32) {
        if !self.has_active {
            return;
        }
        let mut any_alive = false;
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
                if c.life > 0.0 {
                    any_alive = true;
                }
            }
            let base = i * 7;
            self.render_buf[base] = if c.life > 0.0 { 1.0 } else { 0.0 };
            self.render_buf[base + 1] = c.x;
            self.render_buf[base + 2] = c.y;
            self.render_buf[base + 3] = c.z;
            self.render_buf[base + 4] = c.rx;
            self.render_buf[base + 5] = c.ry;
            self.render_buf[base + 6] = c.rz;
        }
        self.has_active = any_alive;
    }
}
