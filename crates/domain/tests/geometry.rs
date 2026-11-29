use proptest::prelude::*;
use visrecall_domain::geometry::{PhysicalPoint, PhysicalRect};

#[test]
fn normalizes_bottom_right_drag() {
    let r = PhysicalRect::from_points(
        PhysicalPoint { x: 110, y: 220 },
        PhysicalPoint { x: 10, y: 20 },
    );
    assert_eq!(r, PhysicalRect::new(10, 20, 100, 200));
}

#[test]
fn intersect_returns_none_for_disjoint() {
    let a = PhysicalRect::new(0, 0, 10, 10);
    let b = PhysicalRect::new(20, 20, 5, 5);
    assert_eq!(a.intersect(&b), None);
}

#[test]
fn intersect_clips_to_overlap() {
    let a = PhysicalRect::new(0, 0, 100, 100);
    let b = PhysicalRect::new(80, 90, 40, 40);
    assert_eq!(a.intersect(&b), Some(PhysicalRect::new(80, 90, 20, 10)));
}

#[test]
fn contains_uses_half_open_edges() {
    let r = PhysicalRect::new(0, 0, 10, 10);
    assert!(r.contains(PhysicalPoint { x: 0, y: 0 }));
    assert!(r.contains(PhysicalPoint { x: 9, y: 9 }));
    assert!(!r.contains(PhysicalPoint { x: 10, y: 9 }));
}

proptest! {
    #[test]
    fn intersect_returns_exact_overlap_or_none(
        ax in -2000i32..2000, ay in -2000i32..2000,
        aw in 0u32..800, ah in 0u32..800,
        dx in prop_oneof![3 => -120i32..120, 1 => -4000i32..4000],
        dy in prop_oneof![3 => -120i32..120, 1 => -4000i32..4000],
        bw in 0u32..800, bh in 0u32..800,
    ) {
        // 多生成局部重叠，保留远距离、零尺寸和负坐标。
        let (bx, by) = (ax + dx, ay + dy);
        let a = PhysicalRect::new(ax, ay, aw, ah);
        let b = PhysicalRect::new(bx, by, bw, bh);
        let (left, top) = (ax.max(bx), ay.max(by));
        let width = (ax + aw as i32).min(bx + bw as i32) - left;
        let height = (ay + ah as i32).min(by + bh as i32) - top;
        let expected = (width > 0 && height > 0)
            .then(|| PhysicalRect::new(left, top, width as u32, height as u32));

        prop_assert_eq!(a.intersect(&b), expected);
        prop_assert_eq!(b.intersect(&a), expected);
    }

    #[test]
    fn from_points_is_normalized_and_commutative(ax in -2000i32..2000, ay in -2000i32..2000, bx in -2000i32..2000, by in -2000i32..2000) {
        let a = PhysicalPoint { x: ax, y: ay };
        let b = PhysicalPoint { x: bx, y: by };
        let r = PhysicalRect::from_points(a, b);
        prop_assert_eq!(r, PhysicalRect::from_points(b, a));
        prop_assert_eq!(r.width, ax.abs_diff(bx));
        prop_assert_eq!(r.height, ay.abs_diff(by));
        let min_corner = PhysicalPoint { x: ax.min(bx), y: ay.min(by) };
        prop_assert!(r.contains(min_corner) || r.is_empty());
    }
}
