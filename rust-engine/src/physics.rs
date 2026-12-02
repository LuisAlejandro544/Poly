/*!
 * Físicas de colisión circular/AABB, raycasting contra geometría del mundo,
 * detección de línea de visión (LoS) e intersección rayo-esfera para hitboxes.
 */

use crate::types::Aabb;

pub(crate) fn is_point_blocked(colliders: &[Aabb], x: f32, z: f32, radius: f32) -> bool {
    if !(-35.4..=35.4).contains(&x) || !(-35.4..=35.4).contains(&z) {
        return true;
    }
    let r2 = radius * radius;
    for c in colliders {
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

pub(crate) fn resolve_circle_collisions(
    colliders: &[Aabb],
    mut x: f32,
    y: f32,
    mut z: f32,
    radius: f32,
    height: f32,
) -> (f32, f32) {
    for _ in 0..2 {
        for box_c in colliders {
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

pub(crate) fn raycast_world_dist(
    colliders: &[Aabb],
    ox: f32,
    oy: f32,
    oz: f32,
    dx: f32,
    dy: f32,
    dz: f32,
    max_dist: f32,
) -> (f32, f32, f32, f32) {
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

    for b in colliders {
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

pub(crate) fn has_line_of_sight(
    colliders: &[Aabb],
    x1: f32,
    y1: f32,
    z1: f32,
    x2: f32,
    y2: f32,
    z2: f32,
) -> bool {
    let vx = x2 - x1;
    let vy = y2 - y1;
    let vz = z2 - z1;
    let dist = (vx * vx + vy * vy + vz * vz).sqrt();
    if dist < 0.08 {
        return true;
    }
    let (hit_d, _, _, _) = raycast_world_dist(colliders, x1, y1, z1, vx / dist, vy / dist, vz / dist, dist);
    hit_d >= dist - 0.16
}

pub(crate) fn ray_sphere(
    ox: f32,
    oy: f32,
    oz: f32,
    dx: f32,
    dy: f32,
    dz: f32,
    cx: f32,
    cy: f32,
    cz: f32,
    r: f32,
) -> Option<f32> {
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
