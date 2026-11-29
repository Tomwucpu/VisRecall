//! 悬浮球位置几何的集成测试（Task 15）。
//!
//! 只测纯函数：`normalize_position`（Task 7 的记忆坐标）与 `clamp_ball_position`
//! （本任务新增的工作区夹取）。真实窗口/线程不在这里创建，手工验证见任务报告。

use visrecall_capture::display::normalize_position;
use visrecall_domain::capture::DisplayInfo;
use visrecall_domain::geometry::{PhysicalPoint, PhysicalRect};
use visrecall_shell::ball::clamp_ball_position;

fn display(id: &str, bounds: PhysicalRect, work_area: PhysicalRect, primary: bool) -> DisplayInfo {
    DisplayInfo {
        id: id.into(),
        bounds,
        work_area,
        dpi: 96,
        primary,
    }
}

fn primary_display() -> DisplayInfo {
    display(
        "\\\\.\\DISPLAY1",
        PhysicalRect::new(0, 0, 1920, 1080),
        // 底部 40px 任务栏。
        PhysicalRect::new(0, 0, 1920, 1040),
        true,
    )
}

#[test]
fn normalized_position_roundtrips() {
    let d = DisplayInfo {
        id: "DISPLAY1".into(),
        bounds: PhysicalRect::new(100, 50, 1000, 800),
        work_area: PhysicalRect::new(100, 50, 1000, 800),
        dpi: 96,
        primary: true,
    };
    let (nx, ny) = normalize_position(&d, PhysicalPoint { x: 600, y: 450 });
    assert!((nx - 0.5).abs() < 0.001);
    assert!((ny - 0.5).abs() < 0.001);
}

#[test]
fn normalized_position_handles_negative_origins() {
    let d = display(
        "\\\\.\\DISPLAY2",
        PhysicalRect::new(-1920, 0, 1920, 1080),
        PhysicalRect::new(-1920, 0, 1920, 1080),
        false,
    );
    let (nx, ny) = normalize_position(&d, PhysicalPoint { x: -960, y: 540 });
    assert!((nx - 0.5).abs() < 0.001);
    assert!((ny - 0.5).abs() < 0.001);
}

fn point(x: i32, y: i32) -> PhysicalPoint {
    PhysicalPoint { x, y }
}

#[test]
fn clamps_only_out_of_bounds_axes_and_keeps_the_ball_above_the_taskbar() {
    let displays = [primary_display()];
    // 同一工作区覆盖区内、左上越界、右下越界和仅落在任务栏的情况。
    for (desired, expected) in [
        (point(1200, 800), point(1200, 800)),
        (point(-100, -100), point(0, 0)),
        (point(5000, 5000), point(1920 - 48, 1040 - 48)),
        (point(100, 1030), point(100, 1040 - 48)),
    ] {
        assert_eq!(
            clamp_ball_position(&displays, desired, 48),
            expected,
            "{desired:?}"
        );
    }
}

#[test]
fn keeps_or_clamps_negative_coordinates_on_a_secondary_display() {
    let displays = [
        display(
            "LEFT",
            PhysicalRect::new(-1920, -200, 1920, 1200),
            PhysicalRect::new(-1920, -200, 1920, 1160),
            false,
        ),
        primary_display(),
    ];
    for (desired, expected) in [
        (point(-1900, 20), point(-1900, 20)),
        (point(-3000, 20), point(-1920, 20)),
        (point(-3000, -500), point(-1920, -200)),
    ] {
        assert_eq!(
            clamp_ball_position(&displays, desired, 48),
            expected,
            "{desired:?}"
        );
    }
}

#[test]
fn clamp_uses_the_nearest_display() {
    // 两台显示器之间留 1000px 空档：落在空档里的位置按最近的左屏夹取。
    let displays = [
        display(
            "LEFT",
            PhysicalRect::new(-2000, 0, 500, 1080),
            PhysicalRect::new(-2000, 0, 500, 1080),
            false,
        ),
        display(
            "RIGHT",
            PhysicalRect::new(0, 0, 1920, 1080),
            PhysicalRect::new(0, 0, 1920, 1080),
            true,
        ),
    ];

    // (-1400, 500) 距左屏 100px、距右屏 1400px：左屏工作区右边界 = -2000 + 500 - 48。
    assert_eq!(
        clamp_ball_position(&displays, point(-1400, 500), 48),
        point(-2000 + 500 - 48, 500)
    );
}

#[test]
fn clamp_without_displays_returns_the_desired_position() {
    assert_eq!(clamp_ball_position(&[], point(-5, 7), 48), point(-5, 7));
}

#[test]
fn clamp_keeps_top_left_when_the_ball_is_larger_than_the_work_area() {
    let displays = [display(
        "TINY",
        PhysicalRect::new(10, 20, 30, 30),
        PhysicalRect::new(10, 20, 30, 30),
        true,
    )];

    assert_eq!(
        clamp_ball_position(&displays, point(100, 100), 48),
        point(10, 20)
    );
}
