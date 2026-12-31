//! A bounded, write-only image clipboard command. It accepts PNG bytes, never
//! paths/URLs, and grants no clipboard reading or additional filesystem access.

const MAX_PNG_BYTES: usize = 64 * 1024 * 1024;
const MAX_PIXELS: u64 = 32 * 1024 * 1024;
const DIB_HEADER_BYTES: usize = 124;

fn png_dimensions(png: &[u8]) -> Result<(u32, u32), String> {
    if png.len() < 33
        || png.len() > MAX_PNG_BYTES
        || &png[..8] != b"\x89PNG\r\n\x1a\n"
        || png[8..12] != 13u32.to_be_bytes()
        || &png[12..16] != b"IHDR"
    {
        return Err("Clipboard data must be a supported PNG image.".into());
    }
    let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
    let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
    if width == 0
        || height == 0
        || width > i32::MAX as u32
        || height > i32::MAX as u32
        || u64::from(width) * u64::from(height) > MAX_PIXELS
    {
        return Err("This image is too large to copy at its original dimensions.".into());
    }
    Ok((width, height))
}

fn image_dib(width: u32, height: u32, rgba: &[u8]) -> Result<Vec<u8>, String> {
    let pixels = u64::from(width) * u64::from(height);
    if width == 0
        || height == 0
        || width > i32::MAX as u32
        || height > i32::MAX as u32
        || pixels > MAX_PIXELS
        || pixels * 4 != rgba.len() as u64
    {
        return Err("The decoded image dimensions are invalid.".into());
    }
    let mut dib = vec![0u8; DIB_HEADER_BYTES + rgba.len()];
    dib[0..4].copy_from_slice(&(DIB_HEADER_BYTES as u32).to_le_bytes());
    dib[4..8].copy_from_slice(&(width as i32).to_le_bytes());
    // Top-down BGRA: keep orientation and alpha without scaling or recompression.
    dib[8..12].copy_from_slice(&(-(height as i32)).to_le_bytes());
    dib[12..14].copy_from_slice(&1u16.to_le_bytes());
    dib[14..16].copy_from_slice(&32u16.to_le_bytes());
    dib[16..20].copy_from_slice(&3u32.to_le_bytes()); // BI_BITFIELDS
    dib[20..24].copy_from_slice(&(rgba.len() as u32).to_le_bytes());
    dib[40..44].copy_from_slice(&0x00ff0000u32.to_le_bytes());
    dib[44..48].copy_from_slice(&0x0000ff00u32.to_le_bytes());
    dib[48..52].copy_from_slice(&0x000000ffu32.to_le_bytes());
    dib[52..56].copy_from_slice(&0xff000000u32.to_le_bytes());
    dib[56..60].copy_from_slice(&0x73524742u32.to_le_bytes()); // LCS_sRGB
    dib[108..112].copy_from_slice(&4u32.to_le_bytes()); // LCS_GM_IMAGES
    for (source, target) in rgba
        .chunks_exact(4)
        .zip(dib[DIB_HEADER_BYTES..].chunks_exact_mut(4))
    {
        target.copy_from_slice(&[source[2], source[1], source[0], source[3]]);
    }
    Ok(dib)
}

#[cfg(windows)]
fn write_windows_image(hwnd: isize, png: &[u8]) -> Result<(), String> {
    use windows_sys::Win32::Foundation::{GlobalFree, HGLOBAL};
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };

    let dimensions = png_dimensions(png)?; // Bound allocation before decoding.
    let image = tauri::image::Image::from_bytes(png)
        .map_err(|_| "Could not decode this PNG image.".to_string())?;
    if (image.width(), image.height()) != dimensions {
        return Err("The decoded image dimensions do not match the PNG.".into());
    }
    let dib = image_dib(image.width(), image.height(), image.rgba())?;

    struct Clipboard;
    impl Drop for Clipboard {
        fn drop(&mut self) {
            unsafe {
                CloseClipboard();
            }
        }
    }
    struct OwnedMemory(HGLOBAL);
    impl Drop for OwnedMemory {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    GlobalFree(self.0);
                }
            }
        }
    }

    unsafe {
        // Allocate and fill before opening/emptying the clipboard, so decoding or
        // allocation failure leaves its existing contents alone.
        let mut memory = OwnedMemory(GlobalAlloc(GMEM_MOVEABLE, dib.len()));
        if memory.0.is_null() {
            return Err("Could not allocate clipboard image memory.".into());
        }
        let pointer = GlobalLock(memory.0);
        if pointer.is_null() {
            return Err("Could not prepare clipboard image memory.".into());
        }
        std::ptr::copy_nonoverlapping(dib.as_ptr(), pointer as *mut u8, dib.len());
        GlobalUnlock(memory.0);
        if OpenClipboard(hwnd as _) == 0 {
            return Err("The clipboard is busy. Try copying the image again.".into());
        }
        let _clipboard = Clipboard;
        if EmptyClipboard() == 0 {
            return Err("Could not prepare the system clipboard.".into());
        }
        const CF_DIBV5: u32 = 17;
        if SetClipboardData(CF_DIBV5, memory.0).is_null() {
            return Err("Could not write the image to the system clipboard.".into());
        }
        // Windows owns the allocation after SetClipboardData succeeds.
        memory.0 = std::ptr::null_mut();
    }
    Ok(())
}

#[tauri::command]
pub async fn copy_note_image(window: tauri::WebviewWindow, png: Vec<u8>) -> Result<(), String> {
    #[cfg(windows)]
    {
        if window.label() != "main" {
            return Err("Image copying is only available in the main window.".into());
        }
        let hwnd = window
            .hwnd()
            .map_err(|_| "Could not access the clipboard window.".to_string())?
            .0 as isize;
        // PNG decoding and pixel conversion do not block the webview/UI thread.
        tauri::async_runtime::spawn_blocking(move || write_windows_image(hwnd, &png))
            .await
            .map_err(|_| "Could not finish copying the image.".to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (window, png);
        Err("Use the browser image clipboard on this platform.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_png_dimensions_before_allocating() {
        let mut png = vec![0u8; 33];
        png[..8].copy_from_slice(b"\x89PNG\r\n\x1a\n");
        png[8..12].copy_from_slice(&13u32.to_be_bytes());
        png[12..16].copy_from_slice(b"IHDR");
        png[16..20].copy_from_slice(&1920u32.to_be_bytes());
        png[20..24].copy_from_slice(&1080u32.to_be_bytes());
        assert_eq!(png_dimensions(&png).unwrap(), (1920, 1080));
        png[16..20].copy_from_slice(&u32::MAX.to_be_bytes());
        assert!(png_dimensions(&png).is_err());
        assert!(png_dimensions(&[]).is_err());
        assert!(png_dimensions(b"not a PNG").is_err());
    }

    #[test]
    fn dib_preserves_dimensions_orientation_color_and_alpha() {
        let dib = image_dib(1, 2, &[255, 0, 12, 128, 0, 255, 30, 255]).unwrap();
        assert_eq!(i32::from_le_bytes(dib[4..8].try_into().unwrap()), 1);
        assert_eq!(i32::from_le_bytes(dib[8..12].try_into().unwrap()), -2);
        assert_eq!(
            &dib[DIB_HEADER_BYTES..],
            &[12, 0, 255, 128, 30, 255, 0, 255]
        );
        assert_eq!(
            u32::from_le_bytes(dib[52..56].try_into().unwrap()),
            0xff000000
        );
    }

    #[test]
    fn rejects_incorrect_and_unbounded_pixel_buffers() {
        assert!(image_dib(0, 1, &[]).is_err());
        assert!(image_dib(1, 1, &[0, 0, 0]).is_err());
        assert!(image_dib(100_000, 100_000, &[]).is_err());
    }
}
