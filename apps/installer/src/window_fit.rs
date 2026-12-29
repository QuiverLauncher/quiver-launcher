//! Window size for the installer at a given display scale and Windows text size.
//!
//! WebView2 draws the page at the monitor's DPI scale times the user's
//! "Text size" setting (Settings > Accessibility > Text size), so sizing the
//! window by DPI alone cuts off the bottom of the page when text size is above
//! 100% (issue 872). Kept free of Win32 calls so it can be unit tested anywhere.

/// Window size in physical pixels plus the WebView2 zoom factor that makes the
/// page fit it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WindowFit {
    pub width: i32,
    pub height: i32,
    /// 1.0 normally; below 1.0 only when the scaled window would not fit the screen.
    pub zoom: f64,
}

/// Share of the work area the window may take before the page is zoomed out.
const MAX_WORK_AREA_SHARE: f64 = 0.95;

/// `dpi_scale` is the monitor's DPI / 96, `text_scale` the Windows text size
/// (1.0-2.25), and `work_width`/`work_height` the monitor's work area in physical pixels.
pub fn fit_window(logical_width: i32, logical_height: i32, dpi_scale: f64, text_scale: f64, work_width: i32, work_height: i32) -> WindowFit {
    let dpi_scale = if dpi_scale.is_finite() { dpi_scale.max(1.0) } else { 1.0 };
    let text_scale = if text_scale.is_finite() { text_scale.clamp(1.0, 2.25) } else { 1.0 };
    let page_scale = dpi_scale * text_scale;

    let mut scale = page_scale;
    if work_width > 0 && work_height > 0 {
        let fit_w = work_width as f64 * MAX_WORK_AREA_SHARE / logical_width as f64;
        let fit_h = work_height as f64 * MAX_WORK_AREA_SHARE / logical_height as f64;
        // Never shrink below the DPI-only size the installer always used.
        scale = scale.min(fit_w).min(fit_h).max(dpi_scale);
    }

    WindowFit {
        width: (logical_width as f64 * scale).round() as i32,
        height: (logical_height as f64 * scale).round() as i32,
        zoom: (scale / page_scale).min(1.0),
    }
}

/// Windows stores text size as a percentage (100-225) in
/// `HKCU\Software\Microsoft\Accessibility\TextScaleFactor`; missing means 100.
pub fn text_scale_from_percent(percent: Option<u32>) -> f64 {
    match percent {
        Some(p) if (100..=225).contains(&p) => p as f64 / 100.0,
        _ => 1.0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_dpi_scaling_is_unchanged() {
        let fit = fit_window(640, 360, 1.75, 1.0, 3840, 2100);
        assert_eq!(fit, WindowFit { width: 1120, height: 630, zoom: 1.0 });
    }

    #[test]
    fn text_size_grows_the_window() {
        // Issue 872: 4K TV at 175% with a larger text size.
        let fit = fit_window(640, 360, 1.75, 1.35, 3840, 2100);
        assert_eq!((fit.width, fit.height), (1512, 851));
        assert_eq!(fit.zoom, 1.0);
    }

    #[test]
    fn too_big_for_the_screen_zooms_the_page_out() {
        // 1080p at 150% with 225% text: 3.375x would be 2160 wide.
        let fit = fit_window(640, 360, 1.5, 2.25, 1920, 1032);
        assert!(fit.width <= 1824 && fit.height <= 981, "{fit:?}");
        let page_w = 640.0 * 1.5 * 2.25 * fit.zoom;
        assert!((page_w - fit.width as f64).abs() < 1.0, "page {page_w} vs window {}", fit.width);
    }

    #[test]
    fn never_smaller_than_dpi_size() {
        let fit = fit_window(640, 360, 2.0, 1.5, 1000, 600);
        assert_eq!((fit.width, fit.height), (1280, 720));
        assert!((fit.zoom - 1.0 / 1.5).abs() < 1e-9);
    }

    #[test]
    fn text_scale_reading() {
        assert_eq!(text_scale_from_percent(None), 1.0);
        assert_eq!(text_scale_from_percent(Some(135)), 1.35);
        assert_eq!(text_scale_from_percent(Some(50)), 1.0);
        assert_eq!(text_scale_from_percent(Some(500)), 1.0);
    }
}
