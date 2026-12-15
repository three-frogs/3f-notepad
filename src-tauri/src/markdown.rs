use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

#[tauri::command]
pub async fn read_markdown_image(document: PathBuf, relative: PathBuf) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || load_image(&document, &relative))
        .await
        .map_err(|error| error.to_string())?
}

fn load_image(document: &Path, relative: &Path) -> Result<String, String> {
    const LIMIT: u64 = 8 * 1024 * 1024;
    if relative.has_root()
        || matches!(
            relative.components().next(),
            Some(std::path::Component::Prefix(_))
        )
    {
        return Err("图片路径必须为相对路径".into());
    }
    let directory = document.parent().ok_or("找不到文档目录")?;
    let directory = fs::canonicalize(directory).map_err(|error| error.to_string())?;
    let path = fs::canonicalize(directory.join(relative)).map_err(|error| error.to_string())?;
    if !path.starts_with(directory) || !path.is_file() {
        return Err("图片必须位于文档目录内".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .and_then(|file| file.take(LIMIT + 1).read_to_end(&mut bytes))
        .map_err(|error| error.to_string())?;
    if bytes.len() as u64 > LIMIT {
        return Err("图片超过 8 MiB".into());
    }
    let mime = match bytes.as_slice() {
        [137, b'P', b'N', b'G', 13, 10, 26, 10, ..] => "image/png",
        [255, 216, 255, ..] => "image/jpeg",
        [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => "image/gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "image/webp",
        _ => return Err("图片格式必须为 PNG、JPEG、GIF 或 WebP".into()),
    };
    Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

#[tauri::command]
pub fn open_markdown_url(target: &str) -> Result<(), String> {
    let url = url::Url::parse(target).map_err(|_| "无效的链接")?;
    if !matches!(url.scheme(), "https" | "http" | "mailto") {
        return Err("不支持此链接协议".into());
    }
    open_external(url.as_str())
}

#[cfg(windows)]
fn open_external(target: &str) -> Result<(), String> {
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};

    let verb: Vec<u16> = "open\0".encode_utf16().collect();
    let target: Vec<u16> = target.encode_utf16().chain([0]).collect();
    // Windows interprets the argument as a URL using the default protocol handler.
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            target.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    } as isize;
    if result <= 32 {
        return Err(format!("无法打开链接（{result}）"));
    }
    Ok(())
}

#[cfg(not(windows))]
fn open_external(target: &str) -> Result<(), String> {
    let command = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(command)
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}
