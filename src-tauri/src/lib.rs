mod markdown;
mod text_file;

use std::sync::Mutex;

/// 启动时通过命令行参数传入的待打开文件（右键“打开方式”等场景）。
struct InitialFile(Mutex<Option<String>>);

#[tauri::command]
fn initial_file(state: tauri::State<InitialFile>) -> Option<String> {
    state.0.lock().unwrap().clone()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_arg = std::env::args_os()
        .skip(1)
        .find_map(|arg| {
            let value = arg.into_string().ok()?;
            (!value.starts_with('-')).then_some(value)
        });

    tauri::Builder::default()
        .manage(InitialFile(Mutex::new(initial_arg)))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            text_file::read_file,
            text_file::write_file,
            markdown::read_markdown_image,
            markdown::open_markdown_url,
            initial_file
        ])
        .run(tauri::generate_context!())
        .expect("failed to run 3f-notepad");
}
