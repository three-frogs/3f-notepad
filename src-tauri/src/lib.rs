mod markdown;
mod text_file;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            text_file::read_file,
            text_file::write_file,
            markdown::read_markdown_image,
            markdown::open_markdown_url
        ])
        .run(tauri::generate_context!())
        .expect("failed to run 3f-notepad");
}
