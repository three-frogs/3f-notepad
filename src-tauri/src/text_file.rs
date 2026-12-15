use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
};

const MAX_FILE_SIZE: usize = 32 * 1024 * 1024;
const SIZE_ERROR: &str = "文件超过 32 MiB";
static TEMP_SEQUENCE: AtomicUsize = AtomicUsize::new(0);

#[derive(Clone, Copy, Deserialize, Serialize)]
pub enum Encoding {
    #[serde(rename = "UTF-8")]
    Utf8,
    #[serde(rename = "UTF-8 BOM")]
    Utf8Bom,
    #[serde(rename = "UTF-16 LE")]
    Utf16Le,
    #[serde(rename = "UTF-16 BE")]
    Utf16Be,
}

#[derive(Serialize)]
pub struct FilePayload {
    path: PathBuf,
    content: String,
    encoding: Encoding,
}

#[tauri::command]
pub async fn read_file(path: PathBuf) -> Result<FilePayload, String> {
    tauri::async_runtime::spawn_blocking(move || {
        load_file(&path).map_err(|error| format!("无法打开文件：{error}"))
    })
    .await
    .map_err(|error| error.to_string())?
}

fn load_file(path: &Path) -> Result<FilePayload, String> {
    let path = fs::canonicalize(path).map_err(|error| error.to_string())?;
    if !path.is_file() {
        return Err("请选择普通文件".into());
    }
    let mut bytes = Vec::new();
    File::open(&path)
        .and_then(|file| file.take(MAX_FILE_SIZE as u64 + 1).read_to_end(&mut bytes))
        .map_err(|error| error.to_string())?;
    if bytes.len() > MAX_FILE_SIZE {
        return Err(SIZE_ERROR.into());
    }

    let (content, encoding) = match bytes.as_slice() {
        [0xef, 0xbb, 0xbf, rest @ ..] => (decode_utf8(rest)?, Encoding::Utf8Bom),
        [0xff, 0xfe, rest @ ..] => (decode_utf16(rest, u16::from_le_bytes)?, Encoding::Utf16Le),
        [0xfe, 0xff, rest @ ..] => (decode_utf16(rest, u16::from_be_bytes)?, Encoding::Utf16Be),
        _ => (
            String::from_utf8(bytes).map_err(|_| "文件编码不是有效的 UTF-8 或带 BOM 的 UTF-16")?,
            Encoding::Utf8,
        ),
    };
    if content.contains('\0') {
        return Err("文件含有空字符，无法作为纯文本打开".into());
    }
    Ok(FilePayload {
        path: display_path(path),
        content,
        encoding,
    })
}

fn decode_utf8(bytes: &[u8]) -> Result<String, &'static str> {
    String::from_utf8(bytes.to_vec()).map_err(|_| "文件含有无效的 UTF-8 数据")
}

fn decode_utf16(bytes: &[u8], decode: fn([u8; 2]) -> u16) -> Result<String, &'static str> {
    if bytes.len() % 2 != 0 {
        return Err("文件含有无效的 UTF-16 数据");
    }
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|pair| decode([pair[0], pair[1]]))
        .collect();
    String::from_utf16(&units).map_err(|_| "文件含有无效的 UTF-16 数据")
}

#[tauri::command]
pub async fn write_file(
    path: PathBuf,
    content: String,
    encoding: Encoding,
    other_paths: Vec<PathBuf>,
) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_file(&path, &content, encoding, &other_paths)
            .map_err(|error| format!("无法保存文件：{error}"))
    })
    .await
    .map_err(|error| error.to_string())?
}

fn save_file(
    path: &Path,
    content: &str,
    encoding: Encoding,
    other_paths: &[PathBuf],
) -> io::Result<PathBuf> {
    if content.contains('\0') {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "文本含有空字符",
        ));
    }
    let path = match fs::canonicalize(path) {
        Ok(path) => path,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            let parent = path
                .parent()
                .filter(|parent| !parent.as_os_str().is_empty())
                .unwrap_or(Path::new("."));
            let name = path
                .file_name()
                .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "文件名无效"))?;
            fs::canonicalize(parent)?.join(name)
        }
        Err(error) => return Err(error),
    };
    if other_paths
        .iter()
        .any(|other| fs::canonicalize(other).is_ok_and(|other| other == path))
    {
        return Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "该文件已在另一个标签中打开",
        ));
    }
    let mut bytes = Vec::new();
    match encoding {
        Encoding::Utf8 => bytes.extend(content.as_bytes()),
        Encoding::Utf8Bom => {
            bytes.extend([0xef, 0xbb, 0xbf]);
            bytes.extend(content.as_bytes());
        }
        Encoding::Utf16Le => {
            bytes.extend([0xff, 0xfe]);
            bytes.extend(content.encode_utf16().flat_map(u16::to_le_bytes));
        }
        Encoding::Utf16Be => {
            bytes.extend([0xfe, 0xff]);
            bytes.extend(content.encode_utf16().flat_map(u16::to_be_bytes));
        }
    }
    if bytes.len() > MAX_FILE_SIZE {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, SIZE_ERROR));
    }

    let permissions = match fs::metadata(&path) {
        Ok(metadata) if metadata.is_file() && !metadata.permissions().readonly() => {
            Some(metadata.permissions())
        }
        Ok(_) => {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "目标不是可写的普通文件",
            ))
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => None,
        Err(error) => return Err(error),
    };
    let (temporary, mut file) = loop {
        let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        let candidate =
            path.with_file_name(format!(".3f-notepad-{}-{sequence}.tmp", std::process::id()));
        if candidate == path {
            continue;
        }
        match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&candidate)
        {
            Ok(file) => break (candidate, file),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    };
    let result = (|| {
        file.write_all(&bytes)?;
        if let Some(permissions) = permissions {
            file.set_permissions(permissions)?;
        }
        file.sync_all()
    })();
    drop(file);
    if let Err(error) = result.and_then(|()| fs::rename(&temporary, &path)) {
        let _ = fs::remove_file(temporary);
        return Err(error);
    }
    Ok(display_path(path))
}

fn display_path(path: PathBuf) -> PathBuf {
    dunce::simplified(&path).to_path_buf()
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir()
                .join(format!("3f-notepad-test-{}-{sequence}", std::process::id()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn overwrites_files_and_round_trips_unicode_and_crlf() {
        let directory = TestDirectory::new();
        let path = directory.0.join("文档.txt");
        for (encoding, bom) in [
            (Encoding::Utf8, &[][..]),
            (Encoding::Utf8Bom, &[0xef, 0xbb, 0xbf]),
            (Encoding::Utf16Le, &[0xff, 0xfe]),
            (Encoding::Utf16Be, &[0xfe, 0xff]),
        ] {
            fs::write(&path, "original data").unwrap();
            let contents = "你好，🌏\r\n第二行\r\n";
            let saved = save_file(&path, contents, encoding, &[]).unwrap();
            let loaded = load_file(&path).unwrap();
            assert_eq!(loaded.content, contents);
            assert_eq!(loaded.path, saved);
            assert!(fs::read(&path).unwrap().starts_with(bom));
            assert_eq!(directory.0.read_dir().unwrap().count(), 1);
        }
    }

    #[test]
    fn refuses_to_overwrite_another_open_document() {
        let directory = TestDirectory::new();
        let path = directory.0.join("document.txt");
        fs::write(&path, "original").unwrap();
        let alias = directory.0.join(".").join("document.txt");
        let error = save_file(&alias, "replacement", Encoding::Utf8, &[path.clone()]).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }

    #[test]
    fn rejects_invalid_text_without_replacing_file_contents() {
        let directory = TestDirectory::new();
        let path = directory.0.join("binary.dat");
        fs::write(&path, [0xff, 0xfe, 0x01]).unwrap();
        assert!(load_file(&path).is_err());
        assert!(save_file(&path, "\0", Encoding::Utf8, &[]).is_err());
        assert_eq!(fs::read(path).unwrap(), [0xff, 0xfe, 0x01]);
    }
}
