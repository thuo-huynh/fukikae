//! Shapes with smooth edges, on pixels in memory: GDI has none, and its text goes on top.

use crate::look::{Look, Rgb};

/// Rows from the top, `0x00RRGGBB`, as a 32-bit DIB has them.
#[derive(Clone)]
pub struct Canvas {
    pub width: i32,
    pub height: i32,
    pub pixels: Vec<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Box2 {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

pub fn pack([r, g, b]: Rgb) -> u32 {
    u32::from_be_bytes([0, r, g, b])
}

fn unpack(pixel: u32) -> Rgb {
    let [_, r, g, b] = pixel.to_be_bytes();
    [r, g, b]
}

/// How far a point is outside a box with round corners; negative inside.
fn outside(px: f32, py: f32, b: Box2, radius: f32) -> f32 {
    let radius = radius.min(b.w / 2.0).min(b.h / 2.0);
    let dx = (px - (b.x + b.w / 2.0)).abs() - (b.w / 2.0 - radius);
    let dy = (py - (b.y + b.h / 2.0)).abs() - (b.h / 2.0 - radius);
    dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0) - radius
}

impl Canvas {
    pub fn new(width: i32, height: i32, colour: Rgb) -> Self {
        Self {
            width,
            height,
            pixels: vec![pack(colour); (width * height) as usize],
        }
    }

    /// Paints where `cover` says, from 0 for not at all to 1.
    fn paint(&mut self, area: Box2, colour: Rgb, alpha: f32, cover: impl Fn(f32, f32) -> f32) {
        let left = (area.x.floor() as i32 - 1).max(0);
        let right = ((area.x + area.w).ceil() as i32 + 1).min(self.width);
        let top = (area.y.floor() as i32 - 1).max(0);
        let bottom = ((area.y + area.h).ceil() as i32 + 1).min(self.height);
        for y in top..bottom {
            for x in left..right {
                let share = cover(x as f32 + 0.5, y as f32 + 0.5).clamp(0.0, 1.0) * alpha;
                if share > 0.0 {
                    let pixel = &mut self.pixels[(y * self.width + x) as usize];
                    *pixel = pack(crate::look::mix(colour, share, unpack(*pixel)));
                }
            }
        }
    }

    pub fn fill(&mut self, b: Box2, radius: f32, colour: Rgb, alpha: f32) {
        self.paint(b, colour, alpha, |x, y| 0.5 - outside(x, y, b, radius));
    }

    /// A line of this width along the inside of the box.
    pub fn stroke(&mut self, b: Box2, radius: f32, width: f32, colour: Rgb, alpha: f32) {
        self.paint(b, colour, alpha, |x, y| {
            let d = outside(x, y, b, radius);
            (0.5 - d).min(d + width + 0.5)
        });
    }

    /// A line with round ends.
    pub fn line(&mut self, from: (f32, f32), to: (f32, f32), width: f32, colour: Rgb) {
        let half = width / 2.0;
        let area = Box2 {
            x: from.0.min(to.0) - half,
            y: from.1.min(to.1) - half,
            w: (from.0 - to.0).abs() + width,
            h: (from.1 - to.1).abs() + width,
        };
        let (vx, vy) = (to.0 - from.0, to.1 - from.1);
        let long = (vx * vx + vy * vy).max(0.0001);
        self.paint(area, colour, 1.0, |x, y| {
            let along = (((x - from.0) * vx + (y - from.1) * vy) / long).clamp(0.0, 1.0);
            0.5 + half - (x - from.0 - vx * along).hypot(y - from.1 - vy * along)
        });
    }

    /// The part at `(x, y)`, which has to lie within.
    pub fn part(&self, x: i32, y: i32, width: i32, height: i32) -> Canvas {
        let mut pixels = Vec::with_capacity((width * height).max(0) as usize);
        for row in y..y + height {
            for column in x..x + width {
                let inside = (0..self.width).contains(&column) && (0..self.height).contains(&row);
                pixels.push(if inside {
                    self.pixels[(row * self.width + column) as usize]
                } else {
                    0
                });
            }
        }
        Canvas {
            width,
            height,
            pixels,
        }
    }
}

/// A little unevenness, the same every time, so that a slow gradient shows no steps.
fn grain(x: i32, y: i32) -> f32 {
    let n = (x as u32).wrapping_mul(0x9E37_79B1) ^ (y as u32).wrapping_mul(0x85EB_CA77);
    let n = (n ^ (n >> 15)).wrapping_mul(0x2C1B_3C6D);
    ((n >> 16) & 0xff) as f32 / 255.0 - 0.5
}

/// The Theme's background with a glow in two corners, as on Fukikae's own window.
pub fn backdrop(width: i32, height: i32, look: &Look) -> Canvas {
    let mut canvas = Canvas::new(width, height, look.background);
    if look.glow1 == look.background && look.glow2 == look.background {
        return canvas;
    }
    let (w, h) = (width as f32, height as f32);
    // 1 at the middle of a glow, 0 from its edge on.
    let glow = |x: f32, y: f32, cx: f32, cy: f32, rx: f32, ry: f32| {
        let t = (1.0 - ((x - cx) / rx).hypot((y - cy) / ry) / 0.74).clamp(0.0, 1.0);
        t * (2.0 - t) * 0.5 + t * 0.5
    };
    for y in 0..height {
        for x in 0..width {
            let (fx, fy) = (x as f32, y as f32);
            let one = glow(fx, fy, w * 0.92, 0.0, w * 0.8, h * 0.8);
            let two = glow(fx, fy, 0.0, h * 1.04, w * 0.7, h * 0.76);
            let noise = grain(x, y);
            canvas.pixels[(y * width + x) as usize] = pack(std::array::from_fn(|i| {
                let ground = look.background[i] as f32;
                let c = ground
                    + (look.glow1[i] as f32 - ground) * one
                    + (look.glow2[i] as f32 - ground) * two;
                (c + noise).round().clamp(0.0, 255.0) as u8
            }));
        }
    }
    canvas
}

/// `icon` (rows from the top, `0xAARRGGBB`, not multiplied) with its corner at `(x, y)`.
pub fn picture(canvas: &mut Canvas, icon: &Canvas, x: i32, y: i32) {
    for row in 0..icon.height {
        for column in 0..icon.width {
            let (px, py) = (x + column, y + row);
            if !(0..canvas.width).contains(&px) || !(0..canvas.height).contains(&py) {
                continue;
            }
            let from = icon.pixels[(row * icon.width + column) as usize];
            let to = &mut canvas.pixels[(py * canvas.width + px) as usize];
            let alpha = (from >> 24) as f32 / 255.0;
            *to = pack(crate::look::mix(unpack(from), alpha, unpack(*to)));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::look::{DAY, NIGHT};

    #[test]
    fn a_glow_in_each_corner_and_the_plain_background_between() {
        let canvas = backdrop(520, 400, &NIGHT);
        let at = |x: i32, y: i32| unpack(canvas.pixels[(y * 520 + x) as usize]);
        let near = |a: Rgb, b: Rgb| a.iter().zip(b).all(|(&a, b)| a.abs_diff(b) <= 3);
        assert!(near(at(478, 0), NIGHT.glow1), "{:?}", at(478, 0));
        assert!(near(at(260, 390), NIGHT.background) && near(at(20, 20), NIGHT.background));
        assert!(!near(at(0, 399), NIGHT.background));
        let plain = Look {
            glow1: DAY.background,
            glow2: DAY.background,
            ..DAY
        };
        assert!(backdrop(50, 50, &plain)
            .pixels
            .iter()
            .all(|&p| p == pack(DAY.background)));
    }

    #[test]
    fn shapes_stay_in_the_canvas_and_have_smooth_edges() {
        let mut canvas = Canvas::new(20, 20, [0; 3]);
        canvas.fill(
            Box2 {
                x: -5.0,
                y: -5.0,
                w: 100.0,
                h: 10.5,
            },
            0.0,
            [255; 3],
            1.0,
        );
        let row = |y: i32| unpack(canvas.pixels[(y * 20 + 10) as usize])[0];
        assert_eq!((row(0), row(4), row(6)), (255, 255, 0));
        assert!((120..136).contains(&row(5)), "{}", row(5));
        assert_eq!(canvas.part(18, 18, 4, 4).pixels.len(), 16);
    }

    #[test]
    fn a_picture_lets_the_background_through_and_may_stick_out() {
        let mut canvas = Canvas::new(3, 2, [100; 3]);
        let icon = Canvas {
            width: 2,
            height: 2,
            pixels: vec![0xffff_0000, 0x0000_ff00, 0x8000_0000, 0xff00_00ff],
        };
        picture(&mut canvas, &icon, 0, 0);
        assert_eq!(unpack(canvas.pixels[0]), [255, 0, 0]);
        assert_eq!(unpack(canvas.pixels[1]), [100; 3]);
        assert_eq!(unpack(canvas.pixels[3]), [50; 3]);
        picture(&mut canvas, &icon, 2, 1);
        assert_eq!(unpack(canvas.pixels[5]), [255, 0, 0]);
    }
}
